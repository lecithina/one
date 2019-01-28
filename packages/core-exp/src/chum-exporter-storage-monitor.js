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

import type {GraphIteratorFn, ProcessAccessObjsDataFn} from './chum-exporter-find-objects.js';
import type {
    AccessObj,
    GroupObj,
    IdAccessObj,
    OneVersionedObjectTypes,
    ReferenceToIdObj,
    Void
} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';
import type {IteratorCbParam} from './object-graph-iterator.js';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {VersionedObjectResult} from './storage.js';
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
 * not collect objects created before a cutoff timestamp sent by the remote instance.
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
 * @property {boolean} keepRunning
 * @property {function(Error)} onError
 * @property {SHA256Hash} personIdUsedByRemote
 * @property {function(SHA256Hash):boolean} hasIdLinkHash
 * @property {ProcessAccessObjsDataFn} processAccessObjData
 * @property {HashesCollectorFn} onIteratorObject
 * @property {boolean} idObjectsLatestOnly
 */
export type StorageMonitorOptions = {|
    keepRunning: boolean,
    onError: (Error) => void,
    personIdUsedByRemote: SHA256Hash,
    hasIdLinkHash: (SHA256Hash) => boolean,
    processAccessObjData: ProcessAccessObjsDataFn,
    onIteratorObject: HashesCollectorFn,
    idObjectsLatestOnly: boolean
|};

