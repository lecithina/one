// @flow
'use strict';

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

import type {AddHashToCollection} from './chum-exporter-collector.js';
import type {
    GraphIteratorFn,
    HashAndTimestamp,
    ProcessAccessObjsDataFn
} from './chum-exporter-find-objects.js';
import type {AccessObj, GroupObj, IdAccessObj} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {AnyObjectCreation, VersionedObjectResult} from './storage.js';
import type {NeverFailAsyncErrorWrappedFn, NeverFailAsyncErrorWrapper} from './util/function.js';

/**
 * @typedef {Function} WaitForRemoteToCatchUpFn
 * @returns {Promise<undefined>}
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
 * @typedef {Function} FindAccessibleObjectsFn
 * @param {number} createdAfter
 * @param {boolean} idObjectsLatestOnly
 * @param {boolean} keepRunning
 * @param {number} maxNotificationDelay
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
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
 * @private
 * @typedef {Function} HashesCollectorFn
 * @param {IteratorCbParam} [iteratorCbParam]
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type HashesCollectorFn = (IteratorCbParam) => Promise<void>;

/**
 * See module {@link module:chum-exporter-storage-monitor|chum-exporter-storage-monitor}.
 * @global
 * @typedef {Object} StorageMonitorOptions
 * @property {}
 */
export type StorageMonitorOptions = {|
    keepRunning: boolean,
    onError: (Error) => void,
    personIdUsedByRemote: SHA256Hash,
    addAccessibleHashToCache: (hash: SHA256Hash) => boolean,
    hashesCollectionAddHash: AddHashToCollection,
    idLinkHashes: Set<SHA256Hash>,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    processAccessObjData: ProcessAccessObjsDataFn,
    onIteratorObject: HashesCollectorFn,
    idObjectsLatestOnly: boolean
|};

/**
 * @private
 * @typedef {Function} ProcessNewGroupObjFn
 * @param {AnyObjectCreation}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewObjFn = ($ReadOnly<AnyObjectCreation>) => Promise<void>;

/**
 * @private
 * @typedef {Function} ProcessNewGroupObjFn
 * @param {VersionedObjectResult<GroupObj>}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewGroupObjFn = ($ReadOnly<VersionedObjectResult<GroupObj>>) => Promise<void>;

/**
 * @private
 * @typedef {Function} ProcessNewAccessObjFn
 * @param {VersionedObjectResult<AccessObj | IdAccessObj>}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewAccessObjFn = ($ReadOnly<VersionedObjectResult<AccessObj | IdAccessObj>>) => Promise<void>;

import {
    findForGroup as findAccessForGroup,
    isAccessObjectForPerson
} from './find-access-objects.js';
import {createNeverFailAsyncErrorWrapper} from './util/function.js';
import {createMessageBus} from './message-bus.js';
import {iterate} from './object-graph-iterator.js';
import {newObjEventSource} from './storage-base-common.js';

const MessageBus: MessageBusObj = createMessageBus('chum-exporter-find-objects');

/**
 * This function is similar to `createIterateOverAccessibleGraphFn()` in the parent module of the
 * current module `chum.exporter-find-objects()`.
 *
 * When the remote importer has access to an ID object it has access to all future versions. The
 * initial synchronization sends all versions available at the time. This function created here
 * is called whenever a new version of the accessible ID object is created while the ONE
 * instances remain connected. The new object may have links to other objects that by definition
 * also are accessible to the remote instance, so we have to call the object-graph-iterator.
 * Unlike the initial synchronization, where the root object always is an Access (or IdAccess
 * or AccessMutable) object here we may get any kind of object. Also different is that we always
 * start with a concrete object, never with an ID object (IdAccess object).
 * @private
 * @param {HashesCollectorFn} collector
 * @param {number} createdAfter
 * @param {boolean} idObjectsLatestOnly
 * @returns {GraphIteratorFn} Returns a function that takes a data object and returns
 * a promise that resolves when the iteration is over. It resolves with `true` when the
 * iteration completed, i.e. all objects in the graph were visited. It resolves with `false` if
 * the iterator was stopped by the callback using a `StopIterator` error.
 */
