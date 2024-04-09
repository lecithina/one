/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/**
 * The type returned by *write* operation(s) for *versioned* ONE objects as well as by
 * {@link getObjectByIdHash} and {@link getObjectByIdObject}. This is similar to
 * {@link UnversionedObjectResult} except that it also includes the `idHash` property which
 * identifies all versions of a versioned object as well as the timestamp written into the
 * version map.
 *
 * @global
 * @typedef {object} VersionedObjectResult
 * @property {OneVersionedObjectTypes} obj - The versioned ONE object that was stored. This is only
 * set for ONE objects representable as Javascript objects.
 * @property {SHA256Hash} hash - The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {SHA256IdHash} idHash - The crypto hash of the ID-object of the ONE object.
 * @property {number} [timestamp] - Creation date-time of the version-map entry for the object.
 * This is not the creation date-time of the object! The timestamp is only provided if a version
 * map entry was made. Version map entries can be made repeatedly for already existing objects
 * to make an already existing object the most current version without creating it (since it
 * already exists...)
 * @property {FileCreationStatus} status - A string constant showing whether the file
 * already existed or if it had to be created or if a new version was added.
 */
export interface VersionedObjectResult<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
> {
    readonly obj: T;
    hash: SHA256Hash<T>;
    idHash: SHA256IdHash<T>;
    status: FileCreationStatus;
    timestamp: undefined | number;
}

/**
 * Return result object of creating ID objects with function
 * `storeIdObject(obj: OneVersionedObjectTypes | OneIdObjectTypes)`.
 * @global
 * @typedef {object} IdFileCreation
 * @property {SHA256IdHash} idHash - The SHA-256 hash of the ID ONE object
 * @property {FileCreationStatus} status - A string constant showing whether the file
 * already existed or if it had to be created.
 */
export interface IdFileCreation<
    T extends OneVersionedObjectTypes | OneIdObjectTypes =
        | OneVersionedObjectTypes
        | OneIdObjectTypes
> {
    idHash: SHA256IdHash<T>;
    status: FileCreationStatus;
}

import type {OneIdObjectInterfaces, OneVersionedObjectInterfaces} from '@OneObjectInterfaces';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import {extractIdObject} from './microdata-to-id-hash.js';
import {convertIdMicrodataToObject} from './microdata-to-object.js';
import {isVersionedObject} from './object-recipes.js';
import {convertObjToIdMicrodata, convertObjToMicrodata} from './object-to-microdata.js';
import type {VersionHead, VersionNode, VersionNodeChange} from './recipes.js';
import type {
    OneIdObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes
} from './recipes.js';
import {reverseMapUpdater, reverseMapUpdaterForIdObject} from './reverse-map-updater.js';
import type {FileCreationStatus} from './storage-base-common.js';
import {CREATION_STATUS} from './storage-base-common.js';
import {setIdHash} from './storage-id-hash-cache.js';
import {
    getObject,
    getObjectWithType,
    storeUnversionedObject
} from './storage-unversioned-objects.js';
import {createCryptoHash} from './system/crypto-helpers.js';
import {readUTF8TextFile, writeUTF8TextFile} from './system/storage-base.js';
import {cloneOneObject} from './util/clone-one-object.js';
import {mergeObjects} from './crdts/merge-objects.js';
import {logCall} from './util/object-io-statistics.js';
import {calculateIdHashOfObj} from './util/object.js';
import type {OneEventSource, OneEventSourceConsumer} from './util/one-event-source.js';
import {createEventSource} from './util/one-event-source.js';
import {serializeWithType} from './util/promise.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {ChangeGraphNode} from './crdts/VersionTree.js';
import {getNthVersionMapEntry, getNthVersionMapHash} from './version-map-query.js';
import {createVersionMapOrAppendEntry} from './version-map-updater.js';

const MessageBus = createMessageBus('storage-versioned-object');

/**
 * Exported for plan-existing-result.js to be able to send events about previously created
 * objects. Depending on the version map update policy those may still lead to actual storage
 * state changes, and depending on the application's use of those events even no storage state
 * change, just the fact that the object was to be created (even if it already exists), may lead
 * to state application changes.
 * @private
 * @type {EventSource<VersionedObjectResult>}
 */
