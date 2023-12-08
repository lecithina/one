export interface CrdtAlgorithm {
    readonly id: string;
    initialDiff(obj: unknown): Transformation[];
    diff(obj1: unknown, obj2: unknown): Transformation[];
}

export interface Transformation {
    op: 'add' | 'remove' | 'set' | 'delete';
    key?: unknown;
    value?: unknown;
}
