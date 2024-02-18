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
        OneTest$CRDTOrRegister: OneTest$CRDTOrRegister;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTOrRegister: Pick<OneTest$CRDTOrRegister, '$type$' | 'id'>;
    }
}

interface OneTest$CRDTOrRegister {
    $type$: 'OneTest$CRDTOrRegister';
    id: string;
    value: boolean;
}

const OneTest$CRDTOrRegisterRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTOrRegister',
    crdtConfig: new Map([['value', 'ORRegister']]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'value',
            itemtype: {type: 'boolean'}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [OneTest$CRDTOrRegisterRecipe];

describe('CRDT ORRegister test.', () => {
    before(async () => {
        startLogger({types: ['error']});
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
    });

    after(async () => {
        await closeAndDeleteCurrentInstance();
        stopLogger();
    });

    it('Should store boolean values', async () => {
        const valueFalse: OneTest$CRDTOrRegister = {
            $type$: 'OneTest$CRDTOrRegister',
            id: 'test',
            value: false
        };

        const valueTrue: OneTest$CRDTOrRegister = {
            $type$: 'OneTest$CRDTOrRegister',
            id: 'test',
            value: true
        };

        const result1 = await storeVersionedObjectCRDT(valueFalse);
        const result2 = await storeVersionedObjectCRDT(valueTrue, result1.hash);
        const result3 = await storeVersionedObjectCRDT(valueFalse, result2.hash);
        const result4 = await storeVersionedObjectCRDT(valueTrue, result3.hash);

        expect(result1.obj.value).to.be.false;
        expect(result2.obj.value).to.be.true;
        expect(result3.obj.value).to.be.false;
        expect(result4.obj.value).to.be.true;
    });
});
