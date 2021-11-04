import {expect} from 'chai';
import {start} from '../lib/logger';
import type {SHA256Hash} from '../lib/util/type-checks';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';

import type {Recipe} from '../lib/recipes';
import {generateCrdtMetaRecipe} from '../lib/crdt-recipes';
import {getCrdtMetaObject} from '../lib/crdt';
import {resolveRuleInheritance} from '../lib/object-recipes';
import * as StorageTestInit from './_helpers';
import {initCrdtModules, storeVersionedObjectCRDT} from './_helpers-crdt';
import {registerRecipes} from '../lib/instance';
/**
 *  These CRDT tests check that the CRDT recipe and metadata CRDTRuleInheritance works as expected.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$CRDTRuleInheritanceUnversionedLevel1: OneTest$CRDTRuleInheritanceUnversionedLevel1;
    }

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTRuleInheritanceRecursive: OneTest$CRDTRuleInheritanceRecursive;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTRuleInheritanceRecursive: Pick<
            OneTest$CRDTRuleInheritanceRecursive,
            '$type$' | 'id'
        >;
    }
}

interface OneTest$CRDTRuleInheritanceRecursive {
    $type$: 'OneTest$CRDTRuleInheritanceRecursive';
    id: string;
    listNumApp: number[];
    unversionedLvl1: SHA256Hash<OneTest$CRDTRuleInheritanceUnversionedLevel1>;
}

const OneTest$CRDTRuleInheritanceRecursiveRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTRuleInheritanceRecursive',
    crdtConfig: new Map([['unversionedLvl1.listStrOne', 'LWWSet']]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listNumApp',
            itemtype: {type: 'array', item: {type: 'number'}}
        },
        {
            itemprop: 'unversionedLvl1',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneTest$CRDTRuleInheritanceUnversionedLevel1'])
            }
        }
    ]
};

interface OneTest$CRDTRuleInheritanceUnversionedLevel1 {
    $type$: 'OneTest$CRDTRuleInheritanceUnversionedLevel1';
    listStrOne: string[];
    listStrApp: string[];
}

const OneTest$CRDTRuleInheritanceUnversionedLevel1Recipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTRuleInheritanceUnversionedLevel1',
    rule: [
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        },
        {
            itemprop: 'listStrApp',
            itemtype: {type: 'bag', item: {type: 'string'}}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [
    OneTest$CRDTRuleInheritanceRecursiveRecipe,
    OneTest$CRDTRuleInheritanceUnversionedLevel1Recipe
];

// ---------------------- Tests ----------------------
describe('CRDT check if the metadata CRDTRuleInheritance works.', () => {
    before(async () => {
        await StorageTestInit.init();
        await initCrdtModules();
        await registerRecipes(CRDT_TEST_RECIPES);
    });
    after(() => StorageTestInit.deleteTestDB());

    it('should generate the right rule inheritance', async () => {
        const generatedCrdtMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneTest$CRDTRuleInheritanceRecursiveRecipe,
            'OneTest$CRDTRuleInheritanceRecursiveCrdtMeta'
        );

        /*console.log(
            'OneTest$CRDTRuleInheritanceRecursiveRecipe',
            OneTest$CRDTRuldeInheritanceRecursiveRecipe
        );
        console.log('OneTest$CRDTRuleInheritanceRecursiveCrdtMetaRecipe', generatedCrdtMetaRecipe);*/
        const unversionedLvl1V1 = {
            $type$: 'OneTest$CRDTRuleInheritanceUnversionedLevel1',

            listStrOne: ['11', '22', '33'],
            listStrApp: ['aa', 'bb', 'cc']
        };

        const u1 = await storeUnversionedObject(unversionedLvl1V1);
        const crdtV1 = {
            $type$: 'OneTest$CRDTRuleInheritanceRecursive',
            id: 'store_three_versions',
            listNumApp: [1, 2],
            unversionedLvl1: u1.hash
        };
        const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);
        console.log(crdtV1Result);
        const meta = await getCrdtMetaObject(
            crdtV1Result.hash,
            'OneTest$CRDTRuleInheritanceRecursive'
        );
        console.log(meta);
        const ob = {
            itemprop: 'something',
            inheritFrom: 'OneTest$CRDTRuleInheritanceRecursive.listNumApp.itemtype.item'
        };
        const res = resolveRuleInheritance(ob);
        console.log(res);
    });
});
