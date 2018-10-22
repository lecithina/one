// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ThrottledFunction} from './util/function.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {Void} from './type-checks.js';
import type {AccessibleObjectsEventData, AccessibleObjectsList} from './chum-base.js';
import type {WaitForRemoteToCatchUpFn} from './chum-exporter-find-objects.js';
import type {TrackingPromiseObj} from './util/promise.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

type AccessibleObjectsEventFn = (AccessibleObjectsEventData) => Promise<void>;

/**
 * Type of function in {@link HashesCollectionApi} to add hashes to the collection
 * @typedef {function(IteratorCbParam)}
 */
export type AddHashToCollection = (IteratorCbParam) => void;

/**
 * Type of function in {@link HashesCollectionApi} to add hashes to the collection
 * @typedef {function(IteratorCbParam):Promise<undefined>}
 */
export type AddHashToCollectionAndWait = (IteratorCbParam) => Promise<void>;

/**
 * @typedef {Object} HashesCollectionApi
 * @property {Set<Promise<*>>} activeSendPromises Promises for all "accessible objects" websocket
 * event messages we sent and which have not yet been fulfilled. The promises' return types do
 * not matter because only the promises themselves are used for synchronization, their
 * fulfillment values are not used.
 * @property {AddHashToCollection} addHash Add a hash, its ID hash (if applicable), its type,
 * and an array of BLOBs that it links to to the collection.
 * @property {AddHashToCollectionAndWait} addHashAndWaitForRemote Add a hash, its ID hash (if
 * applicable), its type, and an array of BLOBs that it links to to the collection.
 * @property {function(boolean)} sendNow Send all hashes in the collection to the remote instance
 */
export type HashesCollectionApi = {|
    activeSendPromises: Set<Promise<mixed>>,
    addHash: AddHashToCollection,
    addHashAndWaitForRemote: AddHashToCollectionAndWait,
    sendNow: (Void<number>) => Promise<void>
|};

const FunctionUtils = require('./util/function.js');
const PromiseUtils = require('./util/promise.js');

const BINARY = require('./object-recipes.js').BINARY;
const UTF8 = require('./object-recipes.js').UTF8;
const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * This number is used to bind the speed at which the exporter generates accessible hashes to
 * the speed with which the remote importer is able to process them, including downloading objects
 * from us.
 *
 * The iterator(s) iterating over the accessible object graphs linked from Access[Mutable]
 * objects are stopped by waiting for the asynchronous collector callback functions that they
 * call for each visited node (ONE object) in the graph. They are resumed when the size of the
 * Map<SHA256Hash, boolean> storing the hashes and status of collected accessible hashes falls
 * below this amount of entries. This map is grown by collecting accessible hashes and it is
 * reduced each time the remote instance sends an acknowledgement message with an
 * Array<SHA256Hash> of hashes it processed (it does not need them or it downloaded them from us).
 * @type {number}
 */
const RESUME_THRESHOLD = 50;

/**
 * Creates a function to send an "accessible objects" event to the remote importer.
 * @private
 * @param {function(number,*):Promise<*>} wsSend Websocket promisifier API send function created
 * by {@link module:websocket-promisifier|websocket-promisifier}
 * @param {Set<Promise<*>>} activeSendPromises Set of all currently active
 * (unresolved) "sendAccessibleObjectsEvent" promises
 * @returns {function(Array<AccessibleObjectsList>,boolean=):Promise<undefined>} Returns a function that
 * sends an ACCESSIBLE_OBJECTS_EVENT message
 */
const createSendAccessibleObjectsEventFn = (
    wsSend: (type: number, ...args: $ReadOnlyArray<mixed>) => Promise<mixed>,
    activeSendPromises: Set<Promise<mixed>>
) => async (
    data: AccessibleObjectsEventData
): Promise<void> => {
    // "timestamp" needs to be sent in any case, but no data and also no "timestamp" does not
    if (data.timestamp === undefined && data.list.length === 0) {
        return Promise.resolve();
    }

    const responsePromise: Promise<mixed> = wsSend(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT, data);

    activeSendPromises.add(responsePromise);

    let response: mixed;

    try {
        response = await responsePromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        activeSendPromises.delete(responsePromise);
    }

    // It may seem excessive to check "nothing", but if we get something else this is worth
    // reporting - there should not be any value.
    if (response !== undefined) {
        throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
    }
};

