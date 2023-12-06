import type {OneVersionedObjectTypes, VersionNode} from './recipes.js';
import {getObject, storeUnversionedObject} from './storage-unversioned-objects.js';
import {getObjectByIdObj, storeVersionedObject} from './storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

/**
 * We should probably point it to the top of the current version ... later
 *
 * @param {T} obj
 * @returns {Promise<void>}
 */
async function storeNewVersion<T extends OneVersionedObjectTypes>(obj: T): Promise<void> {
    const nodes: Array<SHA256Hash<VersionNode>> = [];

    if (obj.$versionHash$ !== undefined) {
        nodes.push(obj.$versionHash$);
    }

    const dataResult = await storeVersionedObject(obj);

    const newNodeResult = await storeUnversionedObject({
        $type$: 'VersionNode',
        nodes,
        data: dataResult.hash
    });

    await storeVersionedObject({
        $type$: 'VersionHead',
        hash: dataResult.idHash,
        node: newNodeResult.hash
    });
}

async function getLatestVersion<T extends OneVersionedObjectTypes>(
    hash: SHA256IdHash<T>
): Promise<T> {
    const versionHead = await getObjectByIdObj({
        $type$: 'VersionHead',
        hash
    });

    const versionNode = await getObject(versionHead.obj.node);
    const data = await getObject(versionNode.data as SHA256Hash<T>);

    data.$versionHash$ = versionHead.obj.node;
    return data;
}
