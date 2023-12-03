/**
 * These CRDT tests are intended to test the synchronous use cases.
 * e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 * @file
 */

import {expect} from 'chai';

import type {CrdtRecipe} from '../lib/crdt-recipes.js';
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import type {VersionNode} from '../lib/recipes.js';
import type {Recipe} from '../lib/recipes.js';
import {getObject} from '../lib/storage-unversioned-objects.js';
import {ensureRecipeObj} from '../lib/util/recipe-checks.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';

import * as StorageTestInit from './_helpers.js';

start({types: ['error', 'alert']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneSyncTest$OptionalUnversionedLvl1: OneSyncTest$OptionalUnversionedLvl1;
        OneSyncTest$OptionalUnversionedLvl2: OneSyncTest$OptionalUnversionedLvl2;
    }

    export interface OneCrdtObjectInterfaces {
        OneSyncTest$CRDTOptional: OneSyncTest$CRDTOptional;
        OneSyncTest$CRDTSimple: OneSyncTest$CRDTSimple;
        OneSyncTest$CRDTString: OneSyncTest$CRDTString;
        OneSyncTest$CRDTThrow: OneSyncTest$CRDTThrow;
        OneSyncTest$CRDTList: OneSyncTest$CRDTList;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneSyncTest$CRDTOptional: Pick<OneSyncTest$CRDTOptional, '$type$' | 'id'>;
        OneSyncTest$CRDTSimple: Pick<OneSyncTest$CRDTSimple, '$type$' | 'id'>;
        OneSyncTest$CRDTString: Pick<OneSyncTest$CRDTString, '$type$' | 'id'>;
        OneSyncTest$CRDTThrow: Pick<OneSyncTest$CRDTThrow, '$type$' | 'id'>;
        OneSyncTest$CRDTList: Pick<OneSyncTest$CRDTList, '$type$' | 'id'>;
    }
}

interface OneSyncTest$CRDTList {
    $type$: 'OneSyncTest$CRDTList';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    listNumApp: number[];
}

interface OneSyncTest$CRDTString {
    $type$: 'OneSyncTest$CRDTString';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    str: string;
}

interface OneSyncTest$CRDTThrow {
    $type$: 'OneSyncTest$CRDTThrow';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    listStrApp?: string[];
}

interface OneSyncTest$CRDTSimple {
    $type$: 'OneSyncTest$CRDTSimple';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
}

interface OneSyncTest$CRDTOptional {
    $type$: 'OneSyncTest$CRDTOptional';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    unversionedOptionalLvl1?: SHA256Hash<OneSyncTest$OptionalUnversionedLvl1>;
}

interface OneSyncTest$OptionalUnversionedLvl1 {
    $type$: 'OneSyncTest$OptionalUnversionedLvl1';
    listNumApp: number[];
    unversionedOptionalLvl2: SHA256Hash<OneSyncTest$OptionalUnversionedLvl2>;
}

interface OneSyncTest$OptionalUnversionedLvl2 {
    $type$: 'OneSyncTest$OptionalUnversionedLvl2';
    listNumApp: number[];
}

const OneSyncTest$CRDTListRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTList',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listNumApp',
            itemtype: {type: 'bag', item: {type: 'number'}}
        }
    ]
};

const OneSyncTest$CRDTSimpleRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTSimple',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'str',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'num',
            itemtype: {type: 'number'}
        },
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        },
        {
            itemprop: 'listStrApp',
            itemtype: {type: 'bag', item: {type: 'string'}}
        },
        {
            itemprop: 'listNumApp',
            itemtype: {type: 'bag', item: {type: 'number'}}
        }
    ]
};
const OneSyncTest$CRDTOptionalRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTOptional',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'unversionedOptionalLvl1',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneSyncTest$OptionalUnversionedLvl1'])
            },
            optional: true
        }
    ]
};

const OneSyncTest$CRDTStringRecipe: CrdtRecipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTString',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'str',
            itemtype: {type: 'string'}
        }
    ]
};

const OneSyncTest$OptionalUnversionedLvl1Recipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$OptionalUnversionedLvl1',
    rule: [
        {
            itemprop: 'unversionedOptionalLvl2',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneSyncTest$OptionalUnversionedLvl2'])
            }
        },
        {
            itemprop: 'listNumApp',
            itemtype: {type: 'bag', item: {type: 'number'}}
        }
    ]
};

const OneSyncTest$OptionalUnversionedLvl2Recipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$OptionalUnversionedLvl2',
    rule: [
        {
            itemprop: 'listNumApp',
            itemtype: {type: 'bag', item: {type: 'number'}}
        }
    ]
};

const CRDT_TEST_RECIPES: CrdtRecipe[] = [
    OneSyncTest$CRDTListRecipe,
    OneSyncTest$CRDTStringRecipe,
    OneSyncTest$CRDTSimpleRecipe,
    OneSyncTest$CRDTOptionalRecipe
];

const TEST_RECIPES: Recipe[] = [
    OneSyncTest$OptionalUnversionedLvl1Recipe,
    OneSyncTest$OptionalUnversionedLvl2Recipe
];

describe('CRDT instances up down test suite', () => {
    it('Should initialise instance a second time after closing the first', async () => {
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
        await closeAndDeleteCurrentInstance();
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
        await closeAndDeleteCurrentInstance();
    });

    it('should write the CRDT META recipes to disk', async () => {
        const instance = await StorageTestInit.init({
            initialRecipes: [...CRDT_TEST_RECIPES, ...TEST_RECIPES]
        });

        const recipes = await Promise.all(
            [...instance.recipe].map(async recipeHash =>
                ensureRecipeObj(await getObject(recipeHash))
            )
        );

        const CRDT_META_RECIPES_COUNT = CRDT_TEST_RECIPES.length;
        expect(recipes.length).to.equal(
            CRDT_TEST_RECIPES.length + CRDT_META_RECIPES_COUNT + TEST_RECIPES.length
        );

        await closeAndDeleteCurrentInstance();
    });
});
