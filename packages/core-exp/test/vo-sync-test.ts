/**
 * These CRDT tests are intended to test the synchronous use cases.
 * e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 * @file
 */
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {iterateRecipeAndObjMerge} from '../lib/recipeMergeIterator.js';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks.js';
import type {Recipe, VersionNode, BLOB, CLOB, OneObjectTypes} from '../lib/recipes.js';
import {iterateRecipeAndObj} from '../lib/recipeIterator.js';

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

export type MapKeyType<M extends Map<any, any>> = M extends Map<infer K, any> ? K : never;
export type MapValueType<M extends Map<any, any>> = M extends Map<any, infer V> ? V : never;

/**
 * This function returns a map entry or v that is added to the map.
 *
 * @param map
 * @param k
 * @param v
 */
export function getOrCreate<M extends Map<any, any>>(
    map: M,
    k: MapKeyType<M>,
    v: MapValueType<M> | (() => MapValueType<M>)
): MapValueType<M> {
    const value = map.get(k);

    if (value === undefined) {
        const newValue = typeof v === 'function' ? (v as () => MapValueType<M>)() : v;
        map.set(k, newValue);
        return newValue;
    } else {
        return value;
    }
}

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
        const o1 = o1_v.obj;

        const o2_l2 = await storeUnversionedObject({
            $type$: 'OneSyncTest$OptionalUnversionedLvl2',
            listNumApp: []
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
        const o2 = o2_v.obj;

        console.log('#### CALL MERGE ITERATOR ####');

        const x = await iterateRecipeAndObjMerge(o1_v.obj, {
            async optionalProperty(
                value: unknown,
                path: string,
                tree: number
            ): Promise<{clearValue: boolean; newTree: number}> {
                return {
                    clearValue: true,
                    newTree: 0
                };
            }
        });

        console.log(o1_v);
        console.log(x);

        console.log('#### CALL DIFF ITERATOR ####');

        const diffMap = new Map<string, string[]>();

        function appendDiff(k: string, v: string): void {
            getOrCreate(diffMap, k, []).push(v);
        }

        await iterateRecipeAndObj([o1, o2], {
            objectProperty(values: unknown[], path: string, propertyName: string): void {
                console.log(path, 'value objectProperty', values, propertyName);

                if (values[0] === undefined && values[1] !== undefined) {
                    appendDiff(path, `objectProperty add ${propertyName}`);
                }

                if (values[0] !== undefined && values[1] === undefined) {
                    appendDiff(path, `objectProperty remove ${propertyName}`);
                }
            },
            string(values: string[], path: string): void {
                console.log(path, 'value string', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `string replace ${values[0]} with ${values[1]}`);
                }
            },
            integer(values: number[], path: string): void {
                console.log(path, 'value integer', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `integer replace ${values[0]} with ${values[1]}`);
                }
            },
            number(values: number[], path: string): void {
                console.log(path, 'value number', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `number replace ${values[0]} with ${values[1]}`);
                }
            },
            boolean(values: boolean[], path: string): void {
                console.log(path, 'value boolean', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `boolean replace ${values[0]} with ${values[1]}`);
                }
            },
            referenceToObj(values: SHA256Hash[], path: string, objs: OneObjectTypes[]): void {
                console.log(path, 'value referenceToObj', values, objs);

                if (objs[0].$type$ !== objs[1].$type$) {
                    appendDiff(
                        path,
                        `referenceToObj replace object of type ${objs[0].$type$} with object of type ${objs[1].$type$}`
                    );
                }
            },
            referenceToId(values: SHA256IdHash[], path: string): void {
                console.log(path, 'value referenceToId', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `referenceToId replace ${values[0]} with ${values[1]}`);
                }
            },
            referenceToClob(values: Array<SHA256Hash<CLOB>>, path: string): void {
                console.log(path, 'value referenceToClob', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `referenceToClob replace ${values[0]} with ${values[1]}`);
                }
            },
            referenceToBlob(values: Array<SHA256Hash<BLOB>>, path: string): void {
                console.log(path, 'value referenceToBlob', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `referenceToBlob replace ${values[0]} with ${values[1]}`);
                }
            },
            map(values: Array<Map<string, unknown>>, path: string): void {
                console.log(path, 'value map', values);

                const [map1, map2] = values;

                for (const [k1] of map1) {
                    const v2 = map2.get(k1);

                    if (v2 === undefined) {
                        appendDiff(path, `map remove ${k1}`);
                    }
                }

                for (const [k2] of map2) {
                    const v1 = map1.get(k2);

                    if (v1 === undefined) {
                        appendDiff(path, `map add ${k2}`);
                    }
                }
            },
            bag(values: unknown[][], path: string): void {
                console.log(path, 'value bag', values);

                const [set1, set2] = values.map(v => new Set(v));

                for (const k1 of set1) {
                    if (!set2.has(k1)) {
                        appendDiff(path, `bag remove ${k1}`);
                    }
                }

                for (const k2 of set2) {
                    if (!set1.has(k2)) {
                        appendDiff(path, `bag add ${k2}`);
                    }
                }
            },
            array(values: unknown[][], path: string): void {
                console.log(path, 'value array', values);

                const [set1, set2] = values.map(v => new Set(v));

                for (const k1 of set1) {
                    if (!set2.has(k1)) {
                        appendDiff(path, `array remove ${k1}`);
                    }
                }

                for (const k2 of set2) {
                    if (!set1.has(k2)) {
                        appendDiff(path, `array add ${k2}`);
                    }
                }
            },
            set(values: Array<Set<unknown>>, path: string): void {
                console.log(path, 'value set', values);

                const [set1, set2] = values;

                for (const k1 of set1) {
                    if (!set2.has(k1)) {
                        appendDiff(path, `set remove ${k1}`);
                    }
                }

                for (const k2 of set2) {
                    if (!set1.has(k2)) {
                        appendDiff(path, `set add ${k2}`);
                    }
                }
            },
            object(values: OneObjectTypes[], path: string): void {
                console.log(path, 'value object', values);
            },
            stringifiable(values: string[], path: string): void {
                console.log(path, 'value stringifiable', values);

                if (values[0] !== values[1]) {
                    appendDiff(path, `stringifiable replace ${values[0]} with ${values[1]}`);
                }
            }
        });

        console.log('#### DIFF RESULT ####');

        for (const [k, v] of diffMap) {
            console.log(k, v);
        }
    });
});