export const versionedObjEvent: OneEventSource<VersionedObjectResult> = createEventSource();

/**
 * @static
 * @type {EventSourceConsumer<VersionedObjectResult>}
 */
export const onVersionedObj: OneEventSourceConsumer<VersionedObjectResult> =
    versionedObjEvent.consumer;

/**
 * This event triggers on newly stored id-objects.
 * @type {OneEventSource<VersionedObjectResult<OneVersionedObjectTypes>>}
 */
export const idObjEvent: OneEventSource<IdFileCreation> = createEventSource();

/**
 * @static
 * @type {OneEventSourceConsumer<VersionedObjectResult>}
 */
export const onIdObj: OneEventSourceConsumer<IdFileCreation> = idObjEvent.consumer;

/**
 * @static
 * @async
 * @param {OneIdObjectTypes} obj - An ID object of a versioned object type, i.e. it has only
 * ID properties (`isId` is `true` for the property in the recipe)
 * @returns {Promise<IdFileCreation>} Returns an {@link IdFileCreation} object
 */
export async function storeIdObject<T extends OneVersionedObjectTypes | OneIdObjectTypes>(
    obj: T
): Promise<IdFileCreation<T>> {
    logCall('storeIdObject', obj.$type$);

    const idObjMicrodata = convertObjToIdMicrodata(obj);
    const idHash = (await createCryptoHash(idObjMicrodata)) as unknown as SHA256IdHash<T>;
    const result = {idHash, status: await writeUTF8TextFile(idObjMicrodata, idHash)};

    await reverseMapUpdaterForIdObject(obj, result);

    idObjEvent.dispatch(result);

    return result;
}

/**
 * Returns the ID object for the given ID hash. Those are stored under the idHash as filename
 * in the 'objects' storage space. There can be "empty" versioned objects for which only an ID
 * object exists but no concrete versions yet, so that it is possible to ID-hash-link to ID
 * objects without existing versions and still be able to find out the concrete ID properties
 * which lead to the given ID hash.
 * @static
 * @async
 * @param {SHA256IdHash} idHash - Hash of a ONE ID object
 * @returns {Promise<OneIdObjectTypes>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist.
 */
export async function getIdObject<T extends OneVersionedObjectTypes | OneIdObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<OneIdObjectInterfaces[T['$type$']]> {
    const idObjMicrodata = await readUTF8TextFile(idHash);
    const obj = convertIdMicrodataToObject<T['$type$']>(idObjMicrodata);
    logCall('getIdObject', obj.$type$);
    return obj;
}

/**
 * Object writing policy:
 * a) If the exact same object already exists do nothing, just return the hash of the object.
 * b) If a version of the object exists (based on ID-object) but not exactly the same, create
 *    a new Object. Update the version map.
 * c) If there is no such object yet (based on ID-object), create a new object and its
 *    accompanying Object-map.
 * In any case, always return both hashes for the object and the id-object.
 *
 * 1 Calculate object-ID (hash) from the object (obj => objID)
 *   The object's id hash also is the name of the version map hash
 * 2 Store object (obj => hash)
 * 3 Attempt to update the version map. Its filename is fixed based on the empty version map and
 * the
 *   respective ID-object hash. If this succeeds we know the map and therefore previous
 *   version(s) of the object exist. The promise rejects when the version map does not exist.
 * IF version map does NOT exist:
 *   4 Create a new version map.
 * END
 *
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object.
 * @param {string} microdata - When the microdata for the object is already known it can be
 * provided as another parameter, which saves the object-to-microdata conversion otherwise necessary
 * @param {SHA256Hash} hash - When the hash for the microdata is already known it can be
 * provided as another parameter, which saves the object-to-microdata conversion otherwise necessary
 * @returns {Promise<VersionedObjectResult>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) object. The "status" is CREATION_STATUS.NEW
 * if this particular object is new, CREATION_STATUS.EXISTS if it already exists.
 */
