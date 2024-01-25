import type {
    OneVersionedObjectTypes,
    VersionHead,
    VersionNode,
    VersionNodeChange
} from './recipes.js';
import {CREATION_STATUS, STORAGE} from './storage-base-common.js';
import {getObject, storeUnversionedObject} from './storage-unversioned-objects.js';
import type {VersionedObjectResult} from './storage-versioned-objects.js';
import {
    getIdObject,
    getObjectByIdHash,
    getObjectByIdObj,
    storeIdObject,
    storeVersionedObject,
    storeVersionedObjectOmitVersionMap
} from './storage-versioned-objects.js';
import {exists} from './system/storage-base.js';
import {mergeObjects} from './util/mergeObjects.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import type {ChangeGraphNode} from './util/VersionTree.js';
import {createVersionMapOrAppendEntry, VERSION_UPDATES} from './version-map-updater.js';

/**
 * We should probably point it to the top of the current version ... later
 *
 * @param {T} obj
 * @returns {Promise<void>}
 */
export async function storeNewVersion<T extends OneVersionedObjectTypes>(
    obj: T
): Promise<VersionedObjectResult<VersionHead>> {
    const timestamp = Date.now();

    const cpy = {...obj};
    delete cpy.$versionHash$;

    const dataResult = await storeVersionedObject(cpy);

    let oldDepth = -1;

    if (obj.$versionHash$) {
        const oldNode = await getObject(obj.$versionHash$);
        oldDepth = oldNode.depth;
    }

    const newNodeResult = await storeUnversionedObject({
        $type$: 'VersionNodeChange',
        node: obj.$versionHash$,
        data: dataResult.hash,
        creationTime: timestamp,
        depth: oldDepth + 1
    });

    const vhObj: VersionHead = {
        $type$: 'VersionHead',
        idHash: dataResult.idHash,
        node: newNodeResult.hash
    };

    const idHash = (await storeIdObject(vhObj)).idHash;
    const hash = await storeVersionedObjectOmitVersionMap(vhObj);

    const result: VersionedObjectResult<VersionHead> = {
        idHash,
        hash,
        obj: vhObj,
        status: 'new',
        timestamp: timestamp
    };

    await mergeNewVersion(result);

    return result;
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

    // If no latest version exists, just write the new version and return
    try {
        currentHeadResult = await getObjectByIdHash(mergeHeadResult.idHash);
    } catch (_e) {
        // This should just set the last entry of the version map to this version
        // await storeVersionedObject(mergeHeadResult.obj);
        await createVersionMapOrAppendEntry(
            mergeHeadResult.idHash,
            mergeHeadResult.hash,
            (await exists(mergeHeadResult.idHash, STORAGE.VMAPS))
                ? CREATION_STATUS.EXISTS
                : CREATION_STATUS.NEW,
            VERSION_UPDATES.NONE_IF_LATEST
        );
        return;
    }

    // An old version existed => we need to merge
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

    if (mergeResult.alreadyMerged) {
        if (mergeResult.newHeadNodeHash === currentHead.node) {
            return;
        }

        await storeVersionedObject({
            $type$: 'VersionHead',
            idHash: mergeHead.idHash,
            node: mergeHead.node
        });
    } else {
        // Compute the new head node children
        const nodes = new Set([
            ...(currentHeadNode.$type$ === 'VersionNodeChange'
                ? [currentHead.node as SHA256Hash<VersionNodeChange>]
                : currentHeadNode.nodes),
            ...(mergeHeadNode.$type$ === 'VersionNodeChange'
                ? [mergeHead.node as SHA256Hash<VersionNodeChange>]
                : mergeHeadNode.nodes)
        ]);

        const tree = mergeResult.tree;
        const treeNodes = [...nodes].map(n => tree.nodeByHash(n) as ChangeGraphNode);
        const remainingNodes = treeNodes.filter(
            node =>
                tree.findSucceedingNodes(node, n =>
                    n.hash === node.hash ? false : nodes.has(n.hash)
                ).length === 0
        );

        const depth = Math.max(...remainingNodes.map(n => n.depth)) + 1;
        const remainingNodeHashes = remainingNodes.map(n => n.hash);

        remainingNodeHashes.sort();

        // Write new merge node and advance the head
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

        await storeVersionedObject({
            $type$: 'VersionHead',
            idHash: mergeHead.idHash,
            node: newHeadNodeHash
        });
    }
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
    return getObjectByIdObj({
        $type$: 'VersionHead',
        idHash
    });
}
