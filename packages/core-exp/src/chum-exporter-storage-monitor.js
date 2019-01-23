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
import type {AccessObj, GroupObj, IdAccessObj, OneVersionedObjectTypes} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';
import type {IteratorCbParam, ObjectGraphIteratorOptions} from './object-graph-iterator.js';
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
 * not collect created before a cutoff timestamp sent by the remote instance.
 * @private
 * @typedef {Function} HashesCollectorFn
 * @param {IteratorCbParam} [iteratorCbParam]
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type HashesCollectorFn = (IteratorCbParam) => Promise<void>;

/**
 * This structure is used to return values obtained from parsing the version map of a versioned
 * object.
 * @typedef {Object} HashAndTimestamp
 * @property {SHA256Hash} hash - The hash of a concrete version
 * @property {number} timestamp - The creation timestamp of that version
 */
export type HashAndTimestamp = {|
    hash: SHA256Hash,
    timestamp: number
|};

/**
 * Function that receives hash, ID hash and timestamp and starts an object graph iterator
 * starting from this given root object. The return value is that of the iterator functions
 * {@link object-graph-iterator.iterate} function.
 * @private
 * @typedef {Function} GraphIteratorFn
 * @param {HashAndTimestamp} hashAndTimestamp
 * @returns {Promise<boolean>} Returns a promise that resolves with `true` or `false`
 */
type GraphIteratorFn = (HashAndTimestamp) => Promise<boolean>;

/**
 * @private
 * @typedef {Function} ProcessNewObjVersionsFn
 * @param {}
 * @returns {Promise<boolean>} Returns a promise that resolves with `true` or `false`
 */
type ProcessNewObjVersionsFn = ($ReadOnly<VersionedObjectResult<OneVersionedObjectTypes>>) => Promise<boolean>;

/**
 * @private
 * @typedef {Function} ProcessNewGroupObjFn
 * @param {}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewGroupObjFn = ($ReadOnly<VersionedObjectResult<GroupObj>>) => Promise<void>;

/**
 * @private
 * @typedef {Function} ProcessNewAccessObjFn
 * @param {}
 * @returns {Promise<undefined>} Returns a promise that resolves with `undefined`
 */
type ProcessNewAccessObjFn = ($ReadOnly<VersionedObjectResult<AccessObj | IdAccessObj>>) => Promise<void>;

/**
 * @private
 * @typedef {Function} ProcessAccessObjsDataFn
 * @param {Array<HashAndIdHashAndTimestamp>} hashAndIdHashAndTimestamp
 * @returns {Promise<boolean>} Returns a promise that resolves with `true` or `false`
 */
type ProcessAccessObjsDataFn = (Array<HashAndIdHashAndTimestamp>) => Promise<boolean>;

import {
    findForGroup as findAccessForGroup,
    isAccessObjectForPerson
} from './find-access-objects.js';
import {createNeverFailAsyncErrorWrapper} from './util/function.js';
import {createMessageBus} from './message-bus.js';
import {iterate} from './object-graph-iterator.js';
import {
    subscribeToNewObjectEvents,
    unsubscribeFromNewObjectEvents
} from './storage-versioned-objects.js';
import {subscribeToNewEntryEvents, unsubscribeFromNewEntryEvents} from './version-map-updater.js';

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
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes - The cache used to subscribe to version
 * map update events
 * @param {boolean} idObjectsLatestOnly
 * @returns {GraphIteratorFn} Returns a function that takes a data object and returns
 * a promise that resolves when the iteration is over. It resolves with `true` when the
 * iteration completed, i.e. all objects in the graph were visited. It resolves with `false` if
 * the iterator was stopped by the callback using a `StopIterator` error.
 */
const createIterateOverNewObjectVersionFn = (
    collector: HashesCollectorFn,
    createdAfter: number,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean
): GraphIteratorFn => async (
    {hash, timestamp}: HashAndTimestamp
): Promise<boolean> => {
    const options: ObjectGraphIteratorOptions = {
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
    };

    try {
        // The "await" enables the try/catch for the promise
        return await iterate(hash, collector, options);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {HashesCollectorFn} onIteratorObject
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes - The cache used to subscribe to version
 * map update events
 * @param {boolean} idObjectsLatestOnly
 * @returns {function(VersionMapUpdateInfo):Promise<boolean>} Returns a function used to
 * subscribe to version map updates
 */
const createOnVersionMapUpdatesFn = (
    onIteratorObject: HashesCollectorFn,
    addIdLinkHashes: (Array<SHA256Hash>) => void,
    idObjectsLatestOnly: boolean
): ProcessNewObjVersionsFn => (
    newObjectData: $ReadOnly<VersionedObjectResult<OneVersionedObjectTypes>>
): Promise<boolean> => {
    MessageBus.send('log', 'onVersionMapUpdatesFn: ' + JSON.stringify(newObjectData));

    const iterateOverAccessibleGraph: GraphIteratorFn = createIterateOverNewObjectVersionFn(
        onIteratorObject,
        Date.now() - 1,
        addIdLinkHashes,
        idObjectsLatestOnly
    );

    return iterateOverAccessibleGraph({
        hash: newObjectData.hash,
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
 * @param {boolean} keepRunning
 * @param {function(Error)} onError
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {function(SHA256Hash):boolean} addAccessibleHashToCache - The cache is used for access
 * control for incoming requests
 * @param {AddHashToCollectionFn} hashesCollectionAddHash
 * @param {Set<SHA256Hash>} idLinkHashes
 * @param {function(Array<SHA256Hash>)} addIdLinkHashes
 * @param {ProcessAccessObjsDataFn} processAccessObjData
 * @param {HashesCollectorFn} onIteratorObject
 * @param {boolean} idObjectsLatestOnly
 * @returns {function()} Returns a function that stops the storage monitoring
 */
export function init (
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
    const onVersionMapUpdate: NeverFailAsyncErrorWrappedFn<ProcessNewObjVersionsFn> = errorWrapper(
        createOnVersionMapUpdatesFn(
            onIteratorObject,
            addIdLinkHashes,
            idObjectsLatestOnly
        )
    );

    const onNewGroupObject: NeverFailAsyncErrorWrappedFn<ProcessNewGroupObjFn> = errorWrapper(
        createOnNewGroupObjectFn(
            personIdUsedByRemote,
            processAccessObjData
        )
    );

    const onNewAccessObject: NeverFailAsyncErrorWrappedFn<ProcessNewAccessObjFn> = errorWrapper(
        createOnNewAccessObjectFn(
            personIdUsedByRemote,
            processAccessObjData
        )
    );

    // Version map updates of ID hashes of ID object links in any accessible object, each
    // new entry is a new "accessible object" which needs to be sent to the remote instance
    subscribeToNewEntryEvents(onVersionMapUpdate, idLinkHashes);

    // Creation of new Group objects that include the Person ID used by the remote instance
    subscribeToNewObjectEvents(
        onNewGroupObject,
        new Set(['Group'])
    );

    // Creation of new Access[Mutable] objects that include the Person ID used by the
    // remote instance, or a Group ID that includes that Person ID
    subscribeToNewObjectEvents(
        onNewAccessObject,
        new Set(['Access', 'AccessMutable', 'IdAccess'])
    );

    return (): void => {
        unsubscribeFromNewEntryEvents(onVersionMapUpdate);
        unsubscribeFromNewObjectEvents(onNewGroupObject);
        unsubscribeFromNewObjectEvents(onNewAccessObject);
    };
}
