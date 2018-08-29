// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    AddHashToCollection,
    AddHashToCollectionAndWait,
    HashesCollectionApi
} from './chum-exporter-collector.js';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {TrackingPromiseObj} from './promise-helpers.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';
import type {
    AccessObj,
    GroupObj,
    IdAccessObj,
    ReferenceToIdObj,
    OneVersionedObjectTypes
} from './core-types.js';
import type {Void} from './type-checks.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {LinkedObjectsList} from './object-helpers.js';
import type {VersionedObjectCreation} from './storage.js';
import type {NewVersionedObjectCb} from './storage-versioned-objects.js';
import type {NewVersionMapEntryCb} from './version-map-updater.js';

/**
 * @typedef {function():Promise.<undefined>} WaitForRemoteToCatchUpFn
 */
export type WaitForRemoteToCatchUpFn = () => Promise<void>;

/**
 * Chum exporter callback function for the
 * {@link module:object-graph-iterator|object graph iterator} iterating over all accessible
 * objects starting from reference object links in {@link AccessObj|Access[Mutable]} objects.
 * The function collects hashes of accessible objects as well as ID object link hashes. It does
 * not collect created before a cutoff timestamp sent by the remote instance.
 * @typedef {function(IteratorCbParam=):Promise.<undefined>} HashesCollectorFn
 */
type HashesCollectorFn = (IteratorCbParam) => Promise<void>;

/**
 * Function that receives hash, ID hash and timestamp and starts an object graph iterator
 * starting from this given root object. The return value is that of the iterator functions
 * {@link object-graph-iterator.iterate} function.
 * @typedef {function(HashAndIdHashAndTimestamp):Promise<boolean>}
 */
type GraphIteratorFn = (HashAndIdHashAndTimestamp) => Promise<boolean>;

/**
 * @typedef {function(Array.<HashAndIdHashAndTimestamp>):Promise.<boolean>} ProcessAccessObjsDataFn
 */
type ProcessAccessObjsDataFn = ($ReadOnlyArray<HashAndIdHashAndTimestamp>) => Promise<boolean>;

