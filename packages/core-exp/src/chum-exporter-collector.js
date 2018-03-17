// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary} from './object-recipes';
import type {Void} from './type-checks';
import type {HashAndType} from './chum-base';
import type {WaitForRemoteToCatchUpFn} from './chum-exporter-find-objects';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {TrackingPromiseObj} from './promise-helpers';

type AccessibleObjectsEventFn = (Array<HashAndType>, Void<number>) => Promise<void>;

/**
 * @typedef {Object} HashesCollectionApi
 * @property {Set.<Promise.<*>>} activeSendPromises Promises for all "accessible objects" websocket
 * event messages we sent and which have not yet been fulfilled
 * @property {function(SHA256Hash,SHA256Hash=,OneObjectTypeNamesAndBinary,Array.<SHA256Hash>):Promise.<undefined>}
 *     addHash Add a hash, its ID hash (if applicable), its type, and an array of BLOBs that it
 *     links to to the collection. If a threshold number of hashes in the collection is exceeded
 *     this trigger the sending of all the thus far collected hashes to the remote instance.
 * @property {function(boolean)} sendAll Send all hashes in the collection to the remote instance
 */
export type HashesCollectionApi = {|
    activeSendPromises: Set<Promise<mixed>>,
    addHashFromIterator: (
        SHA256Hash,
        Void<SHA256Hash>,
        OneObjectTypeNamesAndBinary,
        Array<SHA256Hash>
    ) => Promise<void>,
    addHashFromVersionMapUpdate: (
        SHA256Hash,
        Void<SHA256Hash>,
        OneObjectTypeNamesAndBinary,
        Array<SHA256Hash>
    ) => void,
    sendNow: (Void<number>) => Promise<void>
|};

const FunctionHelpers = require('./function-helpers.js');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const PromiseHelpers = require('./promise-helpers.js');

const BINARY = require('./object-recipes.js').BINARY;
const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * The maximum amount of hashes sent in one "accessible hashes" event. When the collection
 * exceeds this amount of collected hashes it triggers the sending of all of them to the remote
 * instance.
 * @type {number}
 */
const AUTO_SEND_THRESHOLD: number = 50;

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
 * DETACHED FUNCTION (run through `setTimeout`) to send an "accessible objects" event to the
 * remote importer. The function is invoked by the collector of accessible hashes
 * 1) whenever the number of collected accessible hashes exceeds `AUTO_SEND_THRESHOLD`,
 * 2) when all iterators (there is one for each accessible root-level object) are done, and
 * 3) when a full synchronization has already been done and we are in "keepRunning" mode, in
 *    which case new hashes are not collected by using a threshold number of them but a threshold
 *    maximum delay, after which we send whatever we have, even if it is only one hash.
 * @private
 * @param {WebsocketPromisifierAPI} WebsocketObj An API object created by
 * {@link module:websocket-promisifier|websocket-promisifier}
 * @param {Set.<Promise.<*>>} activeSendPromises Set of all currently active
 * (unresolved) "sendAccessibleObjectsEvent" promises
 * @returns {function(Array.<HashAndType>,boolean=):Promise.<undefined>} Returns a function that
 * sends an ACCESSIBLE_OBJECTS_EVENT message
 */
