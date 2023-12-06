import type {CrdtAlgorithm, Transformation} from './CrdtAlgorithm.js';
import {CrdtSet} from './CrdtSet.js';

export class CrdtBag extends CrdtSet {
    readonly id: string = 'Bag';

    diff(bag1: unknown, bag2: unknown): Transformation[] {
        if (!Array.isArray(bag1)) {
            throw new Error('Passed bag1 is not an array');
        }

        if (!Array.isArray(bag2)) {
            throw new Error('Passed bag2 is not an array');
        }

        return super.diff(new Set(bag1), new Set(bag2));
    }
}
