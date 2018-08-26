// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary} from './core-types.js';
import type {Void} from './type-checks.js';
import type {HashAndType} from './chum-base.js';
import type {WaitForRemoteToCatchUpFn} from './chum-exporter-find-objects.js';
import type {TrackingPromiseObj} from './promise-helpers.js';

type AccessibleObjectsEventFn = (Array<HashAndType>, Void<number>) => Promise<void>;

/**
 * Type of function in {@link HashesCollectionApi} to add hashes to the collection
 * @typedef {function(SHA256Hash,SHA256Hash=,OneObjectTypeNamesAndBinary,SHA256Hash[],number=)}
 */
export type AddHashToCollection = (
    SHA256Hash,
    Void<SHA256Hash>,
    OneObjectTypeNamesAndBinary,
    Array<SHA256Hash>,
    Array<SHA256Hash>,
    Void<number>
) => void;

/**
 * Type of function in {@link HashesCollectionApi} to add hashes to the collection
 * @typedef {function(SHA256Hash,SHA256Hash=,OneObjectTypeNamesAndBinary,SHA256Hash[],number=):Promise.<undefined>}
 */
export type AddHashToCollectionAndWait = (
    SHA256Hash,
    Void<SHA256Hash>,
    OneObjectTypeNamesAndBinary,
    Array<SHA256Hash>,
    Array<SHA256Hash>,
    Void<number>
) => Promise<void>;

/**
 * @typedef {Object} HashesCollectionApi
 * @property {Set.<Promise.<*>>} activeSendPromises Promises for all "accessible objects" websocket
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

const FunctionHelpers = require('./function-helpers.js');
const PromiseHelpers = require('./promise-helpers.js');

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
 * Map<SHA256Hash, ?SHA256Hash> storing the hashes and (if applicable) ID hashes of collected
 * accessible hashes falls below this amount of entries. This map is grown by collecting
 * accessible hashes and it is reduced each time the remote instance sends an acknowledgement
 * message with an Array<SHA256Hash> of hashes it processed (it does not need them or it
 * downloaded them from us).
 * @type {number}
 */
const RESUME_THRESHOLD = 50;

/**
 * A parallel (asynchronous) part of the function created by
 * {@link createSendAccessibleObjectsEventFn}.
 * This code has been "outsourced" into an extra function so that we can use async/await. If
 * this was left in its original place we would have to use .then()/.catch() promise functions
 * because we could not "await" the result right there.
 * @private
 * @param {function()} onResponsePromiseFulfillment
 * @param {Promise.<*>} responsePromise
 * @returns {Promise<void>} Returns a promise that may be rejected
 */
const awaitAccessibleObjectsResponse = async function (
    onResponsePromiseFulfillment: () => void,
    responsePromise: Promise<mixed>
): Promise<void> {
    let response: mixed;

    try {
        response = await responsePromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        onResponsePromiseFulfillment();
    }

    // It may seem excessive to check "nothing", but if we get something else this is worth
    // reporting - there should not be any value.
    if (response !== undefined) {
        throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
    }
};

/**
 * Creates a function to send an "accessible objects" event to the remote importer.
 * @private
 * @param {function(number,*):Promise<*>} wsSend Websocket promisifier API send function created
 * by {@link module:websocket-promisifier|websocket-promisifier}
 * @param {Set.<Promise.<*>>} activeSendPromises Set of all currently active
 * (unresolved) "sendAccessibleObjectsEvent" promises
 * @returns {function(Array.<HashAndType>,boolean=):Promise.<undefined>} Returns a function that
 * sends an ACCESSIBLE_OBJECTS_EVENT message
 */
const createSendAccessibleObjectsEventFn = (
    wsSend: (type: number, ...args: Array<mixed>) => Promise<mixed>,
    activeSendPromises: Set<Promise<mixed>>
) => async (
    list: Array<HashAndType>,
    timestamp?: number
): Promise<void> => {
    // "timestamp" needs to be sent in any case, but no data and also no "timestamp" does not
    if (timestamp === undefined && list.length === 0) {
        return Promise.resolve();
    }

    const responsePromise: Promise<mixed> = wsSend(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        {
            list,
            timestamp
        }
    );

    const onResponsePromiseFulfillment = () => void activeSendPromises.delete(responsePromise);

    activeSendPromises.add(
        awaitAccessibleObjectsResponse(onResponsePromiseFulfillment, responsePromise)
    );

    await responsePromise;
};

