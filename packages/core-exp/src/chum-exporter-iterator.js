// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {IteratorCbParam} from './object-graph-iterator';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';
import type {HashAndType} from './chum-base';
import type {TrackingPromiseObj} from './promise-helpers';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {AccessObj, IdReferenceObj} from './object-recipes';
import type {Void} from './type-checks';
import type {VersionMapEntry} from './storage';

/**
 * @typedef {function():Promise.<undefined>} WaitForRemoteToCatchUpFn
 */
type WaitForRemoteToCatchUpFn = () => Promise<void>;

/**
 * @typedef {function(IteratorCbParam=):Promise.<undefined>} HashesCollectorFn
 */
type HashesCollectorFn = (IteratorCbParam) => Promise<void>;

const FindAccessObjects = require('./find-access-objects.js');
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter-iterator');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const PromiseHelpers = require('./promise-helpers.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects');
const VersionMapUpdater = require('./version-map-updater.js');

const BINARY = require('./object-recipes.js').BINARY;
const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

const MAX_HASHES_PER_EVENT: number = 50;
const RESUME_THRESHOLD = 50;
const SIMULTANEOUS_ITERATORS = 2;

/**
 * This code has been "outsourced" into an extra function so that we can use async/await. If
 * this was left in its original place we would have to use .then()/.catch() promise functions
 * because we could not "await" the result right there.
 * @private
 * @param {function(Promise)} removePromiseFromCollection
 * @param {Promise.<*>} responsePromise
 * @returns {Promise<void>} Returns a promise that may be rejected
 */
const checkSendAccessibleObjectsResponse = async function (
    removePromiseFromCollection: (Promise<mixed>) => void,
    responsePromise: Promise<mixed>
): Promise<void> {
    let response: mixed;

    try {
        response = await responsePromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    } finally {
        removePromiseFromCollection(responsePromise);
    }

    // It may seem excessive to check "nothing", but if we get something else this is worth
    // reporting - there should not be any value.
    if (response !== undefined) {
        throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
    }
};

/**
 * Function to send an "accessible objects" event to the remote importer. The function is
 * invoked by the `collectAccessibleHashes` callback for the object graph iterator 1) whenever
 * the number of collected accessible hashes exceeds `MAX_HASHES_PER_EVENT`, 2) when all
 * iterators (there is one for each accessible root-level object) are done.
 * @private
 * @param {WebsocketPromisifierAPI} WebsocketObj An API object created by
 * {@link module:websocket-promisifier|websocket-promisifier}
 * @param {Set.<Promise.<*>>} activeSendFunctionsPromises Set of all currently active
 * (unresolved) "sendAccessibleObjectsEvent" promises
 * @returns {function(Array.<HashAndType>,boolean=):Promise.<undefined>} Returns a function that
 * returns a promise that never rejects
 */
