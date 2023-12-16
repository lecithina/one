import type {ChildVersionTree} from '../util/VersionTree.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtSet implements CrdtAlgorithm {
    readonly id: string = 'Set';

    initialDiff(set: unknown): Transformation[] {
        const transformations: Transformation[] = [];

        if (!(set instanceof Set)) {
            throw new Error('Passed set is not a set');
        }

        for (const value of set) {
            transformations.push({op: 'add', value});
        }

        return transformations;
    }

    diff(set1: unknown, set2: unknown): Transformation[] {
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

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        return tree.firstMergeNode.data;
    }
}