/**
 * Creates a function that returns a promise that resolves when the number of entries in the Map
 * of accessible hashes (managed by parent module {@link module:chum-exporter.create|chum-exporter})
 * is less than `RESUME_THRESHOLD`. This function is used to pause iterators by letting them
 * wait for the hash-collecting callbacks, which in turn wait for this function's promise to
 * resolve.
 * @private
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {TrackingPromiseObj} exporterTracker The exporter tracker promise is used to cancel
 * any still running timers for throttled sending of collected hashes. When that promise
 * resolves there will not be a connection any more.
 * @returns {WaitForRemoteToCatchUpFn} Returns a function that returns a promise that fulfills
 * when the net number of accessible hashes falls below a threshold value
 */
const createWaitForRemoteToCatchUpFn = (
    exporterTracker: TrackingPromiseObj<void>,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void
): WaitForRemoteToCatchUpFn => {
    // List of unresolved promises. As soon as they are resolved the iterator callback function
    // that waited exits and we don't need it any more. Each new call to the wait-function
    // creates a fresh promise that is stored here until it is fulfilled.
    const promises: Array<TrackingPromiseObj<void>> = [];

    exporterTracker.promise
    .catch(ignore => undefined)
    .then(() => {
        // The promises need to be resolved in case a addHashAndWaitForRemote() function is
        // waiting. The onAck() event handler function does not need to be unsubscribed because
        // the parent removes them all when teh exporterTracker promise resolves, just like here.
        while (promises.length > 0) {
            promises.pop().resolve();
        }
    });

    let lastAccessibleObjectsSize: number = 0;
    // let lastUnacknowledgedSize: number = 0;

    // Each time an ACKNOWLEDGE request is received from the remote importer with a list of
    // hashes it has processed (retrieved or it determined it already has them) this function is
    // called with the new size of hashes we sent in "accessible hashes" events AND did not yet
    // receive an acknowledgement for. The remote instance's importer still is busy processing
    // these hashes. We don't want to let the list grow too large (the iterator keeps adding to it),
    // so we let the iterator resume only when the number of hashes in this list falls below a
    // threshold.
    const onAck = (accessibleObjectsSize: number, unacknowledgedSize: number) => {
        lastAccessibleObjectsSize = accessibleObjectsSize;
        // lastUnacknowledgedSize = unacknowledgedSize;

        if (accessibleObjectsSize < RESUME_THRESHOLD) {
            while (promises.length > 0) {
                promises.pop().resolve();
            }
        }
    };

    // We are informed about ACKNOWLEDGE messages received by chum-exporter-service-functions,
    // used by the remote instance's importer to acknowledge hashes it received via "accessible
    // hashes" events that we sent there from this module.
    subscribeToOnAcknowledgeMsg(onAck);

    // THIS is the actual "wait" function used by the iterator callback collecting hashes.
    // Assumption: We ALWAYS wait for the next ACK message from the remote. We don't check the
    // current state of the wait-condition, we just assume it tells us to wait at least until
    // the next such message. Every call produces a fresh promise.
    return (): Promise<void> => {
        if (lastAccessibleObjectsSize < RESUME_THRESHOLD) {
            return Promise.resolve();
        }

        const p = PromiseUtils.createTrackingPromise();
        promises.push(p);
        return p.promise;
    };
};

/**
 * Creates an environment that manages the collection of hashes collected a) by the object graph
 * iterator that starts from all {@link AccessObj|Access[Mutable] objects} granting access to
 * the remote instance, and b) if `keepRunning` is `true` for any objects created while the
 * remote instance remains connected that it should have access to, or that it gains access to
 * because new rights are created. Hashes are removed from the collection when they are sent to
 * the remote instance.
 * @private
 * @param {function(number,*):Promise<*>} wsSend Websocket promisifier API send function created
 * by {@link module:websocket-promisifier|websocket-promisifier}
 * @param {function(Error)} onSendError
 * @param {function(SHA256Hash):boolean} addAccessibleHashToCache
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {number} maxNotificationDelay
 * @param {TrackingPromiseObj} exporterTracker The exporter tracker promise is used to cancel
 * any still running timers for throttled sending of collected hashes. When that promise
 * resolves there will not be a connection any more.
 * @returns {HashesCollectionApi} An object with methods to access the collection of hashes
 */
