import type {ChildVersionTree} from '../util/VersionTree.js';

export interface CrdtAlgorithm {
    readonly id: string;
    initialDiff(obj: unknown): Transformation[];
    diff(obj1: unknown, obj2: unknown): Transformation[];
    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown;
}

export interface Transformation {
    op: 'add' | 'remove' | 'set' | 'delete';
    key?: unknown;
    value?: unknown;
}
