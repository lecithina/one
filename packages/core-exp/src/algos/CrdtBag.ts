import type {ChildVersionTree} from '../util/VersionTree.js';
import {CrdtAlgorithmStandard} from './CrdtAlgorithm.js';
import type {Transformation} from './CrdtAlgorithm.js';
import {CrdtSet} from './CrdtSet.js';

export class CrdtBag extends CrdtAlgorithmStandard<unknown[]> {
    readonly id: string = 'Bag';

    setAlgo = new CrdtSet();

    initialDiff(bag: unknown[]): Transformation[] {
        if (!Array.isArray(bag)) {
            throw new Error('Passed bag is not an array');
        }

        return this.setAlgo.initialDiff(new Set(bag));
    }

    diff(bag1: unknown[], bag2: unknown[]): Transformation[] {
        if (!Array.isArray(bag1)) {
            throw new Error('Passed bag1 is not an array');
        }

        if (!Array.isArray(bag2)) {
            throw new Error('Passed bag2 is not an array');
        }

        return this.setAlgo.diff(new Set(bag1), new Set(bag2));
    }

    merge(tree: ChildVersionTree<unknown[], Transformation[]>): unknown[] {
        return tree.firstMergeNode.data;
    }
}
