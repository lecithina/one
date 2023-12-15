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

    // Build graph of operations
    const graph = await buildTree(
        {hash: currentHead.node, obj: currentHeadNode},
        {hash: mergeHead.node, obj: mergeHeadNode}
    );

    // Merge step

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
}

export interface GraphNode<T = OneVersionedObjectTypes> {
    node: HashAndObj<VersionNode>;
    depth: number;
    data: T;
    previous: Array<{node: GraphNode; diff: Map<string, Transformation[]>}>;
    next: Array<{node: GraphNode; diff: Map<string, Transformation[]>}>;
    childNodes: Map<string, GraphNode<unknown>>;
}

export interface EmptyNode {
    depth: number;
    next: Array<{node: GraphNode; diff: Map<string, Transformation[]>}>;
}

async function buildTree(
    node1: HashAndObj<VersionNode>,
    node2: HashAndObj<VersionNode>
): Promise<{
    currentNode1: GraphNode;
    currentNode2: GraphNode;
    commonHistoryNode: GraphNode | EmptyNode;
}> {
    const rootNode1: GraphNode = {
        node: node1,
        depth: node1.obj.depth,
        data: await getObject(node1.obj.data),
        previous: [],
        next: [],
        childNodes: new Map()
    };
    const rootNode2: GraphNode = {
        node: node2,
        depth: node2.obj.depth,
        data: await getObject(node1.obj.data),
        previous: [],
        next: [],
        childNodes: new Map()
    };
    const emptyNode: EmptyNode = {
        depth: Number.MIN_SAFE_INTEGER,
        next: []
    };

    const nodes = new Map<SHA256Hash<VersionNode>, GraphNode>([
        [node1.hash, rootNode1],
        [node2.hash, rootNode2]
    ]);

    const getNextNode = (): GraphNode => {
        let maxDepth = Number.MIN_SAFE_INTEGER;
        let maxDepthNode: GraphNode | undefined = undefined;

        for (const [_hash, graphNode] of nodes) {
            if (graphNode.depth >= maxDepth) {
                maxDepth = graphNode.depth;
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

    let emptyNodeFound = false;

    while (nodes.size > 1 || (emptyNodeFound && nodes.size === 1)) {
        const nextNode = getNextNode();
        nodes.delete(nextNode.node.hash);

        if (nextNode.node.obj.nodes.length === 0) {
            // eslint-disable-next-line no-await-in-loop
            const diff = await diffObjects(null, nextNode.data);
            emptyNode.next.push({node: nextNode, diff});
            emptyNodeFound = true;
        }

        // eslint-disable-next-line no-await-in-loop
        nextNode.previous = await Promise.all(
            nextNode.node.obj.nodes.map(async hash => {
                let previousNode = nodes.get(hash);

                if (previousNode === undefined) {
                    const obj = await getObject(hash);
                    const data = await getObject(obj.data);
                    const newNode = {
                        node: {hash, obj},
                        depth: obj.depth,
                        data,
                        previous: [],
                        next: [],
                        childNodes: new Map<string, GraphNode<unknown>>()
                    };
                    previousNode = newNode;
                    nodes.set(hash, newNode);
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
        commonHistoryNode: emptyNodeFound ? emptyNode : [...nodes.entries()][0][1]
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