const createSendAccessibleObjectsEventFn = (
    WebsocketObj: WebsocketPromisifierAPI,
    activeSendFunctionsPromises: Set<Promise<mixed>>
) => async (
    list: Array<HashAndType>,
    done?: boolean = false
): Promise<void> => {
    // The "done:true" needs to be sent in any case, but no data *and* no "done" flag does not
    if (!done && list.length === 0) {
        return;
    }

    const responsePromise: Promise<mixed> = WebsocketObj.send(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        {
            done,
            list
        }
    );

    activeSendFunctionsPromises.add(
        checkSendAccessibleObjectsResponse(
            (p: Promise<mixed>) => void activeSendFunctionsPromises.delete(p),
            responsePromise
        )
    );

    try {
        await responsePromise;
    } catch (ignore) {
        // This function is run through setTimeout by teh accessible-objects collector and
        // should therefore never reject the promise. Errors are sent through the promise that
        // was added to Set activeSendFunctionsPromises and are handled by the main function at
        // the very end.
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
 * @private
 * @param {function():boolean} shouldStop
 * @param {number} cutoffTimestamp Provided by the remote instance that called or exporter's
 * `ACCESSIBLE_OBJECTS_EVENTS_REQUEST` service. If missing it is there set to 0, so here we get
 * a number for sure. We only collect the object and send it to the remote instance if it's
 * `createdAtOrBefore` timestamp is later than this cutoff timestamp, because that means it was
 * created after the last synchronization took place.
 * @param {boolean} keepRunning The value of the `keepRunning` parameter sent by the remote
 * instance in its request for accessible object events. The service function receiving the
 * request made sure it matches our own local setting used in our importer.
 * @param {function(SHA256Hash,SHA256Hash=)} addAccessibleHashToCache The cache used by the
 * service functions to find out if a requested hash (file) is accessible to the remote
 * instance, and to get the ID hash for the hash if it is a versioned object (for logging)
 * @param {function(SHA256Hash)} addIdLinkHashToCache The cache used to subscribe to version map
 * update events
 * @param {WaitForRemoteToCatchUpFn} waitForRemoteToCatchUp
 * @param {function(Array<HashAndType>,boolean=)} sendAccessibleObjectsEventDETACHED The
 * function returns a promise that never rejects - promise rejections are collected in the main
 * function `createFindAccessibleObjectsDETACHED` and "await"-ed at the very end
 * @param {Array.<HashAndType>} collectedHashes MUTATED This array is the container for the hashes
 * that are collected each time the returned function is called by the iterator.
 * @returns {HashesCollectorFn} Returns function to collect hash and type from the iterator and
 * place them in an array to collect some of them before sending the collected hashes to the
 * remote instance
 * @throws {StopIterator} **The returned function** throws a `StopIterator` error to stop the
 * iterator it is called from. The iterator will stop but then not itself throw an error if it
 * sees this special error.
 */
const createCollectAndSendAccessibleHashesFn = (
    shouldStop: () => boolean,
    cutoffTimestamp: number,
    keepRunning: boolean,
    addAccessibleHashToCache: (SHA256Hash, Void<SHA256Hash>) => void,
    addIdLinkHashToCache: (SHA256Hash) => void,
    waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn,
    sendAccessibleObjectsEventDETACHED: (Array<HashAndType>, Void<boolean>) => Promise<void>,
    collectedHashes: Array<HashAndType>
) => async (
    objectData: IteratorCbParam
): Promise<void> => {
    // Placed AFTER the "last call" condition so that if this is called as "last call" and teh
    // stop-flag is set too no exception is thrown. In that case the function is not called by
    // an iterator but by the main function as the very last step,
    if (shouldStop()) {
        // Throwing this specific error stops the iterator without letting its promise
        // reject. This enables us to let only actual (unexpected) errors cause that promise
        // to reject.
        throw new ObjectGraphIterator.StopIterator();
    }

    // Must be before the timestamp check because we have to collect ALL ID object links
    if (keepRunning) {
        // ID link hashes are not sent to the remote instance, the iterator resolves them into its
        // components (the actual concrete objects). Unlike the immutable links to hashes of
        // concrete objects ID object links may get new members (versions) and since they are
        // accessible to the remote instance if keepRunning=true we have to inform the remote
        // instance when new versions are created.
        objectData.links.idReferences.forEach((idRef: IdReferenceObj): void => {
            addIdLinkHashToCache(idRef.id);
        });
    }

    // Don't send objects to the remote instance that were created before the timestamp of the
    // last synchronization. This usually is the creation timestamp of a parent linking the
    // object, i.e usually the timestamp is even later than the actual creation date of the
    // object, which is the right direction (we would not err towards the other side, making an
    // object older than it is so that we erroneously assume the other instance already got it).
    if (
        typeof objectData.createdAtOrBefore === 'number' &&
        objectData.createdAtOrBefore < cutoffTimestamp
    ) {
        return;
    }

    addAccessibleHashToCache(objectData.hash, objectData.idHash);

    collectedHashes.push({
        hash: objectData.hash,
        type: objectData.obj.type
    });

    // The iterator does not (cannot) descend into BLOB links
    objectData.links.hashes.forEach((blobHash: SHA256Hash): void => {
        addAccessibleHashToCache(blobHash);
        collectedHashes.push({
            hash: blobHash,
            type: BINARY
        });
    });

    if (collectedHashes.length > MAX_HASHES_PER_EVENT) {
        // Clone and then empty the array
        setTimeout(sendAccessibleObjectsEventDETACHED, 0, [...collectedHashes]);

        collectedHashes.length = 0;

        // This pauses the entire iterator to give the remote importer time to process hashes.
        // The wait function will ALWAYS wait for the next ACKs from the remote importer before
        // even considering resolving this promise. It does not check the wait-condition right
        // away but only after an ACKNOWLEDGE request is received and the acknowledged hashes
        // have been removed from our accessibleHashes Map maintained by chum-exporter.
        await waitForRemoteToCatchUp();
    }
};

/**
 * Gets one Access[Mutable] object and then calls the object-graph-iterator to collect the
 * hashes of the objects made accessible by being reachable from the Access object.
 * The creation timestamp of the Access object sets the upper bound creation timestamp for all
 * reachable objects, unless the iterator encounters ID object references. If a cutoff
 * "createdAfter" timestamp is given the creation dates of all objects iterated over (or the
 * Access object's creation timestamp for all objects not derived from an ID object link) is
 * compared with that cutoff timestamp, and only objects newer than that timestamp are send to
 * the collector callback function.
 * @private
 * @param {HashAndIdHashAndTimestamp} data
 * @param {HashesCollectorFn} collectAccessibleHashes
 * @param {number} createdAfter
 * @param {boolean} idObjectsLatestOnly
 * @returns {Promise.<boolean>}
 */
const iterateOverAccesssibleGraph = async (
    {hash, idHash, timestamp}: HashAndIdHashAndTimestamp,
    collectAccessibleHashes: HashesCollectorFn,
    createdAfter: number,
    idObjectsLatestOnly: boolean
): Promise<boolean> => {
    // Reason for not including the Access object: 1) It is not meant for the remote instance,
    // 2) if we filtered in the iterator's callback function we might catch Access[Mutable]
    // objects further down the graph. I cannot think of a reason why it may be a valid use case
    // for a ONE object to link to an Access[Mutable] object, but neither do I want to create a
    // restriction that would be unexpected. Taking the root Access[Mutable] object out even
    // before the iteration starts solves that problem.
    const accessObj: AccessObj = await StorageUnversionedObjects.getObjectWithType(
        hash, ['Access', 'AccessMutable']
    );

    return ObjectGraphIterator.iterate(
        {
            // $FlowExpectedError - hash can be undefined (ID object)
            hash: accessObj.object.hash,
            // $FlowExpectedError - id can be undefined (unversioned object)
            idHash: accessObj.object.id,
            createdAt: timestamp
        },
        collectAccessibleHashes,
        {
            createdAfter,
            topDown: false,
            idObjectsLatestOnly
        }
    );
};

const onVersionMapUpdates = function (
    newEntry: VersionMapEntry
): void {
    // FunctionHelpers.throttleWithFixedDelay();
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
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {function(function())} subscribeToExporterEnd When the parent's promise resolves or
 * rejects (either way, does not matter) this component needs to be informed to be stopped. This
 * is going to be relevant only if there is an error in the parent or one of the other
 * components reporting to the parent.
 * @param {function(SHA256Hash,SHA256Hash=)} addAccessibleHashToCache The cache is used for
 * access control for incoming requests
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {SHA256Hash} personIdUsedByRemote The remote instance used this Person ID hash for
 * authentication
 * @param {TrackingPromiseObj} iteratorTracker The promise is resolved when a) the iterator
 * is done and b) the queue of accessible hashes is empty (everything has been sent). The
 * promise is rejected when there is an exception in this function (caught by the parent function
 * that called us using an error wrapper function) or in the decoupled queue processor function
 * @returns {function(number,boolean):Promise<void>}
 */
module.exports.createFindAccessibleObjectsDETACHED = (
    WebsocketObj: WebsocketPromisifierAPI,
    subscribeToExporterEnd: (() => void) => any,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash?: SHA256Hash) => void,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void,
    personIdUsedByRemote: SHA256Hash,
    iteratorTracker: TrackingPromiseObj<void>
) => async (
    createdAfter: number,
    idObjectsLatestOnly: boolean,
    keepRunning: boolean,
    maxNotificationDelay: number  // TODO use it
): Promise<void> => {
    let stopIterator: boolean = false;

    // Errors from the parent or other components managed by the parent should stop all of this
    // module's activities
    subscribeToExporterEnd(() => {
        stopIterator = true;
        iteratorTracker.resolve();
    });

    // STEP #1
    // Access objects are root objects pointing to graphs of linked ONE objects accessible to
    // the given Person ID. Nodes may be shared between the graphs.
    const accessObjectData: Array<HashAndIdHashAndTimestamp> = await FindAccessObjects.find(
        personIdUsedByRemote
    );

    MessageBus.send('log', 'Found Access[Mutable] object hashes: ' + JSON.stringify(accessObjectData));

    // SETUP THE DETACHED SEND FUNCTION (requires error wrapper)
    const onSendFnError = (err: Error): void => {
        stopIterator = true;
        // This also rejects the exporterTracker promise (set up in the parent create() function)
        iteratorTracker.reject(err);
    };
    const sendAccessibleHashesErrorWrapper = FunctionHelpers.createAsyncErrorWrapper(onSendFnError);
    const activeSendFunctionsPromises: Set<Promise<mixed>> = new Set();
    const sendAccessibleObjectsEventDETACHED = sendAccessibleHashesErrorWrapper(
        createSendAccessibleObjectsEventFn(
            WebsocketObj,
            activeSendFunctionsPromises
        )
    );

    const waitForRemoteToCatchUp: WaitForRemoteToCatchUpFn = createWaitForRemoteToCatchUpFn(
        subscribeToOnAcknowledgeMsg
    );

    // Only used if keepRunning is true
    const idLinkHashes: Set<SHA256Hash> = new Set();
    const addIdLinkHashToCache = (idHash: SHA256Hash): void => void idLinkHashes.add(idHash);

    // While we are connected any new objects created by this instance that are accessible
    // to the remote instance trigger a notification sent to the other instance, which can
    // then decide to download the new object(s).
    if (keepRunning) {
        // Subscribe to
        // - Version map updates of ID hashes of ID object links in any accessible object, each
        //   new entry is a new "accessible object" which needs to be sent to the remote instance
        VersionMapUpdater.subscribeToUpdates(onVersionMapUpdates, idLinkHashes);

        // - Creation of new Group objects that include the Person ID used by the remote instance

        // - Creation of new Access[Mutable] objects that include the Person ID used by the
        //   remote instance, or a Group ID that includes that Person ID

        // - TODO Subscribe to CHANGES in existing rights: Version map updates of existing Group
        //   and Access objects right now linking to the person, in case access is revoked
    }

    // The collector will add new hashes to this collection until it reaches MAX_HASHES_PER_EVENT.
    // Then it will send the hashes after cloning and then emptying the contents. After iteration
    // ends there will be an amount less than MAX_HASHES_PER_EVENT left, which is sent at the
    // very end of this function.
    const collectedHashes: Array<HashAndType> = [];

    // STEP #3
    // Iterator callback to collect output from the find-accessible-hashes iterator(s).
    // ERRORS are reported through the calling iterator.
    const collectAccessibleHashes: HashesCollectorFn = createCollectAndSendAccessibleHashesFn(
        () => stopIterator,
        createdAfter,
        keepRunning,
        addAccessibleHashToCache,
        addIdLinkHashToCache,
        waitForRemoteToCatchUp,
        sendAccessibleObjectsEventDETACHED,
        collectedHashes
    );

    // STEP #2
    try {
        while (accessObjectData.length > 0) {
            // SERIAL EXECUTION in constant small steps - no use issuing too much I/O
            // eslint-disable-next-line no-await-in-loop
            await Promise.all(
                accessObjectData
                .splice(-SIMULTANEOUS_ITERATORS)
                .map((data: HashAndIdHashAndTimestamp) => iterateOverAccesssibleGraph(
                    data,
                    collectAccessibleHashes,
                    createdAfter,
                    idObjectsLatestOnly
                ))
            );
        }
    } catch (err) {
        // Note that normal stop via "stopIterator" won't cause an iterator promise rejection,
        // so here we always have an actual unexpected error
        iteratorTracker.reject(err);

        // The Promise.all rejects when any one of the iterators delivers a rejected promise,
        // but the other one(s) may still be running. This ensures that the next call of any
        // iterator to the collectAccessibleHashes callback stops the iterators. It also stops
        // the decoupled sending of "accessible hashes" events.
        stopIterator = true;
    }

    try {
        // Without this option the iteratorTracker's promise is resolved when a full
        // synchronization has completed
        if (keepRunning) {
            await WebsocketObj.promise.catch(ignore => undefined);

            VersionMapUpdater.unsubscribeFromUpdates(onVersionMapUpdates);

            // TODO Unsubscribe from version map updates and new Access/Group object events
        }

        MessageBus.send('debug', 'END of exporter-iterator, cleaning up');

        // The promise will also be placed in activeSendFunctionsPromises but that does not
        // matter. If we used setTimeout like the accessible-hashes collecting callback does the
        // following "await" would be reached before the promise is added to that collection.
        // NOTE: Since there is no more object graph iteration or object-update events to collect
        // more accessible hashes we can now use the collection directly (instead of cloning and
        // emptying it)
        await sendAccessibleObjectsEventDETACHED(collectedHashes, true);

        // Wait for any remaining and still unfulfilled websocket "send accessible hashes"
        // functions to finish
        await Promise.all([...activeSendFunctionsPromises]);

        iteratorTracker.resolve();
    } catch (err) {
        iteratorTracker.reject(err);
    }
};
