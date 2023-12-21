import {arrayMax} from '../util/array.js';
import type {ChangeGraphNode} from '../util/VersionTree.js';
import type {ChildVersionTree} from '../util/VersionTree.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtObject implements CrdtAlgorithm {
    readonly id: string = 'ObjectProperty';

    initialDiff(property: unknown): Transformation[] {
        if (property !== undefined) {
            return [{op: 'set', value: property}];
        }

        return [];
    }

    diff(property1: unknown, property2: unknown): Transformation[] {
        if (property1 === undefined && property2 !== undefined) {
            return [{op: 'set', value: property2}];
        }

        if (property1 !== undefined && property2 === undefined) {
            return [{op: 'delete'}];
        }

        return [];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        console.log('OBJECT MERGE', tree.firstMergeNode.data);

        const hasTransformation = (node: ChangeGraphNode<unknown, Transformation[]>): boolean => {
            return node.predecessorDiff.length > 0;
        };

        // Follow all branches from the merge nodes, until a node with a transition was found that
        // has no succeeding transformations
        const firstOpNodes = tree
            .findPredecessingNodesDepthFirst(tree.firstMergeNode, hasTransformation)
            .filter((n): boolean => !tree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const firstOpNode = arrayMax(firstOpNodes, CrdtObject.compareFn);
        const firstOpNodeHasSet =
            firstOpNode === undefined
                ? false
                : firstOpNode.predecessorDiff.some(t => t.op === 'set');
        const firstOpNodeHasDelete =
            firstOpNode === undefined
                ? false
                : firstOpNode.predecessorDiff.some(t => t.op === 'delete');

        const secondOpNodes = tree
            .findPredecessingNodesDepthFirst(tree.secondMergeNode, hasTransformation)
            .filter((n): boolean => !tree.hasSucceedingNodesDepthFirst(n, hasTransformation));
        const secondOpNode = arrayMax(secondOpNodes, CrdtObject.compareFn);
        const secondOpNodeHasSet =
            secondOpNode === undefined
                ? false
                : secondOpNode.predecessorDiff.some(t => t.op === 'set');
        const secondOpNodeHasDelete =
            secondOpNode === undefined
                ? false
                : secondOpNode.predecessorDiff.some(t => t.op === 'delete');

        if (firstOpNode === secondOpNode) {
            if (firstOpNode === undefined) {
                // This means, that no optional change happened
                if (
                    tree.commonHistoryNode.type === 'empty' ||
                    tree.commonHistoryNode.data === undefined
                ) {
                    return {
                        action: 'deleteValue'
                    };
                } else {
                    return {
                        action: 'iterate',
                        tree: tree.parentVersionTree,
                        type: tree.firstMergeNode.dataType
                    };
                }
            } else if (firstOpNodeHasSet) {
                return {
                    action: 'iterate',
                    tree: tree.parentVersionTree.createNewTreeWithNewCommonHistory(
                        tree.parentVersionTree.nodeByHash(firstOpNode.hash)
                    ),
                    type: tree.firstMergeNode.dataType
                };
            } else if (firstOpNodeHasDelete) {
                return {
                    action: 'delete'
                };
            } else {
                throw new Error('firstOpNode has no set and no delete');
            }
        } else {
            const firstWins = CrdtObject.compareFn(firstOpNode, secondOpNode) > 0;

            const hasSet = firstWins ? firstOpNodeHasSet : secondOpNodeHasSet;
            const hasDelete = firstWins ? firstOpNodeHasDelete : secondOpNodeHasDelete;
            const data = firstWins ? tree.firstMergeNode.data : tree.secondMergeNode.data;

            if (hasSet) {
                return {
                    action: 'setValue',
                    value: data
                };
            } else if (hasDelete) {
                return {
                    action: 'delete'
                };
            } else {
                throw new Error(
                    `${firstWins ? 'firstOpNode' : 'secondOpNode'} has no set and no delete`
                );
            }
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
        const node1HasSetOp = node1.predecessorDiff.findIndex(op => op.op === 'set') !== -1;
        const node1HasDeleteOp = node1.predecessorDiff.findIndex(op => op.op === 'delete') !== -1;
        const node2HasSetOp = node2.predecessorDiff.findIndex(op => op.op === 'set') !== -1;
        const node2HasDeleteOp = node2.predecessorDiff.findIndex(op => op.op === 'delete') !== -1;

        if (node1HasSetOp !== node2HasSetOp) {
            if (node1HasSetOp) {
                return 1;
            } else {
                return -1;
            }
        } else if (node1HasDeleteOp !== node2HasDeleteOp) {
            if (node1HasDeleteOp) {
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
