import type {Transform} from 'stream';
import type {OneObjectTypes} from '../recipes.js';
import {arrayMax} from '../util/array.js';
import type {ChangeGraphNode, ChildVersionTree, GraphNode} from '../util/VersionTree.js';
import {isObject} from '../util/type-checks-basic.js';
import {isHash} from '../util/type-checks.js';
import type {SHA256Hash} from '../util/type-checks.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

interface HashAndObject {
    hash: SHA256Hash;
    obj: OneObjectTypes;
}

function isHashAndObject(hashAndObject: any): hashAndObject is HashAndObject {
    return (
        isObject(hashAndObject) &&
        isHash(hashAndObject.hash) &&
        isObject(hashAndObject.obj) &&
        typeof hashAndObject.obj.$type$ === 'string'
    );
}

export class CrdtReferenceToObj implements CrdtAlgorithm {
    readonly id: string = 'ReferenceToObj';

    initialDiff(hashAndObj: unknown): Transformation[] {
        if (!isHashAndObject(hashAndObj)) {
            throw new Error('Passed hashAndObj is not of type HashAndObject');
        }

        return [
            {
                op: 'set',
                value: hashAndObj.hash
            }
        ];
    }

    diff(hashAndObj1: unknown, hashAndObj2: unknown): Transformation[] {
        if (!isHashAndObject(hashAndObj1)) {
            throw new Error('Passed hashAndObj1 is not of type HashAndObject');
        }

        if (!isHashAndObject(hashAndObj2)) {
            throw new Error('Passed hashAndObj2 is not of type HashAndObject');
        }

        return hashAndObj1.obj.$type$ === hashAndObj2.obj.$type$
            ? []
            : [
                  {
                      op: 'set',
                      value: hashAndObj2.hash
                  }
              ];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        console.log('REFOBJ MERGE', tree.firstMergeNode.data);

        if (tree.firstMergeNode.dataType !== undefined) {
            throw new Error('Child has no dataType member');
        }

        const typedTree = tree as ChildVersionTree<SHA256Hash, Transformation[]>;
        const hasTransformation = (
            node: ChangeGraphNode<SHA256Hash, Transformation[]>
        ): boolean => {
            return node.predecessorDiff.length > 0;
        };

        // Follow all branches from the merge nodes, until a node with a transition was found that
        // has no succeeding transformations
        const firstSetNodes = typedTree
            .findPredecessingNodesDepthFirst(typedTree.firstMergeNode, hasTransformation)
            .filter((n): boolean => !typedTree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const firstSetNode = arrayMax(firstSetNodes, CrdtReferenceToObj.compareFn);

        const secondSetNodes = typedTree
            .findPredecessingNodesDepthFirst(typedTree.secondMergeNode, hasTransformation)
            .filter((n): boolean => !typedTree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const secondSetNode = arrayMax(secondSetNodes, CrdtReferenceToObj.compareFn);

        if (firstSetNode === secondSetNode) {
            if (firstSetNode === undefined) {
                // This means, that no type change happened ever
                return {
                    action: 'iterate',
                    tree: tree.parentVersionTree,
                    type: tree.firstMergeNode.dataType
                };
            } else {
                // This means, that no type change happened between merge nodes. Trimming tree
                // for information of other types
                return {
                    action: 'iterate',
                    tree: tree.parentVersionTree.createNewTreeWithNewCommonHistory(
                        tree.parentVersionTree.nodeByHash(firstSetNode.hash)
                    ),
                    type: tree.firstMergeNode.dataType
                };
            }
        } else {
            return {
                action: 'setValue',
                value:
                    CrdtReferenceToObj.compareFn(firstSetNode, secondSetNode) > 0
                        ? tree.firstMergeNode.data
                        : tree.secondMergeNode.data
            };
        }
    }

    static compareFn(
        node1: ChangeGraphNode<SHA256Hash, Transformation[]> | undefined,
        node2: ChangeGraphNode<SHA256Hash, Transformation[]> | undefined
    ): number {
        // Handle undefined case
        if (node1 === undefined && node2 === undefined) {
            return 0;
        } else if (node1 === undefined) {
            return -1;
        } else if (node2 === undefined) {
            return 1;
        }

        // Check if transition exists
        const node1HasOp = node1.predecessorDiff.length > 0;
        const node2HasOp = node2.predecessorDiff.length > 0;

        if (node1HasOp !== node2HasOp) {
            if (node1HasOp) {
                return 1;
            } else {
                return -1;
            }
        }

        // Check creation time
        if (node1.obj.creationTime > node2.obj.creationTime) {
            return 1;
        } else if (node1.obj.creationTime < node2.obj.creationTime) {
            return -1;
        }

        // Last resort compare data pointed to
        if (node1.hash > node2.hash) {
            return 1;
        } else if (node1.hash < node2.hash) {
            return -1;
        }

        return 0;
    }
}
