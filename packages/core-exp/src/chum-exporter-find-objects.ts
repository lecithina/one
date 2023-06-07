/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/**
 * Type for a function created by {@link createFindAccessibleObjects} that takes four parameters:
 *
 * 1. `lastChumTimestamp: number,`
 * 2. `keepRunning: boolean,`
 * 3. `maxNotificationDelay: number`
 *
 * The function returns a promise that resolves with `undefined`.
 * @typedef {Function} FindAccessibleObjectsFn
 * @param {number} lastChumTimestamp
 * @param {boolean} keepRunning
 * @param {number} maxNotificationDelay
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
export type FindAccessibleObjectsFn = (
    lastChumTimestamp: number,
    keepRunning: boolean,
    maxNotificationDelay: number
) => Promise<void>;

/**
 * @typedef {Function} WaitForRemoteToCatchUpFn
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
export type WaitForRemoteToCatchUpFn = () => Promise<void>;

/**
 * Chum exporter callback function for the
 * {@link access-cache-iterator.module:ts|access-cache iterator} iterating over all accessible
 * objects starting from reference object links in {@link Access} objects.
 * The function collects hashes of accessible objects as well as ID object link hashes. It does
 * not collect created before a cutoff timestamp sent by the remote instance.
 * @typedef {Function} HashesCollectorFn
 * @param {AccessCacheIteratorCbParam} iteratorCbParam
 * @returns {undefined} Returns a promise that resolves with `undefined`
 */
export type HashesCollectorFn = (it: IteratorCbParam) => Promise<void>;

/**
 * This structure is used to return values obtained from parsing the version map of a versioned
 * object.
 * @private
 * @typedef {object} HashAndTimestamp
 * @property {SHA256Hash} hash - The hash of a concrete version
 * @property {number} timestamp - The creation timestamp of that version
 */
export interface HashAndTimestamp<T extends OneVersionedObjectTypes = OneVersionedObjectTypes> {
    hash: SHA256Hash<T>;
    timestamp: number;
}

/**
 * Function that receives hash, ID hash and timestamp and starts an object graph iterator
 * starting from this given root object. The return value is that of the iterator functions
 * {@link access-cache-iterator.iterate} function.
 * @typedef {Function} AccessObjIteratorFn
 * @param {(HashAndIdHashAndTimestamp)} hashAndTimestamp
 * @returns {Promise<boolean>} Returns a promise that resolves with `true` or `false`
 */
export type AccessObjIteratorFn = (
    o: HashAndIdHashAndTimestamp<Access | IdAccess>
) => Promise<boolean>;

/**
 * @typedef {Function} ProcessAccessObjsDataFn
 * @param {...HashAndIdHashAndTimestamp[]} accessObjData - A variable number of parameters, each
 * is an arrays of accessible Access or IdAccess object hashes
 * @returns {Promise<boolean>} Returns a promise that resolves with `true` or `false`
 */
export type ProcessAccessObjsDataFn = (
    ...accessObjData: Array<Array<HashAndIdHashAndTimestamp<Access | IdAccess>>>
) => Promise<boolean>;

import type {AddHashToCollectionAndWait} from './chum-exporter-collector.js';
import {createChumExporterCollector} from './chum-exporter-collector.js';
import {initStorageMonitor} from './chum-exporter-storage-monitor.js';
import {createMessageBus} from './message-bus.js';
import type {
    HashAndIdHashAndTimestamp,
    IteratorCbParam
} from './object-graph-bottom-up-iterator.js';
import {
    createStopIteratorError,
    iterateGraphFromObjectBottomUp,
    STOP_ITERATOR_ERROR
} from './object-graph-bottom-up-iterator.js';
import type {Access, HashTypes, IdAccess, OneVersionedObjectTypes, Person} from './recipes.js';
import {getOnlyLatestReferencingObjsHashAndId} from './reverse-map-query.js';
import {getObjectWithType} from './storage-unversioned-objects.js';
import {getReverseIterator} from './util/array-reverse-iterator.js';
import {concatArrays, flat} from './util/function.js';
import {getAllHashesForIdHashes} from './util/hashes-from-id.js';
import type {TrackingPromiseObj} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-exporter-find-objects');

