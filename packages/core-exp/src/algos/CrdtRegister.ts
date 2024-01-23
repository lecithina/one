import {arrayMax} from '../util/array.js';
import type {ChangeGraphNode, ChildVersionTree} from '../util/VersionTree.js';
import {CrdtAlgorithmStandard} from './CrdtAlgorithm.js';
import type {Transformation} from './CrdtAlgorithm.js';

export type PrimitiveTypes = boolean | number | string;

export class CrdtRegister extends CrdtAlgorithmStandard<PrimitiveTypes> {
    readonly id = 'Register';

    initialDiff(obj: PrimitiveTypes): Transformation[] {
        return [
            {
                op: 'set',
                value: obj
            }
        ];
    }

    diff(obj1: PrimitiveTypes, obj2: PrimitiveTypes): Transformation[] {
        return obj1 === obj2
            ? []
            : [
                  {
                      op: 'set',
                      value: obj2
                  }
              ];
    }

    merge(tree: ChildVersionTree<PrimitiveTypes, Transformation[]>): PrimitiveTypes {
        // console.log('REGISTER - TREE', tree.path);
        // console.log('firstMergeNode', tree.firstMergeNode);
        // console.log('secondMergeNode', tree.secondMergeNode);

        if (tree.firstMergeNode.dataType !== undefined) {
            throw new Error('Child has no dataType member');
        }

        const hasSetTransformation = (
            node: ChangeGraphNode<unknown, Transformation[]>
        ): boolean => {
            // console.log('HAS TRANS', node);
            return node.predecessorDiff.filter(t => t.op === 'set').length > 0;
        };

        const firstSetNode = tree.findMaximumPredecessingTopLevelNode(
            tree.firstMergeNode,
            hasSetTransformation,
            CrdtRegister.compareFn
        );

        // console.log('firstSetNode', firstSetNode);

        const secondSetNode = tree.findMaximumPredecessingTopLevelNode(
            tree.secondMergeNode,
            hasSetTransformation,
            CrdtRegister.compareFn
        );

        // console.log('secondSetNode', secondSetNode);

        // Just use the value of the node with the highest priority
        const winningNode = arrayMax([firstSetNode, secondSetNode], CrdtRegister.compareFn);

        console.log(tree.getStringRepresentation());
        console.log('winningNode', winningNode);

        // Not sure if this case can even happen, because if winningNode is undefined, no
        // value was set, so the only predecessor would be empty => no merge would happen
        if (winningNode === undefined) {
            if (tree.commonHistoryNode.type === 'empty') {
                throw new Error(
                    'CrdtRegister.merge: winning node is undefined and common history empty.'
                );
            }

            return tree.commonHistoryNode.data;
        }

        if (winningNode.data === undefined) {
            throw new Error('CrdtRegister.merge: winning node has no data.');
        }

        return winningNode.data;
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