export async function storeVersionedObjectWithMicrodataNoMerge<T extends OneVersionedObjectTypes>(
    obj: T,
    microdata: string,
    hash: SHA256Hash<T>
): Promise<VersionedObjectResult<T> & {timestamp: number}> {
    if (!isVersionedObject(obj)) {
        throw createError('SVO-SO2', {obj});
    }

    // This is the ID hash of the object, not the hash of the object. The version map that
    // stores the hashes of all versions of this object is stored using this hash as map name.
    const objId = (await createCryptoHash(
        // This is a string: We know we have a versioned object, so we will not get undefined
        extractIdObject(microdata) as string
    )) as unknown as SHA256IdHash<T>;

    async function serializedStore(): Promise<VersionedObjectResult<T> & {timestamp: number}> {
        await storeIdObject(obj);

        // THE MAIN STEP. If this object already exists the promise will be *rejected* with an
        // error, so subsequent "then()" steps chained to this one below are not executed. We don't
        // check for existence of the object because we subscribe to the node.js philosophy of not
        // adding a useless I/O call when we get the exact same information when we try to write to
        // it anyway. We don't tell storeUTF8Clob() to ignore EEXIST errors because when an object
        // already exists we don't want to update the version map, but we simply do nothing.
        const status = await writeUTF8TextFile(microdata, hash);

        // Optional, an optimization. If we don't put it into the cache, and it is queried, it would
        // have to be loaded from storage and calculated. We assume that there is a significant
        // probability that when we store a versioned object its ID hash will be needed very soon,
        // for example to write reverse maps when shortly hereafter another object is written
        // referencing this one.
        setIdHash(hash, objId);

        // The reverse and version map updates are independent and can be run in parallel.
        await reverseMapUpdater(obj, {hash, status});

        // We need to copy the object in order to prevent that modifications on the
        // returned value will modifiy the original
        return {
            obj: cloneOneObject(obj),
            hash,
            idHash: objId,
            status,
            timestamp: Date.now()
        };
    }

    return serializeWithType(`ID ${objId}`, serializedStore);
}

export async function storeVersionedObjectNoMerge<T extends OneVersionedObjectTypes>(
    obj: T
): Promise<VersionedObjectResult<T> & {timestamp: number}> {
    if (!isVersionedObject(obj)) {
        throw createError('SVO-SO2', {obj});
    }

    const microdata = convertObjToMicrodata(obj);
    const hash = await createCryptoHash<T>(microdata);
    return storeVersionedObjectWithMicrodataNoMerge(obj, microdata, hash);
}

export async function storeVersionedObjectWithMicrodata<T extends OneVersionedObjectTypes>(
    obj: T,
    microdata: string,
    hash: SHA256Hash<T>,
    zeroTimestamp = false
): Promise<VersionedObjectResult<T>> {
    const dataResult = await storeVersionedObjectWithMicrodataNoMerge(obj, microdata, hash);

    // Should be removed when VersionHead becomes an unversioned object
    // This is just to avoid weird errors when e.g. the exploder finds a VersionHead object
    if (dataResult.obj.$type$ === 'VersionHead') {
        MessageBus.send('alert', 'Some code saves a VersionHead via the storeVersionedObject');
        return dataResult;
    }

    const nodeResult = await storeUnversionedObject({
        $type$: 'VersionNodeChange',
        node: obj.$versionHash$,
        data: dataResult.hash,
        creationTime: zeroTimestamp ? 0 : dataResult.timestamp || Date.now(),
        depth: obj.$versionHash$ ? (await getObject(obj.$versionHash$)).depth + 1 : 0
    });

    const versionHeadResult = await storeVersionedObjectNoMerge({
        $type$: 'VersionHead',
        idHash: dataResult.idHash,
        node: nodeResult.hash
    });

    return mergeVersionWithCurrent(
        versionHeadResult,
        dataResult as VersionedObjectResult<Exclude<OneVersionedObjectTypes, VersionHead>>
    ) as Promise<VersionedObjectResult<T>>;
}

