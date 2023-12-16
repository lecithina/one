import type {ChildVersionTree} from '../util/VersionTree.js';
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
        return tree.firstMergeNode.data;
    }
}