/**
 * Each Access object is the root of a graph of objects accessible to the remote
 * instance. Depending on many variables like the sizes of those graphs, the number of graphs
 * (i.e. the number of Access objects), how many objects the remote instance already
 * has in total and per graph, and how many it needs to download, how large the downloads are (small
 * text files, large BLOB files) it may be beneficial to run more than one iterator at once locally.
 *
 * Starting from an Access object the iterator walks along the ONE object graph created
 * by {@link Reference|Reference object} links inside ONE objects. A callback function
 * collects those hashes and when a certain number of them is reached sends a message to the
 * importer with those hashes. The importer than proceeds to process those hashes. This number
 * can be used to fine-tune the speed of iteration on the exporter side.
 * @private
 * @type {number}
 */
const SIMULTANEOUS_ITERATORS = 1;

/**
 * Find Access and IdAccess object hashes granting access to groups that the Person *currently* s a
 * member of.
 * Two steps:
 * - From [Id]Person => Group (only groups where the latest version includes Person)
 * - From *each* Group => [Id]Access
 * @private
 * @async
 * @param {SHA256IdHash<Person>} personIdHash
 * @returns {Promise<Array<HashAndIdHashAndTimestamp<Access|IdAccess>>>}
 */
async function findAccessObjsForGroupsWithPerson(
    personIdHash: SHA256IdHash<Person>
): Promise<Array<HashAndIdHashAndTimestamp<Access | IdAccess>>> {
    // Find all Group objects linking to the Person, but only return those that are the latest
    // version of their respective Group-ID. Reason: Group membership can be taken away by
    // writing a new version of a Group object that no longer links to the Person[ID].
    // TO AVOID CONFUSION: We need the Group ID, but this step also removed all Group IDs where
    // the most current Group object does not link the Person.
    // The returned values will be exactly one concrete hash for and together with each Group ID
    // hash.
    const groupHashes = await getOnlyLatestReferencingObjsHashAndId(personIdHash, 'Group');

    // Hashes from Access objects referencing Group objects that reference the Person ID.
    // There are as many reverse maps to check as there are (current) Group objects
    // referencing the Person ID.
    return flat(
        await Promise.all(
            groupHashes.map(async ({idHash}) =>
                concatArrays(
                    // Without "await" these return a Promise not an Array. There still is
                    // enough I/O parallelism through the outer map() over [Id]Group hashes
                    await getOnlyLatestReferencingObjsHashAndId(idHash, 'Access'),
                    await getOnlyLatestReferencingObjsHashAndId(idHash, 'IdAccess')
                )
            )
        )
    );
}

/**
 * Creates a function that is used as the callback function for the object-graph-iterator and
 * also for version map updated (keepRunning:true mode monitoring of ID object links).
 * @private
 * @param {function():boolean} shouldStop
 * @param {function(*):void} addHashAndWaitForRemote
 * @returns {HashesCollectorFn} Returns function to collect hash and type from the iterator and
 * place them in an array to collect some of them before sending the collected hashes to the
 * remote instance
 * @throws {Error} **The returned function** throws an Error with `name` set to `StopIteratorError`
 * to stop the iterator it is called from. The iterator will stop but then not itself throw an
 * error if it sees this specially named error.
 */