/**
 * Object writing policy:
 * a) If the exact same object already exists do nothing, just return the hash of the object.
 * b) If a version of the object exists (based on ID-object) but not exactly the same, create
 *    a new Object. Update the version map.
 * c) If there is no such object yet (based on ID-object), create a new object and its
 *    accompanying Object-map.
 * In any case, always return both hashes for the object and the id-object.
 *
 * 1 Calculate object-ID (hash) from the object (obj => objID)
 *   The object's id hash also is the name of the version map hash
 * 2 Store object (obj => hash)
 * 3 Attempt to update the version map. Its filename is fixed based on the empty version map and
 * the
 *   respective ID-object hash. If this succeeds we know the map and therefore previous
 *   version(s) of the object exist. The promise rejects when the version map does not exist.
 * IF version map does NOT exist:
 *   4 Create a new version map.
 * END
 *
 * TODO: Update this documentation. Especially point out, that the result.obj is not always the
 *       same as the passed in obj, because it will be the merged version. Also the
 *       $versionHash$ wil be updated or set.
 *
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object.
 * @param {boolean} zeroTimestamp - Set to true if your write is automatic and happens
 * independendly on all/multiple instances. This will reduce the clutter in the version tree
 * @returns {Promise<VersionedObjectResult>} Resolves with the crypto hashes of the object
 * and of the accompanying (virtual) ID- and (real) object. The "status" is CREATION_STATUS.NEW
 * if this particular object is new, CREATION_STATUS.EXISTS if it already exists. We don't
 * return VersionedObjectResult<T> because oddly, if T has optional values
 */
export async function storeVersionedObject<T extends OneVersionedObjectTypes>(
    obj: T,
    zeroTimestamp = false
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['$type$']]>> {
    if (!isVersionedObject(obj)) {
        throw createError('SVO-SO2', {obj});
    }

    const microdata = convertObjToMicrodata(obj);
    const hash = await createCryptoHash<T>(microdata);
    return storeVersionedObjectWithMicrodata(
        obj,
        microdata,
        hash,
        zeroTimestamp
    ) as unknown as Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['$type$']]>>;
}

// OVERLOADED DEFINITIONS for this function's different parameter options
export function getObjectByIdHash<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<VersionedObjectResult<T>>;
export function getObjectByIdHash<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>,
    type: '*',
    index?: number
): Promise<VersionedObjectResult<T>>;
export function getObjectByIdHash<T extends OneVersionedObjectTypeNames>(
    idHash: SHA256IdHash<OneVersionedObjectInterfaces[T]>,
    type: T,
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T]>>;
export function getObjectByIdHash<T extends OneVersionedObjectTypeNames>(
    idHash: SHA256IdHash<OneVersionedObjectInterfaces[T]>,
    type: T[],
    index?: number
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T]>>;

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional index parameter, or a rejected promise if there is no such object.
 * @static
 * @async
 * @param {SHA256IdHash} idHash - Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames|OneVersionedObjectTypeNames[]} [type='*'] - Any one of the
 * type string constant from ONE object recipes for a versioned object. If a type name or an
 * array of type names are provided the object must be of this type or an `Error` will be
 * thrown, if the parameter is left undefined or set to '*' (the default) no type check will be
 * performed.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with an Error if it
 * is of the wrong type.
 */
export async function getObjectByIdHash(
    idHash: SHA256IdHash,
    type: any = '*',
    index: number = -1
): Promise<VersionedObjectResult> {
    if (index === -1) {
        // We use this for the most current element, so that the $versionHash$ property is set
        return getCurrentVersion(idHash);
    }

    // This is just there, so that the indexed access works for channels.
    // This data will not have the $versionHash$ property set!
    const {timestamp, hash} = await getNthVersionMapEntry(idHash, index);
    const obj = (await getObjectWithType(hash, type)) as OneVersionedObjectTypes;

    return {
        obj,
        hash,
        idHash,
        status: CREATION_STATUS.EXISTS,
        timestamp
    };
}

// // OVERLOADED DEFINITIONS for this function's different parameter options
// export async function getObjectByIdObj<T extends OneVersionedObjectTypes>(
//     obj: T,
//     index?: number
// ): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['$type$']]>>;
// export async function getObjectByIdObj<T extends OneIdObjectTypes>(
//     obj: T,
//     index?: number
// ): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['$type$']]>>;

