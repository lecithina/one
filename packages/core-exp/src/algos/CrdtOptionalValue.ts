import type {OptionalValueMergeResult} from '../util/iterate-objects-merge.js';
import type {ChangeGraphNode} from '../util/VersionTree.js';
import type {ChildVersionTree} from '../util/VersionTree.js';
import {CrdtAlgorithmOptionalValue} from './CrdtAlgorithm.js';
import type {Transformation} from './CrdtAlgorithm.js';

export class CrdtOptionalValue extends CrdtAlgorithmOptionalValue {
    readonly id = 'OptionalValue';

    initialDiff(value: unknown, key?: string): Transformation[] {
        if (value !== undefined) {
            return [{op: 'set', key}];
        }

        return [];
    }

    diff(value1: unknown, value2: unknown, key?: string): Transformation[] {
        if (value1 === undefined && value2 !== undefined) {
            return [{op: 'set', key}];
        }

        if (value1 !== undefined && value2 === undefined) {
            return [{op: 'delete', key}];
        }

        return [];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): OptionalValueMergeResult {
        const hasTransformation = (node: ChangeGraphNode<unknown, Transformation[]>): boolean => {
            return node.predecessorDiff.filter(t => t.op === 'set' || t.op === 'delete').length > 0;
        };

        // Follow all branches from the merge nodes, until a node with a transition was found that
        // has no succeeding transformations
        const firstOpNode = tree.findMaximumPredecessingTopLevelNode(
            tree.firstMergeNode,
            hasTransformation,
            CrdtOptionalValue.compareFn
        );
        const firstOpNodeHasSet =
            firstOpNode === undefined
                ? false
                : firstOpNode.predecessorDiff.some(t => t.op === 'set');
        const firstOpNodeHasDelete =
            firstOpNode === undefined
                ? false
                : firstOpNode.predecessorDiff.some(t => t.op === 'delete');

        const secondOpNode = tree.findMaximumPredecessingTopLevelNode(
            tree.firstMergeNode,
            hasTransformation,
            CrdtOptionalValue.compareFn
        );
        const secondOpNodeHasSet =
            secondOpNode === undefined
                ? false
                : secondOpNode.predecessorDiff.some(t => t.op === 'set');
        const secondOpNodeHasDelete =
            secondOpNode === undefined
                ? false
                : secondOpNode.predecessorDiff.some(t => t.op === 'delete');

        console.log(
            'MERGE OPTIONAL VALUE (first)',
            firstOpNode,
            firstOpNodeHasSet,
            firstOpNodeHasDelete
        );
        console.log(
            'MERGE OPTIONAL VALUE (second)',
            secondOpNode,
            secondOpNodeHasSet,
            secondOpNodeHasDelete
        );

        if (firstOpNode === secondOpNode) {
            if (firstOpNode === undefined) {
                // This means, that no optional change happened since common history
                if (
                    tree.commonHistoryNode.type === 'empty' ||
                    tree.commonHistoryNode.data === undefined
                ) {
                    // This means, that common history had property deleted => delete it
                    return {
                        action: 'delete'
                    };
                } else {
                    // This means, that common history had a property value
                    // => iterate into children to merge
                    return {
                        action: 'iterate',
                        tree: tree.parentVersionTree
                    };
                }
            } else if (firstOpNodeHasSet) {
                // This means, that no optional change happened since last node with 'set'
                // operation.
                // => Trimming tree of information of other optional states
                // => iterate into children to merge
                return {
                    action: 'iterate',
                    tree: tree.parentVersionTree.createNewTreeWithNewCommonHistory(
                        tree.parentVersionTree.nodeByHash(firstOpNode.hash)
                    )
                };
            } else if (firstOpNodeHasDelete) {
                // This means, that no optional change happened since last node with 'delete'
                // operation.
                // => delete property
                return {
                    action: 'delete'
                };
            } else {
                throw new Error('firstOpNode has no set and no delete');
            }
        } else {
            // Type optional change happened => no merge of children, just pick one of the already
            // calculated hashes based on priority.
            const firstWins = CrdtOptionalValue.compareFn(firstOpNode, secondOpNode) > 0;

            const hasSet = firstWins ? firstOpNodeHasSet : secondOpNodeHasSet;
            const hasDelete = firstWins ? firstOpNodeHasDelete : secondOpNodeHasDelete;
            const data = firstWins ? tree.firstMergeNode.data : tree.secondMergeNode.data;

            if (hasSet) {
                return {
                    action: 'set',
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