function createCollectHashesCb(
    shouldStop: () => boolean,
    addHashAndWaitForRemote: AddHashToCollectionAndWait
): HashesCollectorFn {
    return async function collectHashesCb(objectData) {
        if (shouldStop()) {
            // Throwing this specific error stops the iterator without letting its promise
            // reject. This enables us to let only actual (unexpected) errors cause that promise
            // to reject.
            throw createStopIteratorError();
        }

        // TWO FUNCTIONS IN ONE (data collection and synchronization)
        // This function includes a wait that pauses the collector and with it the iterator if
        // there is a backlog of hashes sent to the remote instance that has not yet been
        // acknowledged by the remote instance, i.e. it either determined it does not need a
        // hash or it just obtained it from us. We add the hash of the current object - but
        // all its hash links to BLOBs. The iterator only visits ONE object nodes linked
        // through Reference object links.
        await addHashAndWaitForRemote(objectData);
    };
}

/**
 * Same as {@link iterateGraphFromObject} but it takes an ID hash instead of a hash and calls the
 * iterator for each version of the ID object.
 * @private
 * @static
 * @async
 * @param {SHA256IdHash} idHash - A SHA-256 ID hash of a versioned object
 * @param {number} lastChumTimestamp - Exclude concrete versions of the ID hash from iteration that
 * were created at or before the given timestamp (timestamp of the last full-sync chum exchange)
 * @param {function(IteratorCbParam):undefined|Promise<undefined>} cb - Callback function called
 * for each ONE object node. It receives the ONE object and an object with lists of hash links
 * found in the object as arguments. If the callback function returns a promise the iteration
 * waits until the promise resolves before proceeding. Return values are ignored.
 * @returns {Promise<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using an Error
 * whose name property is `StopIteratorError`.
 */
async function iterateGraphFromAllVersionsOfIdObject(
    idHash: SHA256IdHash,
    lastChumTimestamp: number,
    cb: (param: IteratorCbParam) => void | Promise<void>
): Promise<boolean> {
    // The function is called "From All Versions Of ID Object" so the idLinkIteration parameter
    // does not apply for what root objects we start from.
    const hashesForIdReferences = await getAllHashesForIdHashes([idHash]);

    try {
        // IMPORTANT - Actually - not sure of it is, we just do it this way: Sequentially -
        // not in parallel, that's why we don't use Promise.all() combined with .map().
        // The sequence of calls to the callback function should be more or less predictable
        // (the more tree-like the graph the easier it is to predict bottom-up or top-down
        // movement). While it would be possible to parallelize walking through the
        // sub-graphs of which the respective versioned object is a root the callback would
        // be called for objects in each sub-graph in more or less random order. By forcing
        // serialization we get a predictable order following the sequence of versions, from
        // oldest to newest.
        for (const {hash: childHash, timestamp} of getReverseIterator(hashesForIdReferences)) {
            if (timestamp > lastChumTimestamp) {
                // eslint-disable-next-line no-await-in-loop
                await iterateGraphFromObjectBottomUp(childHash, cb, {includeFileSize: false});
            }
        }
    } catch (err) {
        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name === STOP_ITERATOR_ERROR) {
            return false;
        }

        throw err;
    }

    return true;
}

/**
 * Gets one Access object and then calls the object-graph-iterator to collect the
 * hashes of the objects made accessible by being reachable from the Access object.
 * The creation timestamp of the Access object sets the upper bound creation timestamp for all
 * reachable objects, unless the iterator encounters ID object references. If a cutoff
 * "lastChumTimestamp" timestamp is given the creation dates of all objects iterated over (or the
 * Access object's creation timestamp for all objects not derived from an ID object link) is
 * compared with that cutoff timestamp, and only objects newer than that timestamp are send to
 * the collector callback function.
 * @private
 * @param {HashesCollectorFn} collector
 * @param {function(SHA256Hash[]):void} addIdLinkHashes - The cache used to subscribe to version
 * map update events
 * @param {number} lastChumTimestamp
 * @returns {AccessObjIteratorFn} Returns a function that takes a data object and returns
 * a promise that resolves when the iteration is over. It resolves with `true` when the
 * iteration completed, i.e. all objects in the graph were visited. It resolves with `false` if
 * the iterator was stopped by the callback using an error with its `name` property set to
 * `StopIteratorError`.
 */
