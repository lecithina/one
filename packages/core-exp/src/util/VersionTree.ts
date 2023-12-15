/* eslint-disable no-await-in-loop */
import type {Transformation} from '../algos/CrdtAlgorithm.js';
import {getRecipe} from '../object-recipes.js';
import type {ValueType} from '../recipes.js';
import type {
    OneObjectTypes,
    OneVersionedObjectTypes,
    VersionNodeChange,
    VersionNodeMerge
} from '../recipes.js';
import type {VersionNode} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';
import {diffObjects} from './diffObjects.js';
import {isInteger, isNumber, isObject, isString} from './type-checks-basic.js';
import {isHash} from './type-checks.js';
import type {SHA256Hash} from './type-checks.js';

export interface MergeGraphNode<T = OneVersionedObjectTypes> {
    type: 'merge';
    hash: SHA256Hash<VersionNodeMerge>;
    obj: VersionNodeMerge;
    depth: number;
    data: T;
    predecessors: Array<number | null>;
    successors: number[];
}

export interface DataGraphNode<T = OneVersionedObjectTypes, DiffT = Map<string, Transformation[]>> {
    type: 'change';
    hash: SHA256Hash<VersionNodeChange>;
    obj: VersionNodeChange;
    depth: number;
    data: T;
    predecessor: number | null;
    predecessorDiff: DiffT;
    successors: number[];
}

export interface EmptyGraphNode {
    type: 'empty';
    depth: -1;
    successors: number[];
}

type GraphNode<T = OneVersionedObjectTypes, DiffT = Map<string, Transformation[]>> =
    | MergeGraphNode<T>
    | DataGraphNode<T, DiffT>
    | EmptyGraphNode;

export class VersionTree<T = OneVersionedObjectTypes, DiffT = Map<string, Transformation[]>> {
    private nodes: GraphNode[] = [];
    private hashToNodeIndex: Map<SHA256Hash | 'empty', number> = new Map();
    private mergeNode1: GraphNode | undefined = undefined;
    private mergeNode2: GraphNode | undefined = undefined;

    get commonHistoryNode(): GraphNode<OneVersionedObjectTypes> {
        if (this.nodes.length === 0) {
            throw new Error('Version Tree was not build, yet');
        }

        return this.nodes[this.nodes.length - 1];
    }

    get firstMergeNode(): GraphNode<OneVersionedObjectTypes> {
        if (this.mergeNode1 === undefined) {
            throw new Error('Version Tree was not build, yet');
        }

        return this.mergeNode1;
    }

    get secondMergeNode(): GraphNode<OneVersionedObjectTypes> {
        if (this.mergeNode2 === undefined) {
            throw new Error('Version Tree was not build, yet');
        }

        return this.mergeNode2;
    }

    node(i: number): GraphNode {
        if (i >= this.nodes.length) {
            throw new Error('Node index does not exist');
        }

        return this.nodes[i];
    }

    nodeByHash(hash: SHA256Hash<VersionNode>): GraphNode {
        const i = this.hashToNodeIndex.get(hash);

        if (i === undefined) {
            throw new Error('No node for specified hash found');
        }

        return this.node(i);
    }

    async nodeForChild<T = unknown>(
        i: number,
        path: string
    ): Promise<GraphNode<T, Transformation[]>> {
        const node = this.node(i);

        if (node.type === 'merge') {
            return {
                ...node,
                data: (await VersionTree.getChild(node.data, path.split('#')[0])) as T
            };
        } else if (node.type === 'change') {
            return {
                ...node,
                data: (await VersionTree.getChild(node.data, path.split('#')[0])) as T,
                predecessorDiff: node.predecessorDiff.get(path) || []
            };
        } else {
            return node;
        }
    }

    treeForChild(path: string): VersionTree;

    /**
     * Check if the child identified by path has changes.
     *
     * @param {string} path
     * @returns {boolean}
     */
    hasChanges(path: string): boolean {
        const p = path.split('#')[0];

        for (const node of this.nodes) {
            if (node.type !== 'change') {
                continue;
            }

            for (const key of node.predecessorDiff.keys()) {
                if (key.startsWith(p) && (key[p.length] === undefined || key[p.length] === '.')) {
                    return true;
                }
            }
        }

        return false;
    }

    changedSubPaths(path: string, relativePaths = false): string[] {
        const p = path.split('#')[0];
        const changedPaths: Set<string> = new Set();

        for (const node of this.nodes) {
            if (node.type !== 'change') {
                continue;
            }

            for (const diffPath of node.predecessorDiff.keys()) {
                if (
                    diffPath.startsWith(p) &&
                    (diffPath[p.length] === undefined || diffPath[p.length] === '.')
                ) {
                    changedPaths.add(relativePaths ? diffPath.slice(p.length + 1) : diffPath);
                }
            }
        }

        return [...changedPaths];
    }