/**
 * Frontend for getObjectByIdHash() that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link storage-versioned-objects.module:ts.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @static
 * @async
 * @param {(OneVersionedObjectTypes|OneIdObjectTypes)} obj - A versioned ONE object of type
 * `<T>` which is used to create its ID hash. Note that it does not have to be an ID object,
 * i.e. it can have more properties than just ID properties, they will be ignored.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with an Error if it
 * is of the wrong type.
 */
export async function getObjectByIdObj<T extends OneVersionedObjectTypes | OneIdObjectTypes>(
    obj: T,
    index: number = -1
): Promise<VersionedObjectResult<OneVersionedObjectInterfaces[T['$type$']]>> {
    const idHash = await calculateIdHashOfObj<T>(obj);
    return (await getObjectByIdHash(idHash, obj.$type$, index)) as VersionedObjectResult<
        OneVersionedObjectInterfaces[T['$type$']]
    >;
}

// ######## Merge algorithm - exported because used by chum ########

/**
 * Merge the passed version head into the current version.
 *
 * This is used by the chum that just receives version heads.
 *
 * @param {VersionedObjectResult<VersionHead>} mergeHeadResult
 * @returns {Promise<void>}
 */
export async function mergeVersionHeadWithCurrent(
    mergeHeadResult: VersionedObjectResult<VersionHead>
): Promise<void> {
    const mergeHead = mergeHeadResult.obj;
    const mergeHeadNode = await getObject(mergeHead.node);
    const data = await getObject(mergeHeadNode.data);

    if (data.$type$ === 'VersionHead') {
        throw createError('SVO-MVHWC1', {$headHash: mergeHeadResult.hash});
    }

    await mergeVersionWithCurrent(mergeHeadResult, {
        obj: data,
        idHash: mergeHead.idHash as SHA256IdHash<Exclude<OneVersionedObjectTypes, VersionHead>>,
        hash: mergeHeadNode.data as SHA256Hash<Exclude<OneVersionedObjectTypes, VersionHead>>,
        status: CREATION_STATUS.EXISTS,
        timestamp: mergeHeadResult.timestamp
    });
}

/**
 * Merge a new version into the current storage
 *
 * This is used if you already have the head and the data loaded. If not use the
 * mergeVersionHeadWithCurrent function.
 *
 * @param {VersionedObjectResult<VersionHead>} mergeHeadResult - Head to merge
 * @param {VersionedObjectResult<T>} mergeDataResult - Data to merge
 * @returns {Promise<void>}
 */
