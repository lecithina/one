// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary, SHA256Hash} from './object-recipes';
import type {ExporterEventFunctions} from './chum-exporter-event-functions';
import type {IteratorCbParam} from './object-graph-iterator';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';
import type {HashAndType} from './chum-base';
import type {TrackingPromise} from './promise-helpers';
import type {SimpleQueue} from './queue';

/**
 * @typedef {Object} HashAndIdHashAndType
 * @property {SHA256Hash} hash
 * @property {SHA256Hash} [idHash]
 * @property {(OneObjectTypeNamesAndBinary)} type
 */
export type HashAndIdHashAndType = {|
    hash: SHA256Hash,
    idHash: ?SHA256Hash,
    type: OneObjectTypeNamesAndBinary
|};

const FunctionHelpers = require('./function-helpers.js');
// const MessageBus = require('./message-bus.js').create('chum-exporter-iterator');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const PromiseHelpers = require('./promise-helpers.js');
const Queue = require('./queue.js');
const StorageAccess = require('./storage-access.js');

const BINARY = require('./object-recipes.js').BINARY;

// Send at most this many hashes per "accessible hashes" event
const MAX_HASHES_PER_EVENT: number = 100;

/**
 * @private
 * @param {ExporterEventFunctions} EventFunctions
 * @param {TrackingPromise} queueProcessorTracker
 * @param {SimpleQueue.<HashAndType>} accessibleHashesQueue
 * @returns {function(boolean)} Returns a function that gets a boolean parameter indicating
 * whether or not the iterators are done (there is one per accessible root object). When the
 * iterator is done (parameter is `true`) the function still keeps invoking itself until the
 * queue is empty.
 */
const createProcessQueueFn = (
    EventFunctions: ExporterEventFunctions,
    queueProcessorTracker: TrackingPromise<void>,
    accessibleHashesQueue: SimpleQueue<HashAndType>
) => function processQueue (
    done: boolean = false
): void {
    if (accessibleHashesQueue.isEmpty()) {
        if (done) {
            queueProcessorTracker.resolve();
        }

        return;
    }

    const hashes: Array<HashAndType> = accessibleHashesQueue.dequeueN(
        Math.min(MAX_HASHES_PER_EVENT, accessibleHashesQueue.size())
    );

    // This runs in parallel after sending the data to the websocket (and then sits waiting
    // for the reply that fulfills the promise), decoupled from this (already decoupled)
    // function
    EventFunctions.sendAccessibleObjectsEvent({
        done: done && accessibleHashesQueue.isEmpty(),
        list: hashes
    })
    .catch((err: Error) => {
        // This could be an error sent from the remote instance's importer
        err.stack += (new Error()).stack;
        queueProcessorTracker.reject(err);
    });

    // The 2nd condition means the function keeps getting invoked until the queue is empty. If
    // done was true the function keeps invoking itself with done=true until the queue is empty.
    if (!done || !accessibleHashesQueue.isEmpty()) {
        setTimeout(processQueue, 100, done);
    }
};

/**
 * @private
 * @param {function():boolean} shouldStop
 * @param {ExporterEventFunctions} EventFunctions
 * @param {function((SHA256Hash,?SHA256Hash))} addAccessibleHashToCache The cache used by the
 * service functions to find out if a requested hash (file) is accessible to the remote
 * instance, and to get the ID hash for the hash if it is a versioned object (for logging)
 * @param {SimpleQueue.<HashAndType>} accessibleHashesQueue
 * @returns {Function} Returns function to collect hash and type from the iterator and place
 * them in an array to collect some of them before sending the collected hashes to the remote
 * instance
 */
const createCollectAndSendAccessibleHashesFn = (
    shouldStop: () => boolean,
    EventFunctions: ExporterEventFunctions,
    addAccessibleHashToCache: (SHA256Hash, ?SHA256Hash) => mixed,
    accessibleHashesQueue: SimpleQueue<HashAndType>
) => (
    accessibleObjectData: IteratorCbParam
): void => {
    if (shouldStop()) {
        // Throwing this specific error stops the iterator without letting its promise
        // reject. This enables us to let only actual (unexpected) errors cause that promise
        // to reject.
        throw new ObjectGraphIterator.StopIterator();
    }

    addAccessibleHashToCache(accessibleObjectData.hash, accessibleObjectData.idHash);

    accessibleHashesQueue.enqueue({
        hash: accessibleObjectData.hash,
        type: accessibleObjectData.obj.type
    });

    // The iterator does not (cannot) descend into BLOB links
    accessibleObjectData.links.hashes.forEach((blobHash: SHA256Hash) => {
        addAccessibleHashToCache(blobHash);
        accessibleHashesQueue.enqueue({
            hash: blobHash,
            type: BINARY
        });
    });
};

