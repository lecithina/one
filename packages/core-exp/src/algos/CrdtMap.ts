import type {ChildVersionTree} from '../util/VersionTree.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtMap implements CrdtAlgorithm {
    readonly id: string = 'MapEntry';

    initialDiff(entry: unknown): Transformation[] {
        if (entry === undefined) {
            return [{op: 'set', value: entry}];
        }

        return [];
    }

    diff(entry1: unknown, entry2: unknown): Transformation[] {
        if (entry1 === undefined && entry2 !== undefined) {
            return [{op: 'set', value: entry2}];
        }

        if (entry1 !== undefined && entry2 === undefined) {
            return [{op: 'delete'}];
        }

        return [];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        console.log('MAP MERGE', tree.firstMergeNode.data);
        return {
            action: 'setValue',
            value: tree.firstMergeNode.data
        };
    }
}