    async buildTree(
        nodeHash1: SHA256Hash<VersionNode>,
        nodeHash2: SHA256Hash<VersionNode>
    ): Promise<void> {
        await this.buildNodeListUntilCommonHistory(nodeHash1, nodeHash2);
        await this.computeEdges();
    }

    private async buildNodeListUntilCommonHistory(
        nodeHash1: SHA256Hash<VersionNode>,
        nodeHash2: SHA256Hash<VersionNode>
    ): Promise<void> {
        const nodeQueue: GraphNode[] = [];

        const addToNodeQueueIfNew = async (
            nodeHash: SHA256Hash<VersionNode> | 'empty'
        ): Promise<GraphNode> => {
            const nodeIndex = this.hashToNodeIndex.get(nodeHash);

            if (nodeIndex === undefined) {
                const node = await VersionTree.nodeHashToGraphNode(nodeHash);
                nodeQueue.push(node);
                return node;
            } else {
                return this.node(nodeIndex);
            }
        };

        await addToNodeQueueIfNew(nodeHash1);
        await addToNodeQueueIfNew(nodeHash2);

        // Iterate until only one element is left in the queue. This means, that we have a
        // common history.
        while (nodeQueue.length > 1) {
            const node = VersionTree.removeDeepestGraphNode(nodeQueue);
            this.addNode(node);

            // This case should never happen, because the empty type should be the last one in the
            // queue, so the while clause should be false then
            if (node.type === 'empty') {
                break;
            }

            if (node.type === 'merge') {
                if (node.obj.nodes.length === 0) {
                    await addToNodeQueueIfNew('empty');
                } else {
                    await Promise.all(node.obj.nodes.map(addToNodeQueueIfNew));
                }
            }

            if (node.type === 'change') {
                if (node.obj.node === undefined) {
                    await addToNodeQueueIfNew('empty');
                } else {
                    await addToNodeQueueIfNew(node.obj.node);
                }
            }
        }
    }

    private async computeEdges(): Promise<void> {
        for (let i = 0; i < this.nodes.length; ++i) {
            const node = this.nodes[i];

            const createEdgesAndDiff = async (
                predecessorHash: SHA256Hash<VersionNode> | 'empty'
            ): Promise<void> => {
                const predIndex = this.hashToNodeIndex.get(predecessorHash);

                if (predIndex === undefined) {
                    throw new Error(
                        'Error building graph edge: Index of predecessor does not exist.'
                    );
                }

                const predecessor = this.node(predIndex);
                predecessor.successors.push(i);

                if (node.type === 'merge') {
                    node.predecessors.push(predIndex);
                }

                if (node.type === 'change') {
                    node.predecessor = predIndex;
                    node.predecessorDiff = await diffObjects(
                        predecessor.type === 'empty' ? null : predecessor.obj,
                        node.obj
                    );
                }
            };

            if (node.type === 'merge') {
                if (node.obj.nodes.length === 0) {
                    await createEdgesAndDiff('empty');
                } else {
                    await Promise.all(node.obj.nodes.map(createEdgesAndDiff));
                }
            }

            if (node.type === 'change') {
                await createEdgesAndDiff(node.obj.node === undefined ? 'empty' : node.obj.node);
            }
        }
    }

    // ######## Private low level stuff ########

    private addNode(node: GraphNode): number {
        const index = this.nodes.length;
        this.nodes.push(node);

        if (node.type === 'empty') {
            this.hashToNodeIndex.set('empty', index);
        } else {
            this.hashToNodeIndex.set(node.hash, index);
        }

        return index;
    }

    private static async nodeHashToGraphNode(
        nodeHash: SHA256Hash<VersionNode> | 'empty'
    ): Promise<GraphNode> {
        if (nodeHash === 'empty') {
            return {
                type: 'empty',
                depth: -1,
                successors: []
            };
        }

        const node = await getObject(nodeHash);

        if (node.$type$ === 'VersionNodeMerge') {
            return {
                type: 'merge',
                hash: nodeHash as SHA256Hash<VersionNodeMerge>,
                obj: node,
                depth: node.depth,
                data: await getObject(node.data),
                predecessors: [],
                successors: []
            };
        } else {
            return {
                type: 'change',
                hash: nodeHash as SHA256Hash<VersionNodeChange>,
                obj: node,
                depth: node.depth,
                data: await getObject(node.data),
                predecessor: null,
                predecessorDiff: new Map(),
                successors: []
            };
        }
    }

    private static removeDeepestGraphNode(nodes: GraphNode[]): GraphNode {
        let maxDepth = Number.MIN_SAFE_INTEGER;
        let maxDepthNode: GraphNode | undefined = undefined;
        let maxIndex = 0;

        for (let index = 0; index < nodes.length; ++index) {
            const node = nodes[index];

            if (node.depth > maxDepth) {
                maxDepth = node.depth;
                maxDepthNode = node;
                maxIndex = index;
            }
        }

        if (maxDepthNode === undefined) {
            throw new Error('Queue is empty');
        }

        nodes.splice(maxIndex, 1);

        return maxDepthNode;
    }

