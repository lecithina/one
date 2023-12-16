/* eslint-disable no-await-in-loop */
import type {Transformation} from '../algos/CrdtAlgorithm.js';
import {getRecipe} from '../object-recipes.js';
import type {RecipeRule, ValueType} from '../recipes.js';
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

export interface ChangeGraphNode<
    T = OneVersionedObjectTypes,
    DiffT = Map<string, Transformation[]>
> {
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
    | ChangeGraphNode<T, DiffT>
    | EmptyGraphNode;

type GraphNodeNoEmpty<T = OneVersionedObjectTypes, DiffT = Map<string, Transformation[]>> =
    | MergeGraphNode<T>
    | ChangeGraphNode<T, DiffT>;

export class ChildVersionTree<T = OneVersionedObjectTypes, DiffT = Map<string, Transformation[]>> {
    readonly firstMergeNode: GraphNodeNoEmpty<T, DiffT>;
    readonly secondMergeNode: GraphNodeNoEmpty<T, DiffT>;
    readonly path: string;
    readonly parentVersionTree: VersionTree;
    protected nodes: Array<GraphNode<T, DiffT>>;
    protected hashToNodeIndex: Map<SHA256Hash | 'empty', number>;

    protected constructor(
        firstMergeNode: GraphNode<T, DiffT>,
        secondMergeNode: GraphNode<T, DiffT>,
        path: string,
        parentVersionTree?: VersionTree,
        nodes: Array<GraphNode<T, DiffT>> = [],
        hashToNodeIndex: Map<SHA256Hash | 'empty', number> = new Map()
    ) {
        if (firstMergeNode.type === 'empty') {
            throw new Error('firstMergeNote is not allowed to be empty');
        }

        if (secondMergeNode.type === 'empty') {
            throw new Error('secondMergeNote is not allowed to be empty');
        }

        this.firstMergeNode = firstMergeNode;
        this.secondMergeNode = secondMergeNode;
        this.path = path;
        this.nodes = nodes;
        this.hashToNodeIndex = hashToNodeIndex;

        if (this instanceof VersionTree) {
            this.parentVersionTree = parentVersionTree || this;
        } else {
            if (parentVersionTree === undefined) {
                throw new Error(
                    'Parent version tree needs to be set if it is not the parent version tree'
                );
            }
            this.parentVersionTree = parentVersionTree;
        }
    }

    // #### Query nodes ####

    get commonHistoryNode(): GraphNode<T, DiffT> {
        return this.nodes[this.nodes.length - 1];
    }

    node(i: number): GraphNode<T, DiffT> {
        if (i >= this.nodes.length) {
            throw new Error('Node index does not exist');
        }

        return this.nodes[i];
    }

    nodeByHash(hash: SHA256Hash<VersionNode> | 'empty'): GraphNode<T, DiffT> {
        const i = this.hashToNodeIndex.get(hash);

        if (i === undefined) {
            throw new Error('No node for specified hash found');
        }

        return this.node(i);
    }

    nodeIndexByNode(node: GraphNode<T, DiffT>): number {
        const index = this.hashToNodeIndex.get(node.type === 'empty' ? 'empty' : node.hash);

        if (index === undefined) {
            throw new Error('Passed graph node is not managed by this versino tree');
        }

        return index;
    }

    nodeIndexByHash(hash: SHA256Hash<VersionNode> | 'empty'): number | undefined {
        return this.hashToNodeIndex.get(hash);
    }

    hasNode(hash: SHA256Hash<VersionNode> | 'empty'): boolean {
        return this.hashToNodeIndex.has(hash);
    }
}

export class VersionTree extends ChildVersionTree {
    protected constructor(firstMergeNode: GraphNode, secondMergeNode: GraphNode) {
        super(firstMergeNode, secondMergeNode, '');
    }

    async createNodeForSubPath<ChildT = unknown>(
        i: number,
        path: string
    ): Promise<GraphNode<ChildT, Transformation[]>> {
        const node = this.node(i);

        if (node.type === 'merge') {
            return {
                ...node,
                data: (await getChild(node.data, path.split('#')[0])).value as ChildT
            };
        } else if (node.type === 'change') {
            console.log('CCCCC', path);
            return {
                ...node,
                data: (await getChild(node.data, path.split('#')[0])).value as ChildT,
                predecessorDiff: node.predecessorDiff.get(path) || []
            };
        } else {
            return node;
        }
    }

    async createTreeForSubPath<ChildT = unknown>(
        path: string
    ): Promise<ChildVersionTree<ChildT, Transformation[]>> {
        return new ChildVersionTree<ChildT, Transformation[]>(
            await this.createNodeForSubPath<ChildT>(
                this.nodeIndexByNode(this.firstMergeNode),
                path
            ),
            await this.createNodeForSubPath<ChildT>(
                this.nodeIndexByNode(this.secondMergeNode),
                path
            ),
            path,
            this,
            await Promise.all(
                this.nodes.map(node =>
                    this.createNodeForSubPath<ChildT>(this.nodeIndexByNode(node), path)
                )
            ),
            new Map(this.hashToNodeIndex)
        );
    }

    /**
     * Check if the child identified by path has changes.
     *
     * @param {string} path
     * @returns {boolean}
     */
    hasSubPathChanges(path: string): boolean {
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

    getChangedSubPaths(path: string, relativePaths = false): string[] {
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

    // #### Building a new tree ####

    static async constructVersionTreeUntilCommonHistory(
        firstNodeHash: SHA256Hash<VersionNode>,
        secondNodeHash: SHA256Hash<VersionNode>
    ): Promise<VersionTree> {
        const tree = new VersionTree(
            await nodeHashToGraphNode(firstNodeHash),
            await nodeHashToGraphNode(secondNodeHash)
        );

        await VersionTree.addNodesUntilCommonHistory(tree);
        await VersionTree.computeEdgesAndDiffs(tree);
        return tree;
    }

    static async addNodesUntilCommonHistory(tree: VersionTree): Promise<void> {
        const nodeQueue = new GraphNodeDepthPriorityQueue([
            tree.firstMergeNode,
            tree.secondMergeNode
        ]);

        function popAndAddNode(): GraphNode {
            const node = nodeQueue.pop();
            tree.nodes.push(node);

            if (node.type === 'empty') {
                tree.hashToNodeIndex.set('empty', tree.nodes.length - 1);
            } else {
                tree.hashToNodeIndex.set(node.hash, tree.nodes.length - 1);
            }

            return node;
        }

        // Iterate until only one element is left in the queue. One element = common history
        while (nodeQueue.length > 1) {
            const node = popAndAddNode();

            // This case should never happen, because the empty type should be the last one in the
            // queue, so the while clause should be false then
            if (node.type === 'empty') {
                break;
            }

            if (node.type === 'merge') {
                if (node.obj.nodes.length === 0) {
                    await nodeQueue.pushIfNew('empty');
                } else {
                    await Promise.all(node.obj.nodes.map(nodeQueue.pushIfNew.bind(nodeQueue)));
                }
            }

            if (node.type === 'change') {
                if (node.obj.node === undefined) {
                    await nodeQueue.pushIfNew('empty');
                } else {
                    await nodeQueue.pushIfNew(node.obj.node);
                }
            }
        }

        // We also need to push the common history element
        popAndAddNode();
    }

    static async computeEdgesAndDiffs(tree: VersionTree): Promise<void> {
        console.log('computeEdgesAndDiffs', tree.nodes, tree.hashToNodeIndex);

        for (let i = 0; i < tree.nodes.length; ++i) {
            const node = tree.nodes[i];

            const createEdgesAndDiff = async (
                predecessorHash: SHA256Hash<VersionNode> | 'empty'
            ): Promise<void> => {
                console.log('computeEdgesAndDiffs', predecessorHash);

                const predIndex = tree.hashToNodeIndex.get(predecessorHash);

                if (predIndex === undefined) {
                    throw new Error(
                        'Error building graph edge: Index of predecessor does not exist.'
                    );
                }

                const predecessor = tree.nodes[predIndex];
                predecessor.successors.push(i);

                if (node.type === 'merge') {
                    node.predecessors.push(predIndex);
                }

                if (node.type === 'change') {
                    node.predecessor = predIndex;
                    node.predecessorDiff = await diffObjects(
                        predecessor.type === 'empty' ? null : predecessor.data,
                        node.data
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
}

async function nodeHashToGraphNode(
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

class GraphNodeDepthPriorityQueue {
    private readonly nodes: GraphNode[];

    constructor(initialNodes: GraphNode[] = []) {
        this.nodes = [...initialNodes];
    }

    get length(): number {
        return this.nodes.length;
    }

    async pushIfNew(nodeHash: SHA256Hash<VersionNode> | 'empty'): Promise<void> {
        console.log('pushIfNew', nodeHash);

        if (
            this.nodes.findIndex(
                node =>
                    (node.type === 'empty' && nodeHash === 'empty') ||
                    (node.type !== 'empty' && nodeHash === node.hash)
            ) === -1
        ) {
            console.log('pushIfNew - PUSHED', nodeHash);
            this.nodes.push(await nodeHashToGraphNode(nodeHash));
        }
    }

    pop(): GraphNode {
        let maxDepth = Number.MIN_SAFE_INTEGER;
        let maxDepthNode: GraphNode | undefined = undefined;
        let maxIndex = 0;

        for (let index = 0; index < this.nodes.length; ++index) {
            const node = this.nodes[index];

            if (node.depth > maxDepth) {
                maxDepth = node.depth;
                maxDepthNode = node;
                maxIndex = index;
            }
        }

        if (maxDepthNode === undefined) {
            throw new Error('Queue is empty');
        }

        this.nodes.splice(maxIndex, 1);

        return maxDepthNode;
    }
}

export async function getChild(
    obj: OneObjectTypes,
    path: string
): Promise<{valueType: ValueType; value: unknown}> {
    const recipe = getRecipe(obj.$type$);
    const paths = path.split('.');
    const processedPaths: string[] = [];

    let currentValueType: ValueType = {
        type: 'object',
        rules: recipe.rule
    };
    let currentValue: unknown = obj;

    if (path === '') {
        return {
            valueType: currentValueType,
            value: currentValue
        };
    }

    while (paths.length > 0) {
        console.log('WHILE', paths);

        const propName = paths[0];
        processedPaths.push(...paths.splice(0, 1));
        console.log('WHILE', processedPaths, propName, paths);

        const handleReferenceToObj = async (): Promise<void> => {
            if (currentValueType.type !== 'referenceToObj') {
                return;
            }

            console.log('REFOBJ', currentValue, currentValueType);

            if (!isHash(currentValue)) {
                throw new Error(`Element '${processedPaths.join('.')}' is not a hash`);
            }

            const refObj = await getObject(currentValue as SHA256Hash);
            console.log('REFOBJ', refObj);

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
            currentValue = refObj;
        };

        switch (currentValueType.type) {
            case 'referenceToObj': {
                await handleReferenceToObj();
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
                console.log('OBJECT', currentValueType.rules, propName);

                const rule: RecipeRule | undefined = currentValueType.rules.find(
                    r => r.itemprop === propName
                );

                if (rule === undefined) {
                    throw new Error(
                        `Property '${propName}' not found in rule '${processedPaths.join('.')}'`
                    );
                }

                currentValueType = rule.itemtype || {type: 'string'};
                currentValue = currentValue[rule.itemprop];

                await handleReferenceToObj();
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

            // Override this, so that the merge algorithms can access the type
            currentValue = {
                hash: currentValue,
                type: (await getObject(currentValue as SHA256Hash)).$type$
            };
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
