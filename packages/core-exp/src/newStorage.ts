import type {Transformation} from './algos/CrdtAlgorithm.js';
import type {OneObjectTypes} from './recipes.js';
import type {OneVersionedObjectTypes, VersionHead, VersionNode} from './recipes.js';
import {getObject, storeUnversionedObject} from './storage-unversioned-objects.js';
import type {VersionedObjectResult} from './storage-versioned-objects.js';
import {
    getObjectByIdHash,
    getObjectByIdObj,
    storeVersionedObject
} from './storage-versioned-objects.js';
import {diffObjects} from './util/diffObjects.js';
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
        data: dataResult.hash,
        depth: 0
    });

    await storeVersionedObject({
        $type$: 'VersionHead',
        hash: dataResult.idHash,
        node: newNodeResult.hash
    });
}

export interface HashAndObj<T extends OneObjectTypes> {
    hash: SHA256Hash<T>;
    obj: T;
}

async function mergeNewVersion(mergeHeadResult: VersionedObjectResult<VersionHead>): Promise<void> {
    const currentHeadResult = await getCurrentVersionHead(mergeHeadResult.idHash);

    const mergeHead = mergeHeadResult.obj;
    const mergeHeadHash = mergeHeadResult.hash;
    const currentHead = currentHeadResult.obj;
    const currentHeadHash = currentHeadResult.hash;

    if (currentHeadHash === mergeHeadHash) {
        return;
    }

    const currentHeadNode = await getObject(currentHead.node);
    const mergeHeadNode = await getObject(mergeHead.node);

    const graph = await buildTree(
        {hash: currentHead.node, obj: currentHeadNode},
        {hash: mergeHead.node, obj: mergeHeadNode}
    );

    // Find common history
    const foundNodelessNode = false;
    const nodeHashes = new Set<SHA256Hash<VersionNode>>([currentHead.node, mergeHead.node]);
    const nodeList: Array<{hash: SHA256Hash<VersionNode>; obj: VersionNode}> = [
        {hash: currentHead.node, obj: currentHeadNode},
        {hash: mergeHead.node, obj: mergeHeadNode}
    ];
    const nodeObjectMap = new Map<SHA256Hash<VersionNode>, VersionNode>([
        [currentHead.node, currentHeadNode],
        [mergeHead.node, mergeHeadNode]
    ]);

    while (nodeHashes.size > 1) {
        const minDepth = Number.MAX_SAFE_INTEGER;
        let minNode: VersionNode | undefined;

        for (const nodeHash of nodeHashes) {
            const nodeObject = nodeObjectMap.get(nodeHash) as VersionNode;

            if (nodeObject.depth < minDepth) {
                minNode = nodeObject;
            }
        }
    }

    // Compute the new head node children
    const nodes: Array<SHA256Hash<VersionNode>> = [];

    if (currentHeadNode.nodes.length > 1) {
        nodes.push(currentHead.node);
    } else {
        nodes.push(...currentHeadNode.nodes);
    }

    if (mergeHeadNode.nodes.length > 1) {
        nodes.push(mergeHead.node);
    } else {
        nodes.push(...mergeHeadNode.nodes);
    }

    /* storeUnversionedObject({
        $type$: 'VersionNode'
    });*/
}

export interface GraphNode {
    node: HashAndObj<VersionNode>;
    data: OneVersionedObjectTypes;
    previous: Array<{node: GraphNode; diff: Map<string, Transformation[]>}>;
    next: Array<{node: GraphNode; diff: Map<string, Transformation[]>}>;
}

async function buildTree(
    node1: HashAndObj<VersionNode>,
    node2: HashAndObj<VersionNode>
): Promise<{currentNode1: GraphNode; currentNode2: GraphNode; commonHistoryNode: GraphNode}> {
    const rootNode1 = {node: node1, data: await getObject(node1.obj.data), previous: [], next: []};
    const rootNode2 = {node: node2, data: await getObject(node1.obj.data), previous: [], next: []};

    const nodes = new Map<SHA256Hash<VersionNode>, GraphNode>([
        [node1.hash, rootNode1],
        [node2.hash, rootNode2]
    ]);

    const getNextNode = (): GraphNode => {
        const minDepth = -1;
        let maxDepthNode: GraphNode | undefined = undefined;

        for (const [_hash, graphNode] of nodes) {
            if (graphNode.node.obj.depth > minDepth) {
                maxDepthNode = graphNode;
            }
        }

        if (maxDepthNode === undefined) {
            throw new Error(
                'getNextNode: No node with maximum depth found. This function should not have been called.'
            );
        }

        return maxDepthNode;
    };

    while (nodes.size > 1) {
        const nextNode = getNextNode();
        nodes.delete(nextNode.node.hash);

        // eslint-disable-next-line no-await-in-loop
        nextNode.previous = await Promise.all(
            nextNode.node.obj.nodes.map(async hash => {
                let previousNode = nodes.get(hash);

                if (previousNode === undefined) {
                    const obj = await getObject(hash);
                    const data = await getObject(obj.data);
                    previousNode = {
                        node: {hash, obj},
                        data,
                        previous: [],
                        next: []
                    };
                } else {
                    nodes.set(hash, previousNode);
                }

                const diff = await diffObjects(previousNode.data, nextNode.data);
                previousNode.next.push({node: nextNode, diff});

                return {node: previousNode, diff};
            })
        );
    }

    return {
        currentNode1: rootNode1,
        currentNode2: rootNode2,
        commonHistoryNode: [...nodes.entries()][0][1]
    };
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

// ######## Private ########

async function getCurrentVersionHead<T extends OneVersionedObjectTypes = OneVersionedObjectTypes>(
    idHash: SHA256IdHash<T>
): Promise<VersionedObjectResult<T>> {
    return getObjectByIdHash(idHash);
}
