import {expect} from 'chai';
import {start} from '../lib/logger';
import type {Recipe} from '../lib/recipes';
import {storeUnversionedObject, getObjectWithType} from '../lib/storage-unversioned-objects';
import * as StorageTestInit from './_helpers';
import {initCrdtModules, storeVersionedObjectCRDT} from './_helpers-crdt';
import {getObjectByIdObj} from '../lib/storage';
import {registerRecipes} from '../lib/instance';
/**
 *  These CRDT tests check that the CRDT recipe and metadata generation works as expected.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTOrSet: OneTest$CRDTOrSet;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTOrSet: Pick<OneTest$CRDTOrSet, '$type$' | 'id'>;
    }
}

interface OneTest$CRDTOrSet {
    $type$: 'OneTest$CRDTOrSet';
    id: string;
    listStrOne: Set<string>;
}

const OneTest$CRDTOrSetRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTOrSet',
    crdtConfig: new Map([['listStrOne', 'LWWSet']]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'set', item: {type: 'string'}}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [OneTest$CRDTOrSetRecipe];

// ---------------------- Tests ----------------------
describe('CRDT ORSet test.', () => {
    before(async () => {
        await StorageTestInit.init();
        await initCrdtModules();
        await registerRecipes(CRDT_TEST_RECIPES);
    });
    after(() => StorageTestInit.deleteTestDB());

    it('Should store a recipe with itemtype set.', async () => {
        const crdtOrSet: OneTest$CRDTOrSet = {
            $type$: 'OneTest$CRDTOrSet',
            id: 'merge_crdt',
            listStrOne: new Set(['a', 'b'])
        };

        const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtOrSet);
        console.log(storeCrdtV1Result);
    });
});