const createSendAccessibleObjectsEventFn = (
    WebsocketObj: WebsocketPromisifierAPI,
    activeSendPromises: Set<Promise<mixed>>
) => async (
    list: Array<HashAndType>,
    timestamp?: number
): Promise<void> => {
    // "timestamp" needs to be sent in any case, but no data and also no "timestamp" does not
    if (timestamp === undefined && list.length === 0) {
        return Promise.resolve();
    }

    const responsePromise: Promise<mixed> = WebsocketObj.send(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        {
            list,
            timestamp
        }
    );

    // For one, Promise.prototype.finally still is rare, second, we outsource it to the
    // async/await using function introduced so that we don't need to use "old" promise
    // functions. It is easier to reason about a function that stops than about a function that
    // creates a promise that continues to run even after the function exited.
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

    // Each time an ACKNOWLEDGE request is received from the remote importer with a list of
    // hashes it has processed (retrieved or it determined it already has them) this function is
    // called with the new size of hashes we sent in "accessible hashes" events AND did not yet
    // receive an acknowledgement for. The remote instance's importer still is busy processing
    // these hashes. We don't want to let the list grow too large, so we let the iterator resume
    // only when the number of hashes in this list falls below a threshold.
    const onAck = (accessibleObjectsSize: number, unacknowledgedSize: number) => {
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
    return () => {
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
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {function(Error)} onSendError
 * @param {function():boolean} shouldStop
 * @param {function(SHA256Hash,SHA256Hash=):boolean} addAccessibleHashToCache
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {number} maxNotificationDelay
 * @returns {HashesCollectionApi} An object with methods to access the collection of hashes
 */
module.exports.create = function (
    WebsocketObj: WebsocketPromisifierAPI,
    onSendError: (Error) => void,
    shouldStop: () => boolean,
    addAccessibleHashToCache: (SHA256Hash, Void<SHA256Hash>) => boolean,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void,
    maxNotificationDelay: number
): HashesCollectionApi {
    // When we send accessible hashes we send whatever is in this collection, emptying it
    const collectedHashes: Array<HashAndType> = [];

    // API object property: Promises for all websocket messages sent but not yet fulfilled
    const activeSendPromises: Set<Promise<mixed>> = new Set();

    // The actual send function, which can throw an error or fulfill with a resolved or a rejected
    // promise
    const sendAccessibleObjectsEvent: AccessibleObjectsEventFn = createSendAccessibleObjectsEventFn(
        WebsocketObj,
        activeSendPromises
    );

    // ONLY IN keepRunning:true MODE and only for new objects caught by storage monitoring:
    // When sending less than AUTO_SEND_THRESHOLD wait to try to minimize nr. of messages
    // FunctionHelpers.throttleWithFixedDelay(fn, maxNotificationDelay);

    const waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn = createWaitForRemoteToCatchUpFn(
        subscribeToOnAcknowledgeMsg
    );

    const sendNow = (timestamp?: number): Promise<void> => {
        // Clone and then empty the array
        const copy: Array<HashAndType> = [...collectedHashes];
        collectedHashes.length = 0;
        return sendAccessibleObjectsEvent(copy, timestamp);
    };

    const sendThrottled: () => void = FunctionHelpers.throttleWithFixedDelay(
        sendNow,
        maxNotificationDelay,
        onSendError
    );

    // Can be called from
    // - initial ACCESSIBLE_OBJECTS_EVENTS_REQUEST: object hash iterators which start with
    //   Access[Mutable] objects
    // The following may occur both before and after a full sync. from the initial request is done
    // - version map update events
    // - new Access[Mutable] object triggers object hash iterator
    // - new Group membership triggers finding of Access[Mutable] objects and then the object hash
    //   iterator
    // As long as the initially requested full synchronization is still running "accessible
    // objects" events are only sent to the remote instance's importer when AUTO_SEND_THRESHOLD
    // is reached. After the full sync. is done "accessible objects" are sent
    // - when AUTO_SEND_THRESHOLD is reached (not using the throttled function!)
    // - through a throttled function after a maximum delay of maxNotificationDelay
    const addHash = (
        hash: SHA256Hash,
        idHash: Void<SHA256Hash>,
        type: OneObjectTypeNamesAndBinary,
        blobs: Array<SHA256Hash>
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

        // The iterator does not (cannot) descend into BLOB links
        blobs.forEach((blobHash: SHA256Hash): void => {
            addAccessibleHashToCache(blobHash);
            collectedHashes.push({
                hash: blobHash,
                type: BINARY
            });
        });

    };

    const addHashFromIterator = async (
        hash: SHA256Hash,
        idHash: Void<SHA256Hash>,
        type: OneObjectTypeNamesAndBinary,
        blobs: Array<SHA256Hash>
    ): Promise<void> => {
        if (shouldStop()) {
            // Throwing this specific error stops the iterator without letting its promise
            // reject. This enables us to let only actual (unexpected) errors cause that promise
            // to reject.
            throw new ObjectGraphIterator.StopIterator();
        }

        addHash(hash, idHash, type, blobs);

        if (collectedHashes.length > AUTO_SEND_THRESHOLD) {
            try {
                await sendNow();

                // This pauses the entire iterator to give the remote importer time to process
                // hashes. The wait function will ALWAYS wait for the next ACKs from the remote
                // importer before even considering resolving this promise. It does not check the
                // wait-condition right away but only after an ACKNOWLEDGE request is received and
                // the acknowledged hashes have been removed from our accessibleHashes Map
                // maintained by chum-exporter.
                await waitForRemoteToCatchUp();
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    };

    const addHashFromVersionMapUpdate = (
        hash: SHA256Hash,
        idHash: Void<SHA256Hash>,
        type: OneObjectTypeNamesAndBinary,
        blobs: Array<SHA256Hash>
    ): void => {
        addHash(hash, idHash, type, blobs);
        sendThrottled();
    };

    return {
        activeSendPromises,
        addHashFromIterator,
        addHashFromVersionMapUpdate,
        sendNow
    };
};