/**
 * Decoupled function run through `setTimeout`  by the event handler for
 * ACCESSIBLE_OBJECTS_EVENTS_REQUEST requests from the remote instance.
 *
 * ## Three components
 *
 * 1. The finding of accessible root objects
 *
 * 2. Graph iteration over all objects reachable from the root elements - this includes a
 *    callback function that collects the results and places them in a queue for detached
 *    processing in the next step
 *
 * 3. Sending of "accessible objects" events based on what the first process finds
 *
 * @param {ExporterEventFunctions} EventFunctions Functions to send events to the remote instance
 * @param {function(function())} onWebsocketClose Takes a function that is called the websocket
 * closes, regardless of reason
 * @param {function(SHA256Hash,?SHA256Hash)} addAccessibleHashToCache The cache is used for
 * access control for incoming requests
 * @param {SHA256Hash} personIdUsedByRemote The remote instance used this Person ID hash for
 * authentication
 * @param {TrackingPromise} iteratorTracker The promise is resolved when a) the iterator
 * is done and b) the queue of accessible hashes is empty (everything has been sent). The
 * promise is rejected when there is an exception in this function (caught by the parent function
 * that called us using an error wrapper function) or in the decoupled queue processor function
 * @returns {function(number,boolean):Promise<void>}
 */
module.exports.createFindAccessibleObjectsDETACHED = (
    EventFunctions: ExporterEventFunctions,
    onWebsocketClose: (() => Promise<void> | void) => mixed,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash: ?SHA256Hash) => mixed,
    personIdUsedByRemote: SHA256Hash,
    iteratorTracker: TrackingPromise<void>
) => async (
    since: number,
    idObjectsLatestOnly: boolean
): Promise<void> => {
    // TODO Also needs to be stopped by exporter when other things have errors
    let stopIterator: boolean = false;

    onWebsocketClose(() => {
        stopIterator = true;
        iteratorTracker.resolve();
    });

    // For convenience: Track the end condition of the decoupled running queue processor
    // with a promise (fits better into our async/await based code than callbacks)
    const queueProcessorTracker: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    // Queue processor errors are exporter errors
    queueProcessorTracker.promise.catch(iteratorTracker.reject);

    // STEP #1
    // Map of Access object hashes and their respective creation timestamp. The timestamps are
    // used to find the timestamp that after synchronization has finished is going to indicate
    // the cutoff timestamp for future synchronizations because we already exchanged everything
    // created before the given date-time
    const accessible: Array<HashAndIdHashAndTimestamp> = await StorageAccess.findAccessibleAccessObjHashes(
        personIdUsedByRemote,
        since
    );

    // Queue to collect accessible object data coming from the iterator piece by piece
    const queue: SimpleQueue<HashAndType> = Queue.create();

    // Create a DETACHED PROCESS that periodically sends the data collected in the queue to the
    // remote instance as "accessible objects" events.
    const onSendFnError = (err: Error): void => {
        stopIterator = true;
        queue.clear();
        // This also rejects the exporterTracker promise (set up in the parent create() function)
        iteratorTracker.reject(err);
    };
    const sendAccessibleHashesErrorWrapper = FunctionHelpers.createAsyncErrorWrapper(onSendFnError);
    const sendAccessibleObjectsEventDETACHED = sendAccessibleHashesErrorWrapper(
        createProcessQueueFn(EventFunctions, queueProcessorTracker, queue)
    );
    // Give the iterator(s) a headstart to find accessible objects and put something in the queue
    setTimeout(sendAccessibleObjectsEventDETACHED, 40, false);

    // STEP #3
    // Iterator callback to collect output from the find-accessible-hashes iterator(s) and place
    // them in the queue. Errors are reported through the iterator.
    const collectAccessibleHashesFn = createCollectAndSendAccessibleHashesFn(
        () => stopIterator,
        EventFunctions,
        addAccessibleHashToCache,
        queue
    );

    // STEP #2
    try {
        await Promise.all(
            accessible.map(
                ({hash, idHash}: HashAndIdHashAndTimestamp) => ObjectGraphIterator.iterate({
                    hash,
                    idHash,
                    fn: collectAccessibleHashesFn,
                    topDown: false,
                    idObjectsLatestOnly: true
                })
            )
        );
    } catch (err) {
        // Note that normal stop via "stopIterator" won't cause an iterator promise rejection,
        // so here we always have an actual unexpected error
        iteratorTracker.reject(err);
    }

    try {
        // Calling it with null tells the function to send everything, the iterator is over and
        // there will be no more new hashes added and this is its last call

        // TODO SENDING ACCESSIBLE HASHES IS NOT YET COMPLETE

        iteratorTracker.resolve();
    } catch (err) {
        iteratorTracker.reject(err);
    }
};
