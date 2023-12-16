import type {OneObjectTypes} from '../recipes.js';
import type {ChildVersionTree} from '../util/VersionTree.js';
import {isObject} from '../util/type-checks-basic.js';
import {isHash} from '../util/type-checks.js';
import type {SHA256Hash} from '../util/type-checks.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

interface HashAndObject {
    hash: SHA256Hash;
    obj: OneObjectTypes;
}

function isHashAndObject(hashAndObject: any): hashAndObject is HashAndObject {
    console.log('HashAndObj', hashAndObject);
    return (
        isObject(hashAndObject) &&
        isHash(hashAndObject.hash) &&
        isObject(hashAndObject.obj) &&
        typeof hashAndObject.obj.$type$ === 'string'
    );
}

export class CrdtReferenceToObj implements CrdtAlgorithm {
    readonly id: string = 'ReferenceToObj';

    initialDiff(hashAndObj: unknown): Transformation[] {
        if (!isHashAndObject(hashAndObj)) {
            throw new Error('Passed hashAndObj is not of type HashAndObject');
        }

        return [
            {
                op: 'set',
                value: hashAndObj.hash
            }
        ];
    }

    diff(hashAndObj1: unknown, hashAndObj2: unknown): Transformation[] {
        if (!isHashAndObject(hashAndObj1)) {
            throw new Error('Passed hashAndObj1 is not of type HashAndObject');
        }

        if (!isHashAndObject(hashAndObj2)) {
            throw new Error('Passed hashAndObj2 is not of type HashAndObject');
        }

        return hashAndObj1.obj.$type$ === hashAndObj2.obj.$type$
            ? []
            : [
                  {
                      op: 'set',
                      value: hashAndObj2.hash
                  }
              ];
    }

    merge(tree: ChildVersionTree<unknown, Transformation[]>): unknown {
        console.log('REFOBJ MERGE', tree.firstMergeNode.data);
        return {
            action: 'setValue',
            value: tree.firstMergeNode.data
        };
    }
}
