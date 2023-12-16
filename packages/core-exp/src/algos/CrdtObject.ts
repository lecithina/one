import type {ChildVersionTree} from '../util/VersionTree.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtObject implements CrdtAlgorithm {
    readonly id: string = 'ObjectProperty';

    initialDiff(property: unknown): Transformation[] {
        if (property === undefined) {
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
        return {
            action: 'setValue',
            value: tree.firstMergeNode.data
        };
    }
}