const ChumExporterCollector = require('./chum-exporter-collector.js');
const FindAccessObjects = require('./find-access-objects.js');
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter-find-objects');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const ObjectHelpers = require('./object-helpers.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const VersionMapUpdater = require('./version-map-updater.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isNumber = TypeChecks.isNumber;

/**
 * Each Access[Mutable] object is the root of a graph of objects accessible to the remote
 * instance. Depending on many variables like the sizes of those graphs, the number of graphs
 * (i.e. the number of Access[Mutable] objects), how many objects total and per graph the remote
 * instance already has and how many it needs to download, how large the downloads are (small
 * text files, large BLOB files) it may be beneficial to run more than one iterator at once locally.
 *
 * Starting from an Access[Mutable] object the iterator walks along the ONE object graph created
 * by {@link ReferenceObj|Reference object} links inside ONE objects. A callback function
 * collects those hashes and when a certain number of them is reached sends a message to the
 * importer with those hashes. The importer than proceeds to process those hashes. This number
 * can be used to fine-tune the speed of iteration on the exporter side.
 * @type {number}
 */
const SIMULTANEOUS_ITERATORS = 2;

/**
 * Creates a function that is used as the callback function for the object-graph-iterator and
 * also for version map updated (keepRunning:true mode monitoring of ID object links).
 * @private
 * @param {function():boolean} shouldStop
 * @param {number} cutoffTimestamp Provided by the remote instance that called or exporter's
 * `ACCESSIBLE_OBJECTS_EVENTS_REQUEST` service. If missing it is there set to 0, so here we get
 * a number for sure. We only collect the object and send it to the remote instance if it's
 * `createdAtOrBefore` timestamp is later than this cutoff timestamp, because that means it was
 * created after the last synchronization took place.
 * @param {function(SHA256Hash)} addIdLinkHashes The cache used to subscribe to version map
 * update events
 * @param {function(*)} addHashAndWaitForRemote
 * @returns {HashesCollectorFn} Returns function to collect hash and type from the iterator and
 * place them in an array to collect some of them before sending the collected hashes to the
 * remote instance
 * @throws {StopIterator} **The returned function** throws a `StopIterator` error to stop the
 * iterator it is called from. The iterator will stop but then not itself throw an error if it
 * sees this special error.
 */
const createIteratorObjectFn = (
    shouldStop: () => boolean,
    cutoffTimestamp: number,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    addHashAndWaitForRemote: AddHashToCollectionAndWait
): HashesCollectorFn => async (
    objectData: IteratorCbParam
): Promise<void> => {
    if (shouldStop()) {
        // Throwing this specific error stops the iterator without letting its promise
        // reject. This enables us to let only actual (unexpected) errors cause that promise
        // to reject.
        throw new ObjectGraphIterator.StopIterator();
    }

    // SEQUENCE MATTERs - Collect ID hashes always, but hashes only after timestamp check

    // #1
    // ID link hashes are not sent to the remote instance, the iterator resolves them into its
    // components (the actual concrete objects). Unlike the immutable links to hashes of
    // concrete objects ID object links may get new members (versions) and since they are
    // accessible to the remote instance if keepRunning=true we have to inform the remote
    // instance when new versions are created.
    addIdLinkHashes(
        objectData.links.idReferences.map((idRef: ReferenceToIdObj): SHA256Hash => idRef.id)
    );

    // #2
    // Don't send objects to the remote instance that were created before the timestamp of the
    // last synchronization. This usually is the creation timestamp of a parent linking the
    // object, i.e usually the timestamp is even later than the actual creation date of the
    // object, which is the right direction (we would not err towards the other side, making an
    // object older than it is so that we erroneously assume the other instance already got it).
    if (isNumber(objectData.createdAtOrBefore) && objectData.createdAtOrBefore < cutoffTimestamp) {
        return;
    }

    // #3 - TWO FUNCTIONS IN ONE (data collection and synchronization)
    // This function includes a wait that pauses the collector and with it the iterator if there
    // is a backlog of hashes sent to the remote instance that has not yet been acknowledged by
    // the remote instance (i.e. it either determined it does not need a hash or it just obtained
    // it from us). We add the hash of the current object - but also all its hash links to
    // BLOBs. The iterator only visits ONE object nodes linked through Reference object links.
    await addHashAndWaitForRemote(objectData);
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
 * @param {HashesCollectorFn} collector
 * @param {number} createdAfter
 * @param {function(Array.<SHA256Hash>)} addIdLinkHashes The cache used to subscribe to version map
 * update events
 * @param {boolean} idObjectsLatestOnly
 * @returns {GraphIteratorFn} Returns a function that takes a data object and returns
 * a promise that resolves when the iteration is over. It resolves with `true` when the
 * iteration completed, i.e. all objects in the graph were visited. It resolves with `false` if
 * the iterator was stopped by the callback using a `StopIterator` error.
 */
const createIterateOverAccessibleGraphFn = (
    collector: HashesCollectorFn,
    createdAfter: number,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean
): GraphIteratorFn => async (
    {hash, idHash, timestamp}: HashAndIdHashAndTimestamp
): Promise<boolean> => {
    // Reason for not loading the Access object:
    // 1) The object graph iterator should not traverse it because it is not meant for the remote
    // instance,
    // 2) if we filtered in the iterator's callback function we might catch Access[Mutable]
    // objects further down the graph. I cannot think of a reason why it may be a valid use case
    // for a ONE object to link to an Access[Mutable] object, but neither do I want to create a
    // restriction that would be unexpected. Taking the root Access[Mutable] object out even
    // before the iteration starts solves that problem.
    const accessObj: AccessObj | IdAccessObj = await StorageUnversionedObjects.getObjectWithType(
        hash, ['Access', 'AccessMutable', 'IdAccess']
    );

    // Access is given to an ID object (all versions - including future ones!). The ID hash will
    // be monitored for new objects during the lifetime of the Chum exchange.
    if (accessObj.id !== undefined) {
        addIdLinkHashes([accessObj.id.id]);
    }

    return ObjectGraphIterator.iterate(
        {
            hash: accessObj.object === undefined ? undefined : accessObj.object.hash,
            // $FlowExpectedError
            idHash: accessObj.object === undefined ? accessObj.id.id : accessObj.object.id,
            createdAt: timestamp
        },
        collector,
        {
            createdAfter,
            // IMPORTANT - leave nodes first. This means that the remote importer that asks for
            // a ONE object can be sure that it already received at least all the hashes of all
            // dependencies, because the parent will come _after_all its direct and indirect
            // children in the flat array of hashes of accessible objects. This means the remote
            // importer can rely on either having the dependency (just retrieved or it already
            // had it previously), or that there is an active transfer and an unfulfilled
            // promise for the transfer to wait for. This is to ensure that the importer does
            // not write an object until all dependencies have been saved: While we create a
            // flat list and perform all transfers in parallel the partial sequentialization is
            // implemented per received object on the side of the importer.
            topDown: false,
            idObjectsLatestOnly
        }
    );
};

/**
 * @private
 * @param {function(SHA256Hash,SHA256Hash=):boolean} addAccessibleHashToCache The cache used by
 * the service functions to find out if a requested hash (file) is accessible to the remote
 * instance, and to get the ID hash for the hash if it is a versioned object (for logging)
 * @param {function(Array.<SHA256Hash>)} addIdLinkHashes The cache used to subscribe to version map
 * update events
 * @param {function(*)} addHashToCollection
 * @returns {function(VersionMapUpdateInfo)} Returns a function used to subscribe to version map
 * updates
 */
const createOnVersionMapUpdatesFn = (
    addAccessibleHashToCache: (SHA256Hash, Void<SHA256Hash>) => boolean,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    addHashToCollection: AddHashToCollection
) => (
    newObjectData: VersionedObjectCreation<OneVersionedObjectTypes>
): void => {
    MessageBus.send('log', 'onVersionMapUpdatesFn: ' + JSON.stringify(newObjectData));

    const links: LinkedObjectsList = ObjectHelpers.findLinks(newObjectData.obj);

    addIdLinkHashes(
        links.idReferences.map((idRef: ReferenceToIdObj): SHA256Hash => idRef.id)
    );

    // TODO call iterator instead of adding to collection (use module chum-exporter-storage-monitor)

    addHashToCollection({
        hash: newObjectData.objHash,
        idHash: newObjectData.idHash,
        obj: newObjectData.obj,
        links,
        hashesForIdReferences: []
    });
};

/**
 * @private
 * @param {HashesCollectorFn} onIteratorObject
 * @param {number} createdAfter
 * @param {function(Array.<SHA256Hash>)} addIdLinkHashes The cache used to subscribe to version map
 * update events
 * @param {boolean} idObjectsLatestOnly
 * @returns {ProcessAccessObjsDataFn} Returns a function that processes Access objects using the
 * object graph iterator and returns a boolean indicating whether the iteration completed or
 * not, i.e. if all objects in the accessible graphs where visited
 */
const createProcessAccessObjDataFn = (
    onIteratorObject: HashesCollectorFn,
    createdAfter: number,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean
): ProcessAccessObjsDataFn => async (
    accessObjectData: $ReadOnlyArray<HashAndIdHashAndTimestamp>
): Promise<boolean> => {
    const iterateOverAccessibleGraph: GraphIteratorFn = createIterateOverAccessibleGraphFn(
        onIteratorObject,
        createdAfter,
        addIdLinkHashes,
        idObjectsLatestOnly
    );

    // If an iterator does not complete we want to stop altogether, because it means a
    // StopIterator error was deliberately thrown
    let iteratorsCompleted: boolean = true;

    // Clone the array to avoid mutating the original
    const mutableCloneOfAccessObjectData: Array<HashAndIdHashAndTimestamp> = [...accessObjectData];

    while (mutableCloneOfAccessObjectData.length > 0 && iteratorsCompleted) {
        // SERIAL EXECUTION in constant small steps - no use issuing too much I/O
        // eslint-disable-next-line no-await-in-loop
        const values: Array<boolean> = await Promise.all(
            mutableCloneOfAccessObjectData
            .splice(-SIMULTANEOUS_ITERATORS)
            .map((data: HashAndIdHashAndTimestamp): Promise<boolean> =>
                iterateOverAccessibleGraph(data)
            )
        );

        iteratorsCompleted = values.every((value: boolean) => value);
    }

    return iteratorsCompleted;
};

/**
 * @private
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @returns {function(VersionMapUpdateInfo)} Returns a function used to subscribe to version map
 * updates
 */
const createOnNewGroupObjectFn = (
    personIdUsedByRemote: SHA256Hash,
    processAccessObjData: ProcessAccessObjsDataFn
) => async (
    newObjectData: VersionedObjectCreation<GroupObj>
): Promise<void> => {
    MessageBus.send('log', 'onNewGroupObjectFn: ' + JSON.stringify(newObjectData));

    if (newObjectData.obj.personId !== personIdUsedByRemote) {
        return;
    }

    try {
        const accessObjectData: Array<HashAndIdHashAndTimestamp> = await FindAccessObjects.findForGroup(
            newObjectData.idHash
        );

        await processAccessObjData(accessObjectData);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @returns {function(VersionMapUpdateInfo)} Returns a function used to subscribe to version map
 * updates
 */
const createOnNewAccessObjectFn = (
    personIdUsedByRemote: SHA256Hash,
    processAccessObjData: ProcessAccessObjsDataFn
) => async (
    newObjectData: VersionedObjectCreation<AccessObj | IdAccessObj>
): Promise<void> => {
    try {
        const isForPerson: boolean = await FindAccessObjects.isAccessObjectForPerson(
            personIdUsedByRemote,
            newObjectData.obj
        );

        if (!isForPerson) {
            return;
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    MessageBus.send(
        'log', 'onNewAccessObjectFn (for logged-in person ID): ' + JSON.stringify(newObjectData)
    );

    // For Flow, and just in case
    if (newObjectData.timestamp === undefined) {
        throw new Error('timestamp is undefined');
    }

    try {
        await processAccessObjData([
            {
                hash: newObjectData.objHash,
                idHash: newObjectData.idHash,
                timestamp: newObjectData.timestamp
            }
        ]);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {boolean} keepRunning
 * @param {function(Error)} onError
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {function(SHA256Hash,SHA256Hash=):boolean} addAccessibleHashToCache The cache is used
 * for access control for incoming requests
 * @param {AddHashToCollection} hashesCollectionAddHash
 * @param {Set<SHA256Hash>} idLinkHashes
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @returns {function()} Returns a function that stops the storage monitoring
 */
const setupStorageMonitoring = (
    keepRunning: boolean,
    onError: (Error) => void,
    personIdUsedByRemote: SHA256Hash,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash?: SHA256Hash) => boolean,
    hashesCollectionAddHash: AddHashToCollection,
    idLinkHashes: Set<SHA256Hash>,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    processAccessObjData: ProcessAccessObjsDataFn
): () => void => {
    if (!keepRunning) {
        // Nothing to do => nothing to undo
        return () => undefined;
    }

    const errorWrapper = FunctionHelpers.createAsyncErrorWrapper(onError);

    // While we are connected any new objects created by this instance that are accessible to
    // the remote instance trigger a notification sent to the other instance, which can then
    // decide to download the new object(s).
    // NOTE that while the step #2 object graph iterators for the originally found Access[Mutable]
    // objects are still running we may already receive updates. They will just be added to the
    // hashes collection mixed with those coming from the iterator(s).
    // These functions must not throw an error or reject their promise since that would end up
    // in the wrong context and not in this one right here, hence the wrapper.
    const onVersionMapUpdate: NewVersionMapEntryCb<OneVersionedObjectTypes> = errorWrapper(
        createOnVersionMapUpdatesFn(
            addAccessibleHashToCache,
            addIdLinkHashes,
            hashesCollectionAddHash
        )
    );
    const onNewGroupObject: NewVersionedObjectCb<GroupObj> = errorWrapper(
        createOnNewGroupObjectFn(
            personIdUsedByRemote,
            processAccessObjData
        )
    );
    const onNewAccessObject: NewVersionedObjectCb<AccessObj | IdAccessObj> = errorWrapper(
        createOnNewAccessObjectFn(
            personIdUsedByRemote,
            processAccessObjData
        )
    );

    // Version map updates of ID hashes of ID object links in any accessible object, each
    // new entry is a new "accessible object" which needs to be sent to the remote instance
    VersionMapUpdater.subscribeToNewEntryEvents(onVersionMapUpdate, idLinkHashes);

    // Creation of new Group objects that include the Person ID used by the remote instance
    StorageVersionedObjects.subscribeToNewObjectEvents(
        onNewGroupObject,
        new Set(['Group'])
    );

    // Creation of new Access[Mutable] objects that include the Person ID used by the
    // remote instance, or a Group ID that includes that Person ID
    StorageVersionedObjects.subscribeToNewObjectEvents(
        onNewAccessObject,
        new Set(['Access', 'AccessMutable', 'IdAccess'])
    );

    return (): void => {
        VersionMapUpdater.unsubscribeFromNewEntryEvents(onVersionMapUpdate);
        StorageVersionedObjects.unsubscribeFromNewObjectEvents(onNewGroupObject);
        StorageVersionedObjects.unsubscribeFromNewObjectEvents(onNewAccessObject);
    };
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
 * @param {function(SHA256Hash,SHA256Hash=):boolean} addAccessibleHashToCache The cache is used
 * for access control for incoming requests
 * @param {function(function(number,number))} subscribeToOnAcknowledgeMsg
 * @param {SHA256Hash} personIdUsedByRemote The remote instance used this Person ID hash for
 * authentication
 * @param {TrackingPromiseObj} exporterTracker The promise is resolved when a) the iterator
 * @param {TrackingPromiseObj} findObjectsTracker The promise is resolved when a) the iterator
 * is done and b) the queue of accessible hashes is empty (everything has been sent). The
 * promise is rejected when there is an exception in this function (caught by the parent function
 * that called us using an error wrapper function) or in the decoupled queue processor function
 * @param {function (Error)} logError
 * @returns {function(number,boolean,boolean,number):Promise<void>} Returns a function that
 * handles the decoupled part of the remote request to send accessible object events
 */
module.exports.createFindAccessibleObjects = (
    WebsocketObj: WebsocketPromisifierAPI,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash?: SHA256Hash) => boolean,
    subscribeToOnAcknowledgeMsg: ((number, number) => void) => void,
    personIdUsedByRemote: SHA256Hash,
    exporterTracker: TrackingPromiseObj<void>,
    findObjectsTracker: TrackingPromiseObj<void>,
    logError: (error: Error) => void,
) => async (
    createdAfter: number,
    idObjectsLatestOnly: boolean,
    keepRunning: boolean,
    maxNotificationDelay: number
): Promise<void> => {
    // Mark the time when we start looking for all currently accessible objects. If we manage
    // to finish this task and manage to iterate over all accessible graphs pointed to by
    // Access[Mutable] objects as root nodes, and also send all collected hashes to the remote
    // importer, we can send them this hash to tell them that they now have all hashes created
    // before this time.
    const timestamp = Date.now();

    // This is independent of the iteratorTracker promise because even if that is resolved, e.g.
    // by the parent module when it declares its own tracking promise fulfilled, we still need
    // a synchronously(!) testable flag variable. This flag is checked by the hash collector,
    // which stops the object graph iterator by throwing a special error if this is true.
    let stopIterator: boolean = false;

    // The end of the parent or other components managed by the parent should stop all of this
    // module's activities
    exporterTracker.promise
    .catch(ignore => undefined)
    .then(() => {
        stopIterator = true;
        unsubscribeMonitorFunctions();
    });

    // STEP #1
    // Access objects are root objects pointing to graphs of linked ONE objects accessible to
    // the given Person ID. Nodes may be shared between the graphs. The "createdAfter" timestamp
    // is used to filter "Access" graph roots, but not "AccessMutable" roots (they may contain
    // ID hash links which may link to objects newer than the root).
    const accessObjectData: Array<HashAndIdHashAndTimestamp> = await FindAccessObjects.findForPerson(
        personIdUsedByRemote, createdAfter
    );

    MessageBus.send(
        'log',
        'Found Access[Mutable] object hashes: ' + JSON.stringify(accessObjectData)
    );

    const onError = (err: Error): void => {
        stopIterator = true;
        unsubscribeMonitorFunctions();
        // This also rejects the exporterTracker promise (in the parent module)
        findObjectsTracker.reject(err);
        logError(err);
    };

    const hashesCollection: HashesCollectionApi = ChumExporterCollector.create(
        WebsocketObj.send,
        onError,
        addAccessibleHashToCache,
        subscribeToOnAcknowledgeMsg,
        maxNotificationDelay,
        exporterTracker
    );

    // Used when keepRunning is true, then we need to monitor ID object link hashes for updates
    const idLinkHashes: Set<SHA256Hash> = new Set();
    const addIdLinkHashes = (idHashes: Array<SHA256Hash>): void => idHashes.forEach(
        (idHash: SHA256Hash) => idLinkHashes.add(idHash)
    );

    // STEP #3
    // Iterator callback to collect output from the find-accessible-hashes iterator(s).
    // ERRORS are reported through the calling iterator.
    const onIteratorObject: HashesCollectorFn = createIteratorObjectFn(
        () => stopIterator,
        createdAfter,
        addIdLinkHashes,
        hashesCollection.addHashAndWaitForRemote
    );

    const processAccessObjData: ProcessAccessObjsDataFn = createProcessAccessObjDataFn(
        onIteratorObject,
        createdAfter,
        addIdLinkHashes,
        idObjectsLatestOnly
    );

    const unsubscribeMonitorFunctions: () => void = setupStorageMonitoring(
        keepRunning,
        onError,
        personIdUsedByRemote,
        addAccessibleHashToCache,
        hashesCollection.addHash,
        idLinkHashes,
        addIdLinkHashes,
        processAccessObjData
    );

    // STEP #2
    try {
        const initialSyncFinished: boolean = await processAccessObjData(accessObjectData);

        // Send everything that is left unsent, and if the iterator(s) managed to visit all objects
        // in the graph(s) so that we had a full synchronization send the timestamp of when we
        // started, to be used as cutoff timestamp for the next synchronization.
        await hashesCollection.sendNow(initialSyncFinished ? timestamp : undefined);

        if (keepRunning) {
            try {
                // The end condition for this function now extends beyond the initial sync
                await Promise.race([
                    exporterTracker.promise,
                    WebsocketObj.promise
                ]);
            } catch (ignore) {
                // We use those promises for synchronization and timing, the errors are
                // already handled by the parent
            }
        }

        MessageBus.send('debug', 'END of exporter-iterator, cleaning up');

        // Wait for any remaining and still unfulfilled websocket "send accessible hashes"
        // functions to finish
        await Promise.all([...hashesCollection.activeSendPromises]);

        findObjectsTracker.resolve();
    } catch (err) {
        stopIterator = true;
        findObjectsTracker.reject(err);
    } finally {
        unsubscribeMonitorFunctions();
    }
};
