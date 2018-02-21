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
import type {SimpleQueue} from './queue';
import type {ExporterEventFunctions} from './chum-exporter-event-functions';
import type {IteratorCbParam} from './object-graph-iterator';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';
import type {HashAndType} from './chum-base';
import type {TrackingPromise} from './promise-helpers';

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
const Queue = require('./queue.js');
const StorageAccess = require('./storage-access.js');

const BINARY = require('./object-recipes.js').BINARY;

// Send at most this many hashes per "accessible hashes" event
const MAX_HASHES_PER_EVENT: number = 50;

/**
 * @private
 * @param {ExporterEventFunctions} EventFunctions
 * @param {TrackingPromise} queueProcessorTracker
 * @param {SimpleQueue} accessibleHashesQueue
 * @returns {function(boolean)} Returns a function that runs decoupled and is not allowed to
 * throw an exception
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
        done,
        list: hashes
    })
    .catch((err: Error) => {
        // This could be an error sent from the remote instance's importer
        err.stack += (new Error()).stack;
        queueProcessorTracker.reject(err);
    });
};

/**
 * Decoupled function run through `setTimeout`  by the event handler for
 * ACCESSIBLE_OBJECTS_EVENTS_REQUEST requests from the remote instance.
 * @param {ExporterEventFunctions} EventFunctions Functions to send events to the remote instance
 * @param {function(function())} onWebsocketClose Takes a function that is called the websocket
 * closes, regardless of reason
 * @param {function(SHA256Hash,?SHA256Hash)} addAccessibleHashToCache The cache is used for
 * access control for incoming requests
 * @param {SHA256Hash} personIdUsedByRemote The remote instance used this Person ID hash for
 * authentication
 * @param {TrackingPromise} queueProcessorTracker The promise is resolved when a) the iterator
 * is done and b) the queue of accessible hashes is empty (everything has been sent). The
 * promise is rejected when there is an exception in this function or in the queue processor
 * function
 * @returns {function(number,boolean):Promise<void>}
 */
module.exports.createFindAccessibleObjectsDETACHED = (
    EventFunctions: ExporterEventFunctions,
    onWebsocketClose: (() => Promise<void> | void) => mixed,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash: ?SHA256Hash) => mixed,
    personIdUsedByRemote: SHA256Hash,
    queueProcessorTracker: TrackingPromise<void>
) => async (
    since: number,
    idObjectsLatestOnly: boolean
): Promise<void> => {
    const accessibleHashesQueue: SimpleQueue<HashAndType> = Queue.create();

    let stopIterator: boolean = false;

    onWebsocketClose(() => {
        clearInterval(eventInterval);
        accessibleHashesQueue.clear();
        stopIterator = true;
        queueProcessorTracker.resolve();
    });

    // Create an exception-intercepting wrapper function for detached functions whose errors
    // would end up with the runtime, resulting in an "Uncaught error" or an "Unhandled
    // promise rejection" Javascript runtime error.
    const errorWraper = FunctionHelpers.createAsyncErrorWrapper((err: Error): void => {
        queueProcessorTracker.reject(err);
    });

    const queueProcessorFn = errorWraper(
        createProcessQueueFn(
            EventFunctions,
            queueProcessorTracker,
            accessibleHashesQueue
        )
    );

    // Start a queue processor with a slight delay to give the I/O heavy iterator a head start
    const eventInterval: IntervalID = setInterval(queueProcessorFn, 25);

    // Map of Access object hashes and their respective creation timestamp. The timestamps are
    // used to find the timestamp that after synchronization has finished is going to indicate
    // the cutoff timestamp for future synchronizations because we already exchanged everything
    // created before the given date-time
    const accessible: Array<HashAndIdHashAndTimestamp> = await StorageAccess.findAccessibleAccessObjHashes(
        personIdUsedByRemote,
        since
    );

    const collectAccessibleHashes = (o: IteratorCbParam): void => {
        if (stopIterator) {
            // throwing an error stops the iterator and lets it resolve with this error
            throw new Error('Stop iteration');
        }

        addAccessibleHashToCache(o.hash, o.idHash);

        accessibleHashesQueue.enqueue({
            hash: o.hash,
            type: o.obj.type
        });

        // The iterator does not (cannot) descend into BLOB links
        o.links.hashes.forEach((blobHash: SHA256Hash) => {
            addAccessibleHashToCache(blobHash);
            accessibleHashesQueue.enqueue({
                hash: blobHash,
                type: BINARY
            });
        });
    };

    try {
        await Promise.all(
            accessible.map(
                ({hash, idHash}: HashAndIdHashAndTimestamp) => ObjectGraphIterator.iterate({
                    hash,
                    idHash,
                    fn: collectAccessibleHashes,
                    topDown: false,
                    idObjectsLatestOnly: true
                })
            )
        );
    } finally {
        clearInterval(eventInterval);

        // TODO This does not consider the max. hashes chunk size being sent at once
        setTimeout(queueProcessorFn, 0, true);

        await queueProcessorTracker.promise;

        queueProcessorTracker.resolve();
    }
};
