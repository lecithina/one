import type {BLOB, CLOB, OneObjectTypeNames, ValueType} from '../recipes.js';
import type {OneIdObjectTypes, OneObjectTypes} from '../recipes.js';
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

export type OneDataTypes =
    | string
    | boolean
    | number
    | unknown[]
    | Set<unknown>
    | Map<string, unknown>
    | Record<string, unknown>
    | SHA256Hash<BLOB | CLOB | OneObjectTypes>
    | SHA256IdHash;

export abstract class CrdtAlgorithmStandard<T extends OneDataTypes = OneDataTypes> {
    abstract readonly id: string;
    readonly algoType = 'Standard';

    abstract initialDiff(obj: T, valueType: ValueType): Transformation[];
    abstract diff(obj1: T, obj2: T, valueType: ValueType): Transformation[];
    abstract merge(tree: ChildVersionTree<T, Transformation[]>, valueType: ValueType): T;
}

export function isStandardCrdtAlgorithm<T extends OneDataTypes = OneDataTypes>(
    algo: CrdtAlgorithm
): algo is CrdtAlgorithmStandard<T> {
    return algo.algoType === 'Standard';
}

// #### Object crdt algorithm interface ####

export type OptionalValueMergeResult =
    | {action: 'set'; value: unknown}
    | {action: 'delete'}
    | {action: 'iterate'; tree: VersionTree};

export abstract class CrdtAlgorithmOptionalValue {
    abstract readonly id: string;
    readonly algoType = 'OptionalValue';

    abstract initialDiff(obj: unknown): Transformation[];
    abstract diff(obj1: unknown, obj2: unknown): Transformation[];
    abstract merge(tree: ChildVersionTree<unknown, Transformation[]>): OptionalValueMergeResult;
}

export function isOptionalValueCrdtAlgorithm(
    algo: CrdtAlgorithm
): algo is CrdtAlgorithmOptionalValue {
    return algo.algoType === 'OptionalValue';
}

// #### ReferenceToObject crdt algorithm interface ####

export type ReferenceToObjectMergeResult =
    | {action: 'set'; value: SHA256Hash}
    | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames};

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

export class CrdtAlgorithmNotAvailable {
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
    key?: string;
    value?: string;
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
