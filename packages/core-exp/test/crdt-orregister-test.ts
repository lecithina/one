import {expect} from 'chai';
import {start} from '../lib/logger';
import type {Recipe} from '../lib/recipes';
import type {CrdtRecipe} from '../lib/crdt-recipes';
import * as StorageTestInit from './_helpers';
import {initCrdtModules, storeVersionedObjectCRDT} from './_helpers-crdt';
import {closeAndDeleteCurrentInstance} from '../lib/instance';
/**
 *  These CRDT tests check that the CRDT recipe and metadata generation works as expected.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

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

// ---------------------- Tests ----------------------
describe('CRDT ORRegister test.', () => {
    before(async () => {
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
        await initCrdtModules();
    });

    after(closeAndDeleteCurrentInstance);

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
