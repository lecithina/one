import {arrayMax} from '../util/array.js';
import type {ChangeGraphNode, ChildVersionTree} from '../util/VersionTree.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtRegister implements CrdtAlgorithm {
    readonly id: string = 'Register';

    initialDiff(obj: unknown): Transformation[] {
        return [
            {
                op: 'set',
                value: obj
            }
        ];
    }

    diff(obj1: unknown, obj2: unknown): Transformation[] {
        return obj1 === obj2
            ? []
            : [
                  {
                      op: 'set',
                      value: obj2
                  }
              ];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        if (tree.firstMergeNode.dataType !== undefined) {
            throw new Error('Child has no dataType member');
        }

        const hasTransformation = (node: ChangeGraphNode<unknown, Transformation[]>): boolean => {
            return node.predecessorDiff.length > 0;
        };

        // Follow all branches from the merge nodes, until a node with a transition was found that
        // has no succeeding transformations
        const firstSetNodes = tree
            .findPredecessingNodesDepthFirst(tree.firstMergeNode, hasTransformation)
            .filter((n): boolean => !tree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const firstSetNode = arrayMax(firstSetNodes, CrdtRegister.compareFn);

        const secondSetNodes = tree
            .findPredecessingNodesDepthFirst(tree.secondMergeNode, hasTransformation)
            .filter((n): boolean => !tree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const secondSetNode = arrayMax(secondSetNodes, CrdtRegister.compareFn);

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
                    CrdtRegister.compareFn(firstSetNode, secondSetNode) > 0
                        ? tree.firstMergeNode.data
                        : tree.secondMergeNode.data
            };
        }
    }

    static compareFn(
        node1: ChangeGraphNode<unknown, Transformation[]> | undefined,
        node2: ChangeGraphNode<unknown, Transformation[]> | undefined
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