const createIterateOverNewObjectVersionFn = (
    collector: HashesCollectorFn,
    createdAfter: number,
    idObjectsLatestOnly: boolean
): GraphIteratorFn => async (
    {hash, timestamp}: HashAndTimestamp | HashAndIdHashAndTimestamp
): Promise<boolean> => {
    try {
        // The "await" enables the try/catch for the promise
        return await iterate(
            hash,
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
                idObjectsLatestOnly,
                rootCreationTimestamp: timestamp
            }
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {HashesCollectorFn} onIteratorObject
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes
 * @param {boolean} idObjectsLatestOnly
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @returns {function(VersionMapUpdateInfo):Promise<boolean>} Returns a function used to
 * subscribe to version map updates
 */
const createOnNewObjectFn = (
    onIteratorObject: HashesCollectorFn,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean,
    personIdUsedByRemote: SHA256Hash,
    processAccessObjData: ProcessAccessObjsDataFn
): ProcessNewObjFn => async (
    newObjectData: $ReadOnly<AnyObjectCreation>
): Promise<void> => {
    MessageBus.send('log', 'onVersionMapUpdatesFn: ' + JSON.stringify(newObjectData));

    // TODO filter idHashes
    // if (hashes === undefined || hashes.has(o.idHash)) {
    // }

    // const onNewGroupObject: NeverFailAsyncErrorWrappedFn<ProcessNewGroupObjFn> = errorWrapper(
    //     createOnNewGroupObjectFn(
    //         personIdUsedByRemote,
    //         processAccessObjData
    //     )
    // );
    //
    // const onNewAccessObject: NeverFailAsyncErrorWrappedFn<ProcessNewAccessObjFn> = errorWrapper(
    //     createOnNewAccessObjectFn(
    //         personIdUsedByRemote,
    //         processAccessObjData
    //     )
    // );
    // function onNewVersionedObjFn () {
    //     // Creation of new Group objects that include the Person ID used by the remote instance
    //     onNewGroupObject,
    //         new Set(['Group'])
    //
    //     // Creation of new Access[Mutable] objects that include the Person ID used by the
    //     // remote instance, or a Group ID that includes that Person ID
    //     onNewAccessObject,
    //         new Set(['Access', 'AccessMutable', 'IdAccess'])
    // }
    //

    const iterateOverAccessibleGraph: GraphIteratorFn = createIterateOverNewObjectVersionFn(
        onIteratorObject,
        Date.now() - 1,
        idObjectsLatestOnly
    );

    try {
        await iterateOverAccessibleGraph({
            hash: newObjectData.hash,
            timestamp: newObjectData.timestamp === undefined ? Date.now() : newObjectData.timestamp
        });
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
const createOnNewGroupObjectFn = (
    personIdUsedByRemote: SHA256Hash,
    processAccessObjData: ProcessAccessObjsDataFn
): ProcessNewGroupObjFn => async (
    newObjectData: $ReadOnly<VersionedObjectResult<GroupObj>>
): Promise<void> => {
    MessageBus.send('log', 'onNewGroupObjectFn: ' + JSON.stringify(newObjectData));

    if (newObjectData.obj.personId !== personIdUsedByRemote) {
        return;
    }

    try {
        const accessObjectData: Array<HashAndIdHashAndTimestamp> = await findAccessForGroup(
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
): ProcessNewAccessObjFn => async (
    newObjectData: $ReadOnly<VersionedObjectResult<AccessObj | IdAccessObj>>
): Promise<void> => {
    try {
        const isForPerson: boolean = await isAccessObjectForPerson(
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
                hash: newObjectData.hash,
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
 * @static
 * @function
 * @param {StorageMonitorOptions} options
 * @param {boolean} options.keepRunning
 * @param {function(Error)} options.onError
 * @param {SHA256Hash} options.personIdUsedByRemote
 * @param {function(SHA256Hash):boolean} options.addAccessibleHashToCache - The cache is used
 * for access control for incoming requests
 * @param {AddHashToCollectionFn} options.hashesCollectionAddHash
 * @param {Set<SHA256Hash>} options.idLinkHashes
 * @param {function(Array<SHA256Hash>)} options.addIdLinkHashes
 * @param {ProcessAccessObjsDataFn} options.processAccessObjData
 * @param {HashesCollectorFn} options.onIteratorObject
 * @param {boolean} options.idObjectsLatestOnly
 * @returns {function()} Returns a function that stops the storage monitoring
 */
export function initStorageMonitor (
    {
        keepRunning,
        onError,
        personIdUsedByRemote,
        addAccessibleHashToCache,  //
        hashesCollectionAddHash,  //
        idLinkHashes,  //
        addIdLinkHashes,
        processAccessObjData,
        onIteratorObject,
        idObjectsLatestOnly
    }: StorageMonitorOptions
): () => void {
    if (!keepRunning) {
        // Nothing to do => nothing to undo
        return () => undefined;
    }

    const errorWrapper: NeverFailAsyncErrorWrapper = createNeverFailAsyncErrorWrapper(onError);

    // While we are connected any new objects created by this instance that are accessible to
    // the remote instance trigger a notification sent to the other instance, which can then
    // decide to download the new object(s).

    // NOTE that while the step #2 object graph iterators for the originally found Access[Mutable]
    // objects are still running we may already receive updates. They will just be added to the
    // hashes collection mixed with those coming from the iterator(s).
    // These functions must not throw an error or reject their promise since that would end up
    // in the wrong context and not in this one right here, hence the wrapper.
    const onNewObjectCb: NeverFailAsyncErrorWrappedFn<ProcessNewObjFn> = errorWrapper(
        createOnNewObjectFn(
            onIteratorObject,
            addIdLinkHashes,
            idObjectsLatestOnly,
            personIdUsedByRemote,
            processAccessObjData
        )
    );

    // Version map updates of ID hashes of ID object links in any accessible object, each
    // new entry is a new "accessible object" which needs to be sent to the remote instance
    newObjEventSource.consumer.addListener(onNewObjectCb);

    return (): void => {
        newObjEventSource.consumer.removeListener(onNewObjectCb);
    };
}
