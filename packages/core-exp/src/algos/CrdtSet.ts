import type {ChildVersionTree} from '../util/VersionTree.js';
import {CrdtAlgorithmStandard} from './CrdtAlgorithm.js';
import type {Transformation} from './CrdtAlgorithm.js';

export class CrdtSet extends CrdtAlgorithmStandard<Set<unknown>> {
    readonly id = 'Set';

    initialDiff(set: Set<unknown>): Transformation[] {
        const transformations: Transformation[] = [];

        if (!(set instanceof Set)) {
            throw new Error('Passed set is not a set');
        }

        for (const value of set) {
            transformations.push({op: 'add', value});
        }

        return transformations;
    }

    diff(set1: Set<unknown>, set2: Set<unknown>): Transformation[] {
        const transformations: Transformation[] = [];

        if (!(set1 instanceof Set)) {
            throw new Error('Passed set1 is not a set');
        }

        if (!(set2 instanceof Set)) {
            throw new Error('Passed set2 is not a set');
        }

        for (const value of set1) {
            if (!set2.has(value)) {
                transformations.push({op: 'remove', value});
            }
        }

        for (const value of set2) {
            if (!set1.has(value)) {
                transformations.push({op: 'add', value});
            }
        }

        return transformations;
    }

    merge(tree: ChildVersionTree<Set<unknown>, Transformation[]>): Set<unknown> {
        // TODO implement me
        return tree.firstMergeNode.data;
    }
}
