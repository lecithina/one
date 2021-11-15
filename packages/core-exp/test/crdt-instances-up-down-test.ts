import {expect} from 'chai';
import {start} from '../lib/logger';
import {getObjectByIdObj} from '../lib/storage';
import {storeUnversionedObject, getObjectWithType} from '../lib/storage-unversioned-objects';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {Recipe, CRDTMetaData} from '../lib/recipes';
import {generateCrdtMetaRecipe} from '../lib/crdt-recipes';
import {storeVersionedObjectOmitVersionmap} from '../lib/storage-versioned-objects';
import * as StorageTestInit from './_helpers';
import {
    initCrdtModules,
    storeVersionedObjectCRDT,
    storeVersionedObjectCRDTMergeOnly
} from './_helpers-crdt';
import {registerRecipes} from '../lib/instance';

/**
 *  These CRDT tests are intended to test the synchronous use cases.
 *  e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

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
    id: string;
    listNumApp: number[];
}

interface OneSyncTest$CRDTString {
    $type$: 'OneSyncTest$CRDTString';
    id: string;
    str: string;
}

interface OneSyncTest$CRDTThrow {
    $type$: 'OneSyncTest$CRDTThrow';
    id: string;
    listStrApp?: string[];
}

interface OneSyncTest$CRDTSimple {
    $type$: 'OneSyncTest$CRDTSimple';
    id: string;
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
}

interface OneSyncTest$CRDTOptional {
    $type$: 'OneSyncTest$CRDTOptional';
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

const OneSyncTest$CRDTThrowRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTThrow',
    crdtConfig: new Map(),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listStrApp',
            itemtype: {type: 'bag', item: {type: 'string'}},
            optional: true
        }
    ]
};

const OneSyncTest$CRDTListRecipe: Recipe = {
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

const OneSyncTest$CRDTSimpleRecipe: Recipe = {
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
const OneSyncTest$CRDTOptionalRecipe: Recipe = {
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

const OneSyncTest$CRDTStringRecipe: Recipe = {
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

const CRDT_TEST_RECIPES: Recipe[] = [
    OneSyncTest$CRDTListRecipe,
    OneSyncTest$CRDTStringRecipe,
    OneSyncTest$CRDTSimpleRecipe,
    OneSyncTest$CRDTOptionalRecipe,
    OneSyncTest$OptionalUnversionedLvl1Recipe,
    OneSyncTest$OptionalUnversionedLvl2Recipe
];

// ---------------------- Tests ----------------------
describe('CRDT instances up down test suite', () => {
    it('Should initialise instance a second time after closing the first', async () => {
        console.log(1);
        await StorageTestInit.init();
        await initCrdtModules();
        await registerRecipes(CRDT_TEST_RECIPES);
        console.log(2);
        await StorageTestInit.deleteTestDB();
        console.log(3);
        await StorageTestInit.init();
        await initCrdtModules();
        await registerRecipes(CRDT_TEST_RECIPES);
        console.log(4);
    });
});