/**
 * @private
 * @typedef {Function} ProcessNewGroupObjFn
 * @param {VersionedObjectResult}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewObjFn = ($ReadOnly<VersionedObjectResult<OneVersionedObjectTypes>>) => Promise<void>;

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
import {iterateGraphFromObject} from './object-graph-iterator.js';
import {onVersionedObj} from './storage-versioned-objects.js';

const MessageBus: MessageBusObj = createMessageBus('chum-exporter-find-objects');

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
    newGroupObjectData: $ReadOnly<VersionedObjectResult<GroupObj>>
): Promise<void> => {
    MessageBus.send('log', 'onNewGroupObjectFn: ' + JSON.stringify(newGroupObjectData));

    if (!newGroupObjectData.obj.personId.some((idRef: ReferenceToIdObj) => idRef === personIdUsedByRemote)) {
        return;
    }

    try {
        const accessObjectData: Array<HashAndIdHashAndTimestamp> = await findAccessForGroup(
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
): ProcessNewAccessObjFn => async (
    newAccessObjectData: $ReadOnly<VersionedObjectResult<AccessObj | IdAccessObj>>
): Promise<void> => {
    try {
        const isForPerson: boolean = await isAccessObjectForPerson(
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

    /*::
        // This is already caught by the calling function.
        // Flow parses this code as if it's real.
        if (newAccessObjectData.timestamp === undefined) {
            throw new Error('timestamp is undefined');
        }
    */

    try {
        await processAccessObjData([
            {
                hash: newAccessObjectData.hash,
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
 * @param {boolean} idObjectsLatestOnly
 * @param {number} [createdAfter=Date.now()-1] - Only include objects created after the given
 * timestamp - by default that is the time when the storage monitor is initialized
 * @returns {GraphIteratorFn} Returns a function that takes a data object and returns
 * a promise that resolves when the iteration is over. It resolves with `true` when the
 * iteration completed, i.e. all objects in the graph were visited. It resolves with `false` if
 * the iterator was stopped by the callback using a `StopIterator` error.
 */
const createIterateOverNewObjectVersionFn = (
    collector: HashesCollectorFn,
    idObjectsLatestOnly: boolean,
    createdAfter?: number = Date.now() - 1
): GraphIteratorFn => async (
    {hash, timestamp}: HashAndIdHashAndTimestamp
): Promise<boolean> => {
    try {
        // The "await" enables the try/catch for the promise
        return await iterateGraphFromObject(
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
 * @param {ProcessNewGroupObjFn} onNewGroupObjFn
 * @param {ProcessNewAccessObjFn} onNewAccessObjFn
 * @param {GraphIteratorFn} iterateOverAccessibleGraph
 * @param {function(SHA256Hash):boolean} hasIdLinkHash
 * @param {number} [createdAfter=Date.now()-1] - Only include objects created after the given
 * timestamp - by default that is the time when the storage monitor is initialized
 * @returns {function(VersionMapUpdateInfo):Promise<boolean>} Returns a function used to
 * subscribe to version map updates
 */
const createOnNewVersionedObjectFn = (
    onNewGroupObjFn: ProcessNewGroupObjFn,
    onNewAccessObjFn: ProcessNewAccessObjFn,
    iterateOverAccessibleGraph: GraphIteratorFn,
    hasIdLinkHash: (SHA256Hash) => boolean,
    createdAfter?: number = Date.now() - 1
): ProcessNewObjFn => async (
    newObjectData: $ReadOnly<VersionedObjectResult<OneVersionedObjectTypes>>
): Promise<void> => {
    MessageBus.send('log', 'onNewObjectFn: ' + JSON.stringify(newObjectData));

    // For Flow, which assumes object mutability by any function call and ignores the following
    // type refinement check for undefined (just below)
    const timestamp: Void<number> = newObjectData.timestamp;

    // Regardless of whether this is a Group, Access or new version of an ID-hash linked
    // versioned object of an object graph to which the remote has access, if the object already
    // existed before the storage-monitor was started, *and* if the version map did not change
    // (e.g. making an existing object the current version again, if it was not), then there is
    // no need to do anything.
    // NOTE: An undefined timestamp implies an existing object. The version map will *always*
    // be updated, and a timestamp of that action returned, for new objects.
    if (timestamp === undefined || timestamp < createdAfter) {
        return;
    }

    switch (newObjectData.obj.type) {
        case 'Group':
            await onNewGroupObjFn(
                ((newObjectData: any): VersionedObjectResult<GroupObj>)
            );
            break;

        case 'Access':
        case 'AccessMutable':
        case 'IdAccess':
            await onNewAccessObjFn(
                ((newObjectData: any): VersionedObjectResult<AccessObj | IdAccessObj>)
            );
            break;

        default: {
            if (hasIdLinkHash(newObjectData.idHash)) {
                await iterateOverAccessibleGraph({
                    hash: newObjectData.hash,
                    idHash: newObjectData.idHash,
                    timestamp
                });
            }
            break;
        }
    }
};

/**
 * @static
 * @function
 * @param {StorageMonitorOptions} options
 * @param {boolean} options.keepRunning
 * @param {function(Error)} options.onError
 * @param {SHA256Hash} options.personIdUsedByRemote
 * @param {function(SHA256Hash):boolean} options.hasIdLinkHash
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
        hasIdLinkHash,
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

    const onNewGroupObject: ProcessNewGroupObjFn = createOnNewGroupObjectFn(
        personIdUsedByRemote,
        processAccessObjData
    );

    const onNewAccessObject: ProcessNewAccessObjFn = createOnNewAccessObjectFn(
        personIdUsedByRemote,
        processAccessObjData
    );

    const iterateOverAccessibleGraph: GraphIteratorFn = createIterateOverNewObjectVersionFn(
        onIteratorObject,
        idObjectsLatestOnly
    );

    // While we are connected any new objects created by this instance that are accessible to
    // the remote instance trigger a notification sent to the other instance, which can then
    // decide to download the new object(s).

    // NOTE that while the step #2 object graph iterators for the originally found Access[Mutable]
    // objects are still running we may already receive updates. They will just be added to the
    // hashes collection mixed with those coming from the iterator(s).
    // These functions must not throw an error or reject their promise since that would end up
    // in the wrong context and not in this one right here, hence the wrapper.
    const onNewObjectCb: NeverFailAsyncErrorWrappedFn<ProcessNewObjFn> = errorWrapper(
        createOnNewVersionedObjectFn(
            onNewGroupObject,
            onNewAccessObject,
            iterateOverAccessibleGraph,
            hasIdLinkHash
        )
    );

    // Version map updates of ID hashes of ID object links in any accessible object, each
    // new entry is a new "accessible object" which needs to be sent to the remote instance
    onVersionedObj.addListener(onNewObjectCb);

    return (): void => {
        onVersionedObj.removeListener(onNewObjectCb);
    };
}