async function mergeVersionWithCurrent<T extends Exclude<OneVersionedObjectTypes, VersionHead>>(
    mergeHeadResult: VersionedObjectResult<VersionHead>,
    mergeDataResult: VersionedObjectResult<T>
): Promise<VersionedObjectResult<T>> {
    let currentHeadResult: VersionedObjectResult<VersionHead>;

    const results = await serializeWithType(
        `VersionMerge${mergeHeadResult.obj.idHash}`,
        async (): Promise<{
            headResult?: VersionedObjectResult<VersionHead>;
            dataResult: VersionedObjectResult<T>;
        }> => {
            try {
                currentHeadResult = await getCurrentVersionHeadByDataId(mergeDataResult.idHash);
            } catch (_e) {
                // EXIT CONDITION 1: If no current version exists => Set the current version to the
                // to-merge version (catch)
                await setCurrentVersion(mergeHeadResult, mergeDataResult);

                return {
                    headResult: mergeHeadResult,
                    dataResult: mergeDataResult
                };
            }

            if (mergeHeadResult.hash === currentHeadResult.hash) {
                // EXIT CONDITION 2: to-merge and current version are the same => just return
                return {
                    dataResult: mergeDataResult
                };
            }

            const mergeHead = mergeHeadResult.obj;
            const currentHead = currentHeadResult.obj;

            // Merge the head into current
            const mergeResult = await mergeObjects(
                currentHead.node,
                mergeHead.node,
                mergeDataResult.obj.$type$
            );

            if (mergeResult.alreadyMerged) {
                if (mergeResult.newHeadNodeHash === currentHead.node) {
                    // EXIT CONDITION 3: The current version already contained the to-merge
                    // version => do nothing
                    return {
                        dataResult: mergeResult.result as VersionedObjectResult<T>
                    };
                } else {
                    // EXIT CONDITION 4: The to-merge version already contained the current
                    // version => set the to-merge version as current version
                    mergeResult.result.status = 'new';
                    await setCurrentVersion(mergeHeadResult, mergeResult.result);

                    return {
                        headResult: mergeHeadResult,
                        dataResult: mergeResult.result as VersionedObjectResult<T>
                    };
                }
            }

            // If we are here, a real merge happened and we need to calculate the new node. This can
            // either be a new merge node, or probably one of the existing change nodes
            const mergeHeadNode = await getObject(mergeHead.node);
            const currentHeadNode = await getObject(currentHead.node);

            // Compute the new head node children
            const nodes = new Set([
                ...(currentHeadNode.$type$ === 'VersionNodeChange'
                    ? [currentHead.node as SHA256Hash<VersionNodeChange>]
                    : currentHeadNode.nodes),
                ...(mergeHeadNode.$type$ === 'VersionNodeChange'
                    ? [mergeHead.node as SHA256Hash<VersionNodeChange>]
                    : mergeHeadNode.nodes)
            ]);

            // Filter the new head node children that are also covered by another node children
            // be being a predecessor to another one. This prevents redundant edges in the graph.
            // Sort them, so that all instances will get the same result.
            let remainingNodeHashes;
            let depth;

            {
                const tree = mergeResult.tree;
                const treeNodes = [...nodes].map(n => tree.nodeByHash(n) as ChangeGraphNode);
                const remainingNodes = treeNodes.filter(
                    node =>
                        tree.findSucceedingNodesChangeOnly(node, n =>
                            n.hash === node.hash ? false : nodes.has(n.hash)
                        ).length === 0
                );
                remainingNodeHashes = remainingNodes.map(n => n.hash);
                depth = Math.max(...remainingNodes.map(n => n.depth)) + 1;
                remainingNodeHashes.sort();
            }

            // Write / compute new head node
            let newHeadNodeHash: SHA256Hash<VersionNode>;

            if (remainingNodeHashes.length > 1) {
                newHeadNodeHash = (
                    await storeUnversionedObject({
                        $type$: 'VersionNodeMerge',
                        data: mergeResult.result.hash,
                        depth,
                        nodes: new Set(remainingNodeHashes)
                    })
                ).hash;
            } else {
                newHeadNodeHash = remainingNodeHashes[0];
            }

            // Store the new head
            const newHeadresult = await storeVersionedObjectNoMerge({
                $type$: 'VersionHead',
                idHash: mergeHead.idHash,
                node: newHeadNodeHash
            });

            // EXIT CONDITION 5: A proper merge was done
            await setCurrentVersion(newHeadresult, mergeResult.result);

            return {
                headResult: mergeHeadResult,
                dataResult: mergeResult.result as VersionedObjectResult<T>
            };
        }
    );

    // We need to do this outside of the serializeWithType!
    if (results.headResult) {
        // We overwrite the flag with new, so that the app (especially older code and the object
        // event dispatcher) does not discard this event. Later we should have another look in
        // what 'exists' means with the new versions and if it still has any value with new
        // versions.
        // note that even if the data result was seen before, the app still needs to react to
        // this data (imagine a toggling boolean value)
        results.headResult.status = 'new';
        results.dataResult.status = 'new';
        versionedObjEvent.dispatch(results.headResult);
        versionedObjEvent.dispatch(results.dataResult);
    }

    return results.dataResult;
}

// ######## Low Level Version Management - exported, because the chum needs this ########

/**
 * Set the passed head and data as current version by updating the version maps.
 *
 * Attention: this will also update the $versionHash$ field of dataResult.obj, so that subsequent
 * writes will have the new hash available.
 *
 * @param {VersionedObjectResult<VersionHead>} headResult
 * @param {VersionedObjectResult<T>} dataResult
 * @returns {Promise<void>}
 */