    private static async getChild(
        obj: OneObjectTypes,
        path: string
    ): Promise<{valueType: ValueType; value: unknown}> {
        const recipe = getRecipe(obj.$type$);
        const paths = path.split('.');
        const processedPaths = [];

        let currentValueType: ValueType = {
            type: 'object',
            rules: recipe.rule
        };
        let currentValue: unknown = obj;

        while (paths.length > 0) {
            const propName = paths[0];
            processedPaths.push(...paths.splice(0, 1));

            switch (currentValueType.type) {
                case 'referenceToObj': {
                    if (!isHash(currentValue)) {
                        throw new Error(`Element '${processedPaths.join('.')}' is not a hash`);
                    }

                    const refObj = await getObject(currentValue as SHA256Hash);

                    if (
                        !currentValueType.allowedTypes.has('*') &&
                        !currentValueType.allowedTypes.has(refObj.$type$)
                    ) {
                        throw new Error(
                            `Element '${processedPaths.join('.')}' has unexpected type '${
                                refObj.$type$
                            }'. Expected types: [${[...currentValueType.allowedTypes].join(', ')}]`
                        );
                    }

                    currentValueType = {
                        type: 'object',
                        rules: getRecipe(refObj.$type$).rule
                    };
                    currentValue = obj;

                    break;
                }
                case 'map':
                    if (!(currentValue instanceof Map)) {
                        throw new Error(`Element ${processedPaths.join('.')} is not a map`);
                    }

                    currentValueType = currentValueType.value;
                    currentValue = currentValue.get(propName);

                    if (currentValue === undefined) {
                        throw new Error(
                            `key '${propName}' not found in map '${processedPaths.join('.')}'`
                        );
                    }

                    break;
                case 'object': {
                    if (!isObject(currentValue)) {
                        throw new Error(`Element ${processedPaths.join('.')} is not an object`);
                    }

                    const rule = recipe.rule.find(r => r.itemprop === propName);

                    if (rule === undefined) {
                        throw new Error(
                            `Property '${propName}' not found in rule '${processedPaths.join('.')}'`
                        );
                    }

                    currentValueType = rule.itemtype || {type: 'string'};
                    currentValue = currentValue[rule.itemprop];
                    break;
                }
                default:
                    if (paths.length > 0) {
                        throw new Error(
                            `Path '${processedPaths.join(
                                '.'
                            )}' does not exist on passed object. Cannot step into non id-preserving data type ${
                                currentValueType.type
                            }`
                        );
                    }
                    break;
            }
        }

        // Assert that returned value has the correct type
        switch (currentValueType.type) {
            case 'string':
                if (!isString(currentValue)) {
                    throw new Error(`Element '${processedPaths.join('.')}' is not a string`);
                }
                break;
            case 'integer':
                if (!isInteger(currentValue)) {
                    throw new Error(`Element '${processedPaths.join('.')}' is not an integer`);
                }
                break;
            case 'number':
                if (!isNumber(currentValue)) {
                    throw new Error(`Element '${processedPaths.join('.')}' is not a number`);
                }
                break;
            case 'boolean':
                if (typeof currentValue !== 'boolean') {
                    throw new Error(`Element '${processedPaths.join('.')}' is not a boolean`);
                }
                break;
            case 'referenceToObj': {
                if (!isHash(currentValue)) {
                    throw new Error(
                        `Element '${processedPaths.join('.')}' is not a hash (referenceToObj)`
                    );
                }
                break;
            }
            case 'referenceToId':
                if (!isHash(currentValue)) {
                    throw new Error(
                        `Element '${processedPaths.join('.')}' is not a hash (referenceToId)`
                    );
                }
                break;
            case 'referenceToClob':
                if (!isHash(currentValue)) {
                    throw new Error(
                        `Element '${processedPaths.join('.')}' is not a hash (referenceToClob)`
                    );
                }
                break;
            case 'referenceToBlob':
                if (!isHash(currentValue)) {
                    throw new Error(
                        `Element '${processedPaths.join('.')}' is not a hash (referenceToBlob)`
                    );
                }
                break;
            case 'map':
                if (!(currentValue instanceof Map)) {
                    throw new Error(`Element ${processedPaths.join('.')} is not a map`);
                }
                break;
            case 'bag':
                if (!Array.isArray(currentValue)) {
                    throw new Error(`Element '${processedPaths.join('.')}' is not a bag`);
                }
                break;
            case 'array':
                if (!Array.isArray(currentValue)) {
                    throw new Error(`Element '${processedPaths.join('.')}' is not an array`);
                }
                break;
            case 'set':
                if (!(currentValue instanceof Set)) {
                    throw new Error(`Element ${processedPaths.join('.')} is not a set`);
                }
                break;
            case 'object':
                if (!isObject(currentValue)) {
                    throw new Error(`Element ${processedPaths.join('.')} is not an object`);
                }
                break;
            case 'stringifiable':
                break;
        }

        return {
            valueType: currentValueType,
            value: currentValue
        };
    }
}
