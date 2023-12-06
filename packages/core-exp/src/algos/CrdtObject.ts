import {isObject} from '../util/type-checks-basic.js';
import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';

export class CrdtObject implements CrdtAlgorithm {
    readonly id: string = 'ObjectProperty';

    diff(property1: unknown, property2: unknown): Transformation[] {
        if (property1 === undefined && property2 !== undefined) {
            return [{op: 'set', value: property2}];
        }

        if (property1 !== undefined && property2 === undefined) {
            return [{op: 'delete'}];
        }

        return [];
    }
}
