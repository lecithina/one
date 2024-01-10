import type {OneVersionedObjectTypes, VersionHead, VersionNodeChange} from './recipes.js';
import {getObject, storeUnversionedObject} from './storage-unversioned-objects.js';
import type {VersionedObjectResult} from './storage-versioned-objects.js';
import {
    getIdObject,
    getObjectByIdHash,
    getObjectByIdObj,
    storeVersionedObject
} from './storage-versioned-objects.js';
import {mergeObjects} from './util/mergeObjects.js';
import {calculateIdHashOfObj} from './util/object.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

/**
 * We should probably point it to the top of the current version ... later
 *
 * @param {T} obj
 * @returns {Promise<void>}
 */
export async function storeNewVersion<T extends OneVersionedObjectTypes>(
    obj: T
): Promise<VersionedObjectResult<VersionHead>> {
    const dataResult = await storeVersionedObject(obj);

    const newNodeResult = await storeUnversionedObject({
        $type$: 'VersionNodeChange',
        node: obj.$versionHash$,
        data: dataResult.hash,
        creationTime: Date.now(),
        depth: 0
    });

    return await storeVersionedObject({
        $type$: 'VersionHead',
        idHash: dataResult.idHash,
        node: newNodeResult.hash
    });
}

/**
 * Merge a new version into the current storage
 *
 * @param {VersionedObjectResult<VersionHead>} mergeHeadResult
 * @returns {Promise<void>}
 */
export async function mergeNewVersion(
    mergeHeadResult: VersionedObjectResult<VersionHead>
): Promise<void> {
    let currentHeadResult;

    try {
        currentHeadResult = await getObjectByIdHash(mergeHeadResult.idHash);
    } catch (_e) {
        // This should just set the last entry of the version map to this version
        await storeVersionedObject(mergeHeadResult.obj);
        return;
    }

    const mergeHead = mergeHeadResult.obj;
    const mergeHeadHash = mergeHeadResult.hash;
    const currentHead = currentHeadResult.obj;
    const currentHeadHash = currentHeadResult.hash;

    // Version heads have the same hash => same content, nothing to merge
    if (currentHeadHash === mergeHeadHash) {
        return;
    }

    const idObject = await getIdObject(mergeHead.idHash);
    const type = idObject.$type$;
    const currentHeadNode = await getObject(currentHead.node);
    const mergeHeadNode = await getObject(mergeHead.node);

    // Create the merge result
    const mergeResult = await mergeObjects(currentHead.node, mergeHead.node, type);

    // Compute the new head node children
    const nodes: Array<SHA256Hash<VersionNodeChange>> = [
        ...(currentHeadNode.$type$ === 'VersionNodeChange'
            ? [currentHead.node as SHA256Hash<VersionNodeChange>]
            : currentHeadNode.nodes),
        ...(mergeHeadNode.$type$ === 'VersionNodeChange'
            ? [mergeHead.node as SHA256Hash<VersionNodeChange>]
            : mergeHeadNode.nodes)
    ];

    // Write new merge node and advance the head
    const newMergeNode = await storeUnversionedObject({
        $type$: 'VersionNodeMerge',
        data: mergeResult.hash,
        depth: Math.max(currentHeadNode.depth, mergeHeadNode.depth) + 1,
        nodes
    });

    await storeVersionedObject({
        $type$: 'VersionHead',
        idHash: mergeHead.idHash,
        node: newMergeNode.hash
    });
}

export async function getLatestVersion<T extends OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<T> {
    const versionHead = await getObjectByIdObj({
        $type$: 'VersionHead',
        idHash
    });

    const versionNode = await getObject(versionHead.obj.node);
    const data = await getObject(versionNode.data as SHA256Hash<T>);

    data.$versionHash$ = versionHead.obj.node;
    return data;
}

export async function getCurrentVersionHead<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
>(idHash: SHA256IdHash<T>): Promise<VersionedObjectResult<VersionHead>> {
    const versionHeadIdHash = await calculateIdHashOfObj({
        $type$: 'VersionHead',
        idHash
    });

    return getObjectByIdHash(versionHeadIdHash);
}
