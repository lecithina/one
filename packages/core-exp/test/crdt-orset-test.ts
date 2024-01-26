/**
 * These CRDT tests check that the CRDT recipe and metadata generation works as expected.
 * @file
 */

import {expect} from 'chai';

import type {CrdtRecipe} from '../lib/crdt-recipes.js';
import {storeVersionedObjectCRDT} from '../lib/crdt.js';
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {startLogger, stopLogger} from '../lib/logger.js';
import type {Recipe} from '../lib/recipes.js';

import * as StorageTestInit from './_helpers.js';

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTOrSet: OneTest$CRDTOrSet;
        OneTest$CRDTOrSetForArrays: OneTest$CRDTOrSetForArrays;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTOrSet: Pick<OneTest$CRDTOrSet, '$type$' | 'id'>;
        OneTest$CRDTOrSetForArrays: Pick<OneTest$CRDTOrSetForArrays, '$type$' | 'id'>;
    }
}

interface OneTest$CRDTOrSet {
    $type$: 'OneTest$CRDTOrSet';
    id: string;
    setStrOne: Set<string>;
}

const OneTest$CRDTOrSetRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTOrSet',
    crdtConfig: new Map([['setStrOne', 'ORSet']]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'setStrOne',
            itemtype: {type: 'set', item: {type: 'string'}}
        }
    ]
};

interface OneTest$CRDTOrSetForArrays {
    $type$: 'OneTest$CRDTOrSetForArrays';
    id: string;
    arrayStrOne: string[];
}

const OneTest$CRDTOrSetForArraysRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTOrSetForArrays',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'arrayStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [OneTest$CRDTOrSetRecipe, OneTest$CRDTOrSetForArraysRecipe];

describe('CRDT ORSet test.', () => {
    before(async () => {
        startLogger({types: ['error']});
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
    });

    after(async () => {
        await closeAndDeleteCurrentInstance();
        stopLogger();
    });

    it('Should store a recipe with itemtype set.', async () => {
        const crdtOrSetArray: OneTest$CRDTOrSetForArrays = {
            $type$: 'OneTest$CRDTOrSetForArrays',
            id: 'merge_crdt',
            arrayStrOne: ['a', 'b']
        };

        const resultOrSetForArrays = await storeVersionedObjectCRDT(crdtOrSetArray);
        expect(Array.isArray(resultOrSetForArrays.obj.arrayStrOne)).to.be.true;

        const crdtOrSet: OneTest$CRDTOrSet = {
            $type$: 'OneTest$CRDTOrSet',
            id: 'merge_crdt',
            setStrOne: new Set(['a', 'b'])
        };

        const resultOrSet = await storeVersionedObjectCRDT(crdtOrSet);
        expect(resultOrSet.obj.setStrOne instanceof Set).to.be.true;
    });
});
