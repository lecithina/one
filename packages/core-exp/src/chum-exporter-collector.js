// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary} from './object-recipes';
import type {Void} from './type-checks';
import type {HashAndType} from './chum-base';
import type {WaitForRemoteToCatchUpFn} from './chum-exporter-find-objects';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

type AccessibleObjectsEventFn = (Array<HashAndType>, Void<boolean>) => Promise<void>;

/**
 * @typedef {Object} HashesCollectionApi
 * @property {Set.<Promise.<*>>} activeSendPromises Promises for all "accessible objects" websocket
 * event messages we sent and which have not yet been fulfilled
 * @property {function(SHA256Hash,SHA256Hash=,OneObjectTypeNamesAndBinary,Array.<SHA256Hash>):Promise.<undefined>}
 * addHash Add a hash, its ID hash (if applicable), its type, and an array of BLOBs that it links
 * to to the collection. If a threshold number of hashes in the collection is exceeded this
 * trigger the sending of all the thus far collected hashes to the remote instance.
 * @property {function(boolean)} sendAll Send all hashes in the collection to the remote instance
 */
export type HashesCollectionApi = {|
    activeSendPromises: Set<Promise<mixed>>,
    add: (
        SHA256Hash,
        Void<SHA256Hash>,
        OneObjectTypeNamesAndBinary,
        Array<SHA256Hash>
    ) => Promise<void>,
    sendAll: (boolean) => Promise<void>
|};

const FunctionHelpers = require('./function-helpers.js');
const ObjectGraphIterator = require('./object-graph-iterator.js');

const BINARY = require('./object-recipes.js').BINARY;
const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * The maximum amount of hashes sent in one "accessible hashes" event (Array<HashAndType> and a
 * "done" boolean flag indicating whether a full sync. has been done of all currently accessible
 * objects). When the collection exceeds this amount of collected hashes it triggers the sending
 * of all of them to the remote instance.
 * @type {number}
 */
const AUTO_SEND_THRESHOLD: number = 50;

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
 * 1) whenever the number of collected accessible hashes exceeds `MAX_HASHES_PER_EVENT`,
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
    done?: boolean = false
): Promise<void> => {
    // The "done:true" needs to be sent in any case, but no data *and* no "done" flag does not
    if (!done && list.length === 0) {
        return Promise.resolve();
    }

    const responsePromise: Promise<mixed> = WebsocketObj.send(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        {
            done,
            list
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
 * @param {function(SHA256Hash,SHA256Hash=)} addAccessibleHashToCache
 * @param {WaitForRemoteToCatchUpFn} waitForRemoteToCatchUp
 * @returns {HashesCollectionApi} An object with methods to access the collection of hashes
 */
module.exports.create = function (
    WebsocketObj: WebsocketPromisifierAPI,
    onSendError: (Error) => void,
    shouldStop: () => boolean,
    addAccessibleHashToCache: (SHA256Hash, Void<SHA256Hash>) => void,
    waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn
): HashesCollectionApi {
    // We add new hashes to this collection until we reach MAX_HASHES_PER_EVENT. Then we end
    // the hashes after cloning and then emptying the contents. When all accessible objects have
    // been found by the iterators there will probably be an amount less than MAX_HASHES_PER_EVENT
    // left, which needs to be sent.
    const collectedHashes: Array<HashAndType> = [];

    // SETUP THE DETACHED SEND FUNCTION (requires error wrapper)
    const errorWrapper = FunctionHelpers.createAsyncErrorWrapper(onSendError);
    const activeSendPromises: Set<Promise<mixed>> = new Set();
    // The actual function, which can throw an error or fulfill with a resolved or a rejected
    // promise
    const sendAccessibleObjectsEvent: AccessibleObjectsEventFn = createSendAccessibleObjectsEventFn(
        WebsocketObj,
        activeSendPromises
    );
    // The wrapper function, which always ends with a resolved promise and never rejects
    const sendAccessibleObjectsEventDETACHED: AccessibleObjectsEventFn = errorWrapper(
        sendAccessibleObjectsEvent
    );

    const sendAll = (done: boolean = false): Promise<void> => {
        // Clone and then empty the array
        const copy: Array<HashAndType> = [...collectedHashes];
        collectedHashes.length = 0;
        return sendAccessibleObjectsEvent(copy, done);
    };

    const add = async (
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

        addAccessibleHashToCache(hash, idHash);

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

        if (collectedHashes.length > AUTO_SEND_THRESHOLD) {
            setTimeout(sendAccessibleObjectsEventDETACHED, 0, [...collectedHashes], true);
            collectedHashes.length = 0;

            // This pauses the entire iterator to give the remote importer time to process hashes.
            // The wait function will ALWAYS wait for the next ACKs from the remote importer before
            // even considering resolving this promise. It does not check the wait-condition right
            // away but only after an ACKNOWLEDGE request is received and the acknowledged hashes
            // have been removed from our accessibleHashes Map maintained by chum-exporter.
            await waitForRemoteToCatchUp();
        }
    };

    return {
        activeSendPromises,
        add,
        sendAll
    };
};
