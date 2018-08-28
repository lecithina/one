// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {AddHashToCollection} from './chum-exporter-collector.js';
import type {AccessObj, GroupObj, OneVersionedObjectTypes} from './core-types.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {NewVersionedObjectCb} from './storage-versioned-objects.js';
import type {VersionedObjectCreation} from './storage.js';
import type {NewVersionMapEntryCb} from './version-map-updater.js';

/**
 * @typedef {function():Promise.<undefined>} WaitForRemoteToCatchUpFn
 */
export type WaitForRemoteToCatchUpFn = () => Promise<void>;

/**
 * Type for a function created by {@link createFindAccessibleObjects} that takes four parameters:
 *
 * 1. `createdAfter: number,`
 * 2. `idObjectsLatestOnly: boolean,`
 * 3. `keepRunning: boolean,`
 * 4. `maxNotificationDelay: number`
 *
 * The function returns a promise that resolves with `undefined`.
 * @typedef {function(number,boolean,boolean,number):Promise<undefined>>} FindAccessibleObjectsFn
 */
export type FindAccessibleObjectsFn = (
    createdAfter: number,
    idObjectsLatestOnly: boolean,
    keepRunning: boolean,
    maxNotificationDelay: number
) => Promise<void>;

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
 * @typedef {function(Array.<HashAndIdHashAndTimestamp>):Promise.<boolean>} ProcessNewObjVersionsFn
 */
type ProcessNewObjVersionsFn = (VersionedObjectCreation<OneVersionedObjectTypes>) => Promise<boolean>;

/**
 * @typedef {function(Array.<HashAndIdHashAndTimestamp>):Promise.<boolean>} ProcessAccessObjsDataFn
 */
type ProcessAccessObjsDataFn = (Array<HashAndIdHashAndTimestamp>) => Promise<boolean>;

const FindAccessObjects = require('./find-access-objects.js');
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter-find-objects');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const VersionMapUpdater = require('./version-map-updater.js');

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
    const accessObj: AccessObj = await StorageUnversionedObjects.getObjectWithType(
        hash, ['Access', 'AccessMutable']
    );

    // Access is given to an ID object (all versions - including future ones!). The ID hash will
    // be monitored for new objects during the lifetime of the Chum exchange.
    if (accessObj.object.hash === undefined && accessObj.object.id !== undefined) {
        addIdLinkHashes([accessObj.object.id]);
    }

    return ObjectGraphIterator.iterate(
        {
            // $FlowExpectedError - hash can be undefined (ID object)
            hash: accessObj.object.hash,
            // $FlowExpectedError - id can be undefined (unversioned object)
            idHash: accessObj.object.id,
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
 * @param {HashesCollectorFn} onIteratorObject
 * @param {function(Array.<SHA256Hash>)} addIdLinkHashes The cache used to subscribe to version map
 * update events
 * @param {boolean} idObjectsLatestOnly
 * @returns {function(VersionMapUpdateInfo):Promise<boolean>>} Returns a function used to
 * subscribe to version map updates
 */
const createOnVersionMapUpdatesFn = (
    onIteratorObject: HashesCollectorFn,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean
): ProcessNewObjVersionsFn => (
    newObjectData: VersionedObjectCreation<OneVersionedObjectTypes>
): Promise<boolean> => {
    MessageBus.send('log', 'onVersionMapUpdatesFn: ' + JSON.stringify(newObjectData));

    const iterateOverAccessibleGraph: GraphIteratorFn = createIterateOverAccessibleGraphFn(
        onIteratorObject,
        Date.now() - 1,
        addIdLinkHashes,
        idObjectsLatestOnly
    );

    return iterateOverAccessibleGraph({
        hash: newObjectData.objHash,
        idHash: newObjectData.idHash,
        timestamp: newObjectData.timestamp === undefined ? Date.now() : newObjectData.timestamp
    });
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
    newGroupObjectData: VersionedObjectCreation<GroupObj>
): Promise<void> => {
    MessageBus.send('log', 'onNewGroupObjectFn: ' + JSON.stringify(newGroupObjectData));

    if (newGroupObjectData.obj.personId !== personIdUsedByRemote) {
        return;
    }

    try {
        const accessObjectData: Array<HashAndIdHashAndTimestamp> = await FindAccessObjects.findForGroup(
            newGroupObjectData.idHash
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
    newAccessObjectData: VersionedObjectCreation<AccessObj>
): Promise<void> => {
    try {
        const isForPerson: boolean = await FindAccessObjects.isAccessObjectForPerson(
            personIdUsedByRemote,
            newAccessObjectData.obj
        );

        if (!isForPerson) {
            return;
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    MessageBus.send(
        'log',
        'onNewAccessObjectFn (for logged-in person ID): ' + JSON.stringify(newAccessObjectData)
    );

    // For Flow, and just in case
    if (newAccessObjectData.timestamp === undefined) {
        throw new Error('timestamp is undefined');
    }

    try {
        await processAccessObjData([
            {
                hash: newAccessObjectData.objHash,
                idHash: newAccessObjectData.idHash,
                timestamp: newAccessObjectData.timestamp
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
 * @param {AddHashToCollectionFn} hashesCollectionAddHash
 * @param {Set<SHA256Hash>} idLinkHashes
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @param {HashesCollectorFn} onIteratorObject
 * @param {boolean} idObjectsLatestOnly
 * @returns {function()} Returns a function that stops the storage monitoring
 */
module.exports.init = (
    keepRunning: boolean,
    onError: (Error) => void,
    personIdUsedByRemote: SHA256Hash,
    addAccessibleHashToCache: (hash: SHA256Hash, idHash?: SHA256Hash) => boolean,
    hashesCollectionAddHash: AddHashToCollection,
    idLinkHashes: Set<SHA256Hash>,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    processAccessObjData: ProcessAccessObjsDataFn,
    onIteratorObject: HashesCollectorFn,
    idObjectsLatestOnly: boolean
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
            onIteratorObject,
            addIdLinkHashes,
            idObjectsLatestOnly
        )
    );

    const onNewGroupObject: NewVersionedObjectCb<GroupObj> = errorWrapper(
        createOnNewGroupObjectFn(
            personIdUsedByRemote,
            processAccessObjData
        )
    );

    const onNewAccessObject: NewVersionedObjectCb<AccessObj> = errorWrapper(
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
        new Set(['Access', 'AccessMutable'])
    );

    return (): void => {
        VersionMapUpdater.unsubscribeFromNewEntryEvents(onVersionMapUpdate);
        StorageVersionedObjects.unsubscribeFromNewObjectEvents(onNewGroupObject);
        StorageVersionedObjects.unsubscribeFromNewObjectEvents(onNewAccessObject);
    };
};