async function setCurrentVersion<T extends OneVersionedObjectTypes>(
    headResult: VersionedObjectResult<VersionHead>,
    dataResult: VersionedObjectResult<T>
): Promise<void> {
    const now = Date.now();

    await createVersionMapOrAppendEntry(
        headResult.idHash,
        headResult.hash,
        headResult.timestamp || now
    );

    await createVersionMapOrAppendEntry(
        dataResult.idHash,
        dataResult.hash,
        headResult.timestamp || now
    );

    dataResult.obj.$versionHash$ = headResult.obj.node;
}

/**
 * Get the current version of an object.
 *
 * This can also be used to query the current VersionHead as long as it is a versioned object.
 *
 * @param {SHA256IdHash<T>} idHash
 * @returns {Promise<VersionedObjectResult<T>>}
 */
export async function getCurrentVersion<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<VersionedObjectResult<T>> {
    const idObj = await getIdObject(idHash);

    if (idObj.$type$ === 'VersionHead') {
        return getCurrentVersionHeadByHeadId(idHash as SHA256IdHash<VersionHead>) as Promise<
            VersionedObjectResult<T>
        >;
    } else {
        const versionAndHead = await getCurrentVersionAndHead(
            idHash as SHA256IdHash<Exclude<OneVersionedObjectTypes, VersionHead>>
        );

        return versionAndHead.data as VersionedObjectResult<T>;
    }
}

/**
 * Get the current version head and the current version of the data.
 *
 * @param {SHA256IdHash<T>} idHash
 * @returns {Promise<{data: VersionedObjectResult<T>, head: VersionedObjectResult<VersionHead>}>}
 */
export async function getCurrentVersionAndHead<
    T extends Exclude<OneVersionedObjectTypes, VersionHead>
>(
    idHash: SHA256IdHash<T>
): Promise<{data: VersionedObjectResult<T>; head: VersionedObjectResult<VersionHead>}> {
    const versionHead = await getCurrentVersionHeadByDataId(idHash);
    const versionNode = await getObject(versionHead.obj.node);
    const data = await getObject(versionNode.data as SHA256Hash<T>);
    data.$versionHash$ = versionHead.obj.node;

    return {
        data: {
            obj: data,
            idHash: versionHead.obj.idHash as SHA256IdHash<T>,
            hash: versionNode.data as SHA256Hash<T>,
            status: CREATION_STATUS.EXISTS,
            timestamp: versionHead.timestamp
        },
        head: versionHead
    };
}

/**
 * Get the current head pointer for a versioned object.
 *
 * @param {SHA256IdHash<T>} idHash
 * @returns {Promise<VersionedObjectResult<VersionHead>>}
 */
export async function getCurrentVersionHeadByDataId<
    T extends Exclude<OneVersionedObjectTypes, VersionHead> = Exclude<
        OneVersionedObjectTypes,
        VersionHead
    >
>(idHash: SHA256IdHash<T>): Promise<VersionedObjectResult<VersionHead>> {
    const headIdHash = await calculateIdHashOfObj({
        $type$: 'VersionHead',
        idHash
    });

    return getCurrentVersionHeadByHeadId(headIdHash);
}

/**
 * Get the current head pointer for a versioned object by the version head id.
 *
 * Note: We should not use the version map (old construct) but use a simple string in a file
 * like the git references (e.g. master)
 * We keep the version maps for now, because some code still relies on them.
 *
 * @param {SHA256IdHash<VersionHead>} headIdHash
 * @returns {Promise<VersionedObjectResult<VersionHead>>}
 */
export async function getCurrentVersionHeadByHeadId(
    headIdHash: SHA256IdHash<VersionHead>
): Promise<VersionedObjectResult<VersionHead>> {
    const headHash = await getNthVersionMapHash(headIdHash);

    return {
        obj: await getObject(headHash),
        hash: headHash,
        idHash: headIdHash,
        status: 'exists',
        timestamp: 0
    };
}
