/**
 * These CRDT tests are intended to test the synchronous use cases.
 * e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 * @file
 */
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {iterateRecipeValue} from '../lib/recipeIterator.js';
import type {Recipe} from '../lib/recipes.js';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';

import * as StorageTestInit from './_helpers.js';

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

/* const OneSyncTest$CRDTThrowRecipe: CrdtRecipe = {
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
};*/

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

describe('CRDT sychronous test suite', () => {
    before(async () => {
        await StorageTestInit.init({initialRecipes: CRDT_TEST_RECIPES});
    });

    after(closeAndDeleteCurrentInstance);

    it('Initial test', async () => {
        const o1_l2 = await storeUnversionedObject({
            $type$: 'OneSyncTest$OptionalUnversionedLvl2',
            listNumApp: [1, 2]
        });

        const o1_l1 = await storeUnversionedObject({
            $type$: 'OneSyncTest$OptionalUnversionedLvl1',
            unversionedOptionalLvl2: o1_l2.hash,
            listNumApp: [1, 2]
        });

        const o1_v = await storeVersionedObject({
            $type$: 'OneSyncTest$CRDTOptional',
            id: '2',
            unversionedOptionalLvl1: o1_l1.hash
        });

        const o1_hash = o1_v.hash;

        const o2_l2 = await storeUnversionedObject({
            $type$: 'OneSyncTest$OptionalUnversionedLvl2',
            listNumApp: [1, 2]
        });

        const o2_l1 = await storeUnversionedObject({
            $type$: 'OneSyncTest$OptionalUnversionedLvl1',
            unversionedOptionalLvl2: o2_l2.hash,
            listNumApp: [1, 2, 3, 4]
        });

        const o2_v = await storeVersionedObject({
            $type$: 'OneSyncTest$CRDTOptional',
            id: '1',
            unversionedOptionalLvl1: o2_l1.hash
        });

        const o2_hash = o2_v.hash;

        await iterateRecipeValue(
            {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneSyncTest$CRDTOptional'])
            },
            'root',
            [o1_hash, o2_hash],
            (path, data) => {
                console.log(path, data.type, data.values);
            }
        );
    });
});