function createIterateOverAccessibleGraphFn(
    collector: HashesCollectorFn,
    addIdLinkHashes: (hashes: SHA256IdHash[]) => void,
    lastChumTimestamp: number
): AccessObjIteratorFn {
    return async function iterateOverAccessibleGraph({hash, timestamp}) {
        // Reason for not loading the Access object:
        // 1) The object graph iterator should not traverse it because it is not meant for the
        // remote instance, 2) if we filtered in the iterator callback function we might catch
        // Access objects further down the graph. I cannot think of a reason why it may be
        // a valid use case for a ONE object to link to an Access object, but neither do I
        // want to create a restriction that would be unexpected. Taking the root Access
        // object out even before the iteration starts solves that problem.
        const accessObj = await getObjectWithType(hash, ['Access', 'IdAccess']);

        // TODO This needs to look at the previous Chum object if this is actually true. Chums
        //  can be interrupted and data can be missing that SHOULD have been exchanged.
        // if (accessObj.$type$ === 'Access' && timestamp < lastChumTimestamp) {
        //     return true;
        // }

        // Access is given to an ID object (all versions - including future ones!). The ID hash will
        // be monitored for new objects during the lifetime of the Chum exchange.
        if (accessObj.$type$ === 'IdAccess') {
            addIdLinkHashes([accessObj.id]);
        }

        // IMPORTANT - leaf nodes first. This means that the remote importer that asks for
        // a ONE object can be sure that it already received at least all the hashes of all
        // dependencies, because the parent will come _after_all its direct and indirect
        // children in the flat array of hashes of accessible objects. This means the remote
        // importer can rely on either having the dependency, just retrieved or it already
        // had it previously, or that there is an active transfer and an unfulfilled
        // promise for the transfer to wait for. This is to ensure that the importer does
        // not write an object until all dependencies have been saved: While we create a
        // flat list and perform all transfers in parallel the partial sequentialization is
        // implemented per received object on the side of the importer.

        return accessObj.$type$ === 'IdAccess'
            ? await iterateGraphFromAllVersionsOfIdObject(
                  accessObj.id,
                  // If the creation time of the IdAccess object was prior to the start of the
                  // last full sync, then it's ID hash link and its versions were already
                  // included in that full sync, and only newer versions need to be considered.
                  // However, if it was created after the last full sync then it is possible
                  // that all the version sit points to, regardless of age, have never been
                  // exchanged before, and we must disable the timestamp check.
                  timestamp < lastChumTimestamp ? lastChumTimestamp : 0,
                  collector
              )
            : await iterateGraphFromObjectBottomUp(accessObj.object, collector, {
                  includeFileSize: false
              });
    };
}

/**
 * @private
 * @param {AccessObjIteratorFn} iterateOverAccessibleGraph
 * @param {number} connId
 * @returns {ProcessAccessObjsDataFn} Returns a function that processes Access objects using the
 * object graph iterator and returns a boolean indicating whether the iteration completed or
 * not, i.e. if all objects in the accessible graphs where visited
 */