module.exports.create = function (
    wsSend: $PropertyType<WebsocketPromisifierAPI, 'send'>,
    onSendError: (Error) => void,
    addAccessibleHashToCache: (SHA256Hash) => boolean,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void,
    maxNotificationDelay: number,
    exporterTracker: TrackingPromiseObj<void>
): HashesCollectionApi {
    // When we send accessible hashes we send whatever is in this collection, emptying it
    const collectedHashes: Array<AccessibleObjectsList> = [];

    // API object property: Promises for all websocket messages sent but not yet fulfilled
    const activeSendPromises: Set<Promise<mixed>> = new Set();

    // The actual send function, which can throw an error or fulfill with a resolved or a rejected
    // promise
    const sendAccessibleObjectsEvent: AccessibleObjectsEventFn = createSendAccessibleObjectsEventFn(
        wsSend,
        activeSendPromises
    );

    const waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn = createWaitForRemoteToCatchUpFn(
        exporterTracker,
        subscribeToOnAcknowledgeMsg
    );

    // The timestamp argument is only provided when sendNow() is called directly, e.g. at the
    // end of the initial full synchronization. When called through the throttled wrapper there
    // will be no arguments passed through.
    const sendNow = (timestamp?: number): Promise<void> => {
        // Clone and then empty the array
        const copy: Array<AccessibleObjectsList> = [...collectedHashes];
        collectedHashes.length = 0;

        // If sendNow() is called from the throttled function wrapper this is a NOOP (the timer
        // no longer runs anyway), but when sendNow() is called directly this cancels any
        // running timers which become unnecessary since the function would find an empty list
        // when it is run. If there should be more data a new timer will be started anyway.
        cancelThrottled();

        return sendAccessibleObjectsEvent({
            list: copy,
            timestamp
        });
    };

    const {cancel: cancelThrottled, throttled: sendThrottled}: ThrottledFunction = FunctionUtils.throttleWithFixedDelay(
        sendNow,
        maxNotificationDelay,
        onSendError
    );

    exporterTracker.promise
    .catch(ignore => undefined)
    .then(() => cancelThrottled());

    // Hashes can be added from:
    // - The initial ACCESSIBLE_OBJECTS_EVENTS_REQUEST: object hash iterators which start with
    //   Access[Mutable] objects
    // The following may occur both before and after a full sync. from the initial request is done:
    // - Version map update events
    // - New Access[Mutable] object triggers object hash iterator
    // - New Group membership triggers finding of Access[Mutable] objects and then the object hash
    //   iterator
    // Messages for "accessible objects" are sent through a throttled function after a maximum
    // delay of maxNotificationDelay.
    const addHash: AddHashToCollection = (data: IteratorCbParam): void => {
        const wasAdded: boolean = addAccessibleHashToCache(data.hash);

        if (!wasAdded) {
            // Duplicate: This hash was already reported earlier
            return;
        }

        collectedHashes.push([data.hash, data.obj.type, data.hashesForIdReferences]);

        // The iterator does not (cannot) descend into BLOB/CLOB links and the version map updates
        // also only yield the object itself. That means BLOB links (i.e. everything that is not
        // a Reference object link to another ONE object) have to be added here too.

        data.links.blobs.forEach((blobHash: SHA256Hash): void => {
            addAccessibleHashToCache(blobHash);
            collectedHashes.push([blobHash, BINARY, null]);
        });

        data.links.clobs.forEach((clobHash: SHA256Hash): void => {
            addAccessibleHashToCache(clobHash);
            collectedHashes.push([clobHash, UTF8, null]);
        });

        sendThrottled();
    };

    const addHashAndWaitForRemote: AddHashToCollectionAndWait = async (data: IteratorCbParam): Promise<void> => {
        addHash(data);
        await waitForRemoteToCatchUp();
    };

    return {
        activeSendPromises,
        addHash,
        addHashAndWaitForRemote,
        sendNow
    };
};
