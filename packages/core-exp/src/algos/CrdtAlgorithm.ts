import type {OneIdObjectTypes, OneObjectTypeNames, OneObjectTypes} from '../recipes.js';
import type {
    OptionalValueMergeResult,
    ReferenceToObjectMergeResult
} from '../util/iterate-objects-merge.js';
import {isObject} from '../util/type-checks-basic.js';
import {isHash} from '../util/type-checks.js';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks.js';
import type {VersionTree} from '../util/VersionTree.js';
import type {ChildVersionTree} from '../util/VersionTree.js';

export type CrdtAlgorithm =
    | CrdtAlgorithmStandard
    | CrdtAlgorithmOptionalValue
    | CrdtAlgorithmReferenceToObject
    | CrdtAlgorithmNotAvailable;

// #### Standard crdt algorithm interface ####

export abstract class CrdtAlgorithmStandard<
    T = string | boolean | number | unknown[] | Set<unknown>
> {
    abstract readonly id: string;
    readonly algoType = 'Standard';

    abstract initialDiff(obj: T): Transformation[];
    abstract diff(obj1: T, obj2: T): Transformation[];
    abstract merge(tree: ChildVersionTree<T, Transformation[]>): T;
}

export function isStandardCrdtAlgorithm<
    T extends string | boolean | number | unknown[] | Set<unknown> =
        | string
        | boolean
        | number
        | unknown[]
        | Set<unknown>
>(algo: CrdtAlgorithm): algo is CrdtAlgorithmStandard<T> {
    return algo.algoType === 'Standard';
}

// #### Object crdt algorithm interface ####

export abstract class CrdtAlgorithmOptionalValue {
    abstract readonly id: string;
    readonly algoType = 'OptionalValue';

    abstract initialDiff(obj: unknown, key?: string): Transformation[];
    abstract diff(obj1: unknown, obj2: unknown, key?: string): Transformation[];
    abstract merge(tree: ChildVersionTree<unknown, Transformation[]>): OptionalValueMergeResult;
}

export function isOptionalValueCrdtAlgorithm(
    algo: CrdtAlgorithm
): algo is CrdtAlgorithmOptionalValue {
    return algo.algoType === 'OptionalValue';
}

// #### ReferenceToObject crdt algorithm interface ####

export abstract class CrdtAlgorithmReferenceToObject {
    abstract readonly id: string;
    readonly algoType = 'ReferenceToObject';

    abstract initialDiff(obj: HashAndObject): Transformation[];
    abstract diff(obj1: HashAndObject, obj2: HashAndObject): Transformation[];
    abstract merge(
        tree: ChildVersionTree<SHA256Hash, Transformation[]>
    ): ReferenceToObjectMergeResult;
}

export function isReferenceToObjectCrdtAlgorithm(
    algo: CrdtAlgorithm
): algo is CrdtAlgorithmReferenceToObject {
    return algo.algoType === 'ReferenceToObject';
}

// #### Not available crdt algorithm interface ####

export class CrdtAlgorithmNotAvailable<T = string | boolean | number | unknown[] | Set<unknown>> {
    readonly id: string = 'NotAvailable';
    readonly algoType = 'NotAvailable';
}

export function isNotAvailableCrdtAlgorithm(
    algo: CrdtAlgorithm
): algo is CrdtAlgorithmNotAvailable {
    return algo.algoType === 'NotAvailable';
}

// #### Other ####

export interface Transformation {
    op: 'add' | 'remove' | 'set' | 'delete';
    key?: unknown;
    value?: unknown;
}

export type HashAndObject =
    | {
          hash: SHA256Hash;
          obj: OneObjectTypes;
      }
    | {
          hash: SHA256IdHash;
          obj: OneIdObjectTypes;
      };

export function isHashAndObject(hashAndObject: any): hashAndObject is HashAndObject {
    return (
        isObject(hashAndObject) &&
        isHash(hashAndObject.hash) &&
        isObject(hashAndObject.obj) &&
        typeof hashAndObject.obj.$type$ === 'string'
    );
}