function createProcessAccessObjDataFn(
    iterateOverAccessibleGraph: AccessObjIteratorFn,
    connId: number
): ProcessAccessObjsDataFn {
    return async function processAccessObjData(...accessObjectData) {
        // If an iterator does not complete we want to stop altogether, because it means a
        // StopIteratorError was deliberately thrown
        let iteratorsCompleted = true;

        const mutableCloneOfAccessObjectData = concatArrays(...accessObjectData);

        // SERIAL EXECUTION in constant small steps - no use issuing too much I/O
        while (mutableCloneOfAccessObjectData.length > 0 && iteratorsCompleted) {
            const chunk = mutableCloneOfAccessObjectData.splice(0, SIMULTANEOUS_ITERATORS);
            // eslint-disable-next-line no-await-in-loop
            const values = await Promise.all(chunk.map(data => iterateOverAccessibleGraph(data)));

            iteratorsCompleted = values.every(value => value);

            if (!iteratorsCompleted) {
                MessageBus.send(
                    'error',
                    `[${connId}] Chum exporter iterator FAILED to complete for root(s) ${values
                        .map((success, idx) => (success ? undefined : chunk[idx].hash))
                        .filter(<T>(t: T | undefined): t is T => t !== undefined)
                        .join(', ')}`
                );
            }
        }

        return iteratorsCompleted;
    };
}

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
 * @static
 * @function
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {SHA256IdHash} remotePersonIdHash
 * @param {function(SHA256Hash):boolean} addAccessibleHashToCache - The cache is used for access
 * control for incoming requests
 * @param {function(function(number,number):void):void} subscribeToOnAcknowledgeMsg
 * @param {TrackingPromiseObj} exporterTracker - The promise is resolved when the exporter is done
 * @param {TrackingPromiseObj} findObjectsTracker - The promise is resolved when the iterator is
 * done and the queue of accessible hashes is empty (everything has been sent). The promise is
 * rejected when there is an exception in this function (caught by the parent function that
 * called us using an error wrapper function) or in the decoupled queue processor function
 * @param {function (Error):void} logError
 * @param {number} connId
 * @returns {FindAccessibleObjectsFn} Returns a function that handles the decoupled part of the
 * remote request to send accessible object events
 */