/**
 * Creates a function that returns a promise that resolves when the number of entries in the Map
 * of accessible hashes (managed by parent module {@link module:chum-exporter.create|chum-exporter})
 * is less than `RESUME_THRESHOLD`. This function is used to pause iterators by letting them
 * wait for the hash-collecting callbacks, which in turn wait for this function's promise to
 * resolve.
 * @private
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @returns {WaitForRemoteToCatchUpFn} Returns a function that returns a promise that fulfills
 * when the net number of accessible hashes falls below a threshold value
 */
const createWaitForRemoteToCatchUpFn = (
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void
): WaitForRemoteToCatchUpFn => {
    // List of unresolved promises. As soon as they are resolved the iterator callback function
    // that waited exits and we don't need it any more. Each new call to the wait-function
    // creates a fresh promise that is stored here until it is fulfilled.
    const promises: Array<TrackingPromiseObj<void>> = [];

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

        const p = PromiseHelpers.createTrackingPromise();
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
 * @param {function(SHA256Hash,SHA256Hash=):boolean} addAccessibleHashToCache
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {number} maxNotificationDelay
 * @param {TrackingPromiseObj} exporterTracker The exporter tracker promise is used to cancel
 * any still running timers for throttled sending of collected hashes. When that promise
 * resolves there will not be a connection any more.
 * @returns {HashesCollectionApi} An object with methods to access the collection of hashes
 */
module.exports.create = function (
    wsSend: (type: number, ...args: Array<mixed>) => Promise<mixed>,
    onSendError: (Error) => void,
    addAccessibleHashToCache: (SHA256Hash, Void<SHA256Hash>) => boolean,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void,
    maxNotificationDelay: number,
    exporterTracker: TrackingPromiseObj<void>
): HashesCollectionApi {
    // When we send accessible hashes we send whatever is in this collection, emptying it
    const collectedHashes: Array<HashAndType> = [];

    // API object property: Promises for all websocket messages sent but not yet fulfilled
    const activeSendPromises: Set<Promise<mixed>> = new Set();

    // The actual send function, which can throw an error or fulfill with a resolved or a rejected
    // promise
    const sendAccessibleObjectsEvent: AccessibleObjectsEventFn = createSendAccessibleObjectsEventFn(
        wsSend,
        activeSendPromises
    );

    const waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn = createWaitForRemoteToCatchUpFn(
        subscribeToOnAcknowledgeMsg
    );

    const sendNow = (timestamp?: number): Promise<void> => {
        // Clone and then empty the array
        const copy: Array<HashAndType> = [...collectedHashes];
        collectedHashes.length = 0;
        return sendAccessibleObjectsEvent(copy, timestamp);
    };

    const sendThrottled: (timestamp?: number) => () => void = FunctionHelpers.throttleWithFixedDelay(
        sendNow,
        maxNotificationDelay,
        onSendError
    );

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
    const addHash: AddHashToCollection = (
        hash: SHA256Hash,
        idHash: Void<SHA256Hash>,
        type: OneObjectTypeNamesAndBinary,
        blobs: Array<SHA256Hash>,
        clobs: Array<SHA256Hash>,
        timestamp?: number
    ): void => {
        const wasAdded: boolean = addAccessibleHashToCache(hash, idHash);

        if (!wasAdded) {
            // Duplicate: This hash was already reported earlier
            return;
        }

        collectedHashes.push({
            hash,
            type
        });

        // The iterator does not (cannot) descend into BLOB/CLOB links and the version map updates
        // also only yield the object itself. That means BLOB links (i.e. everything that is not
        // a Reference object link to another ONE object) have to be added here too.

        blobs.forEach((blobHash: SHA256Hash): void => {
            addAccessibleHashToCache(blobHash);
            collectedHashes.push({
                hash: blobHash,
                type: BINARY
            });
        });

        clobs.forEach((clobHash: SHA256Hash): void => {
            addAccessibleHashToCache(clobHash);
            collectedHashes.push({
                hash: clobHash,
                type: UTF8
            });
        });

        const cancel: () => void = sendThrottled(data.createdAtOrBefore);
        exporterTracker.promise
        .catch(ignore => undefined)
        .then(() => cancel());
    };

    const addHashAndWaitForRemote: AddHashToCollectionAndWait = async (
        hash: SHA256Hash,
        idHash: Void<SHA256Hash>,
        type: OneObjectTypeNamesAndBinary,
        blobs: Array<SHA256Hash>,
        clobs: Array<SHA256Hash>,
        timestamp?: number
    ): Promise<void> => {
        addHash(hash, idHash, type, blobs, clobs, timestamp);
        await waitForRemoteToCatchUp();
    };

    return {
        activeSendPromises,
        addHash,
        addHashAndWaitForRemote,
        sendNow
    };
};