export function createFindAccessibleObjects(
    WebsocketObj: WebsocketPromisifierAPI,
    remotePersonIdHash: SHA256IdHash<Person>,
    addAccessibleHashToCache: (hash: SHA256Hash<HashTypes> | SHA256IdHash) => boolean,
    subscribeToOnAcknowledgeMsg: (fn: (a: number, b: number) => void) => void,
    exporterTracker: TrackingPromiseObj<void>,
    findObjectsTracker: TrackingPromiseObj<void>,
    logError: (error: Error) => void,
    connId: number
): FindAccessibleObjectsFn {
    return async function findAccessibleObjects(
        lastChumTimestamp,
        keepRunning,
        maxNotificationDelay
    ) {
        // Mark the time when we start looking for all currently accessible objects. If we manage
        // to finish this task and manage to iterate over all accessible graphs pointed to by
        // Access objects as root nodes, and also send all collected hashes to the remote
        // importer, we can send them this hash to tell them that they now have all hashes created
        // before this time.
        const timestamp = Date.now();

        // This is independent of the iteratorTracker promise because even if that is resolved, e.g.
        // by the parent module when it declares its own tracking promise fulfilled, we still need
        // a synchronously(!) testable flag variable. This flag is checked by the hash collector,
        // which stops the object graph iterator by throwing a special error if this is true.
        let stopIterator = false;

        /**
         * @param {Error} err
         * @returns {undefined}
         */
        function onError(err: Error): void {
            stopIterator = true;
            // This also rejects the exporterTracker promise (in the parent module)
            findObjectsTracker.reject(err);
            logError(err);
        }

        // Note: This assigment needs to come before any "await" suspends this function, or the
        // exporterTracker promise callback that relies on it being set may find an undefined value.
        const hashesCollection = createChumExporterCollector(
            WebsocketObj.send,
            onError,
            addAccessibleHashToCache,
            subscribeToOnAcknowledgeMsg,
            maxNotificationDelay
        );

        // The end of the parent or other components managed by the parent should stop all of this
        // module's activities
        exporterTracker.promise
            .finally(() => {
                stopIterator = true;
                // IMPORTANT: In order for this to never be undefined we must ensure that the
                // object is indeed created synchronously when the other function is executed.
                // That means between setting of this promise failure callback and the assigment to
                // hashesCollection THERE MUST BE NO "await"
                hashesCollection.stop();
            })
            // exporterTracker promise failure is handled elsewhere, but we need to handle
            // rejections of the new Promise created by the finally() method, which rejects if
            // exporterTracker.promise rejects.
            .catch(ignore => undefined);

        // Used when keepRunning is true, then we need to monitor IdAccess links for updates
        const monitoredIdHashes: Set<SHA256IdHash> = new Set();

        /**
         * For IdAccess objects
         * @param {SHA256IdHash[]} idHashes
         * @returns {undefined}
         */
        function addMonitoredIdHashes(idHashes: SHA256IdHash[]): void {
            idHashes.forEach(idHash => monitoredIdHashes.add(idHash));
        }

        /**
         * @param {SHA256IdHash} idHash
         * @returns {boolean}
         */
        function isMonitoredIdHash(idHash: SHA256IdHash): boolean {
            return monitoredIdHashes.has(idHash);
        }

        // STEP #3
        // Iterator callback to collect output from the find-accessible-hashes iterator(s).
        // ERRORS are reported through the calling iterator.
        const onIteratorObject = createCollectHashesCb(
            () => stopIterator,
            hashesCollection.addHashAndWaitForRemote
        );

        const iterateOverAccessibleGraph = createIterateOverAccessibleGraphFn(
            onIteratorObject,
            addMonitoredIdHashes,
            lastChumTimestamp
        );
        const processAccessObjData = createProcessAccessObjDataFn(
            iterateOverAccessibleGraph,
            connId
        );

        const unsubscribeMonitorFunctions = initStorageMonitor({
            wsSend: WebsocketObj.send,
            keepRunning,
            onError,
            remotePersonIdHash,
            isMonitoredIdHash,
            processAccessObjData,
            onIteratorObject,
            connId
        });

        try {
            // Access objects are root objects pointing to graphs of linked ONE objects
            // accessible to the given Person ID. Nodes may be shared between the graphs. The
            // "lastChumTimestamp" timestamp is used to filter "Access" graph roots.
            const [personAcces, personIdAccess, personGroupAccess] = await Promise.all([
                getOnlyLatestReferencingObjsHashAndId(
                    remotePersonIdHash,
                    'Access',
                    lastChumTimestamp
                ),
                // lastChumTimestamp not used, because ID hashes can include newer concrete versions
                getOnlyLatestReferencingObjsHashAndId(remotePersonIdHash, 'IdAccess'),
                findAccessObjsForGroupsWithPerson(remotePersonIdHash)
            ]);

            // Find BOTH Access and IdAccess - It is the same until the actual iteration, which is
            // handled in iterateOverAccessibleGraph. By then we have the actual Access object
            // loaded to see its type. Before that we only have the hashes, but mixing the two
            // types in processAccessObjData is fine.
            const initialSyncFinished = await processAccessObjData(
                personAcces,
                personIdAccess,
                personGroupAccess
            );

            // Send everything that is left unsent, and if the iterator(s) managed to visit all
            // objects in the graph(s) so that we had a full synchronization send the timestamp of
            // when we started, to be used as cutoff timestamp for the next synchronization.
            await hashesCollection.sendNow(initialSyncFinished ? timestamp : undefined);

            if (keepRunning) {
                try {
                    // The end condition for this function now extends beyond the initial sync
                    await Promise.race([exporterTracker.promise, WebsocketObj.promise]);
                } catch (ignore) {
                    // We use those promises for synchronization and timing, the errors are
                    // already handled by the parent
                }
            }

            MessageBus.send('debug', `[${connId}] END of exporter-iterator, cleaning up`);

            // Wait for any remaining and still unfulfilled websocket "send accessible hashes"
            // functions to finish
            await Promise.all(Array.from(hashesCollection.activeSendPromises));

            findObjectsTracker.resolve();
        } catch (err) {
            stopIterator = true;
            findObjectsTracker.reject(err);
        } finally {
            unsubscribeMonitorFunctions();
        }
    };
}
