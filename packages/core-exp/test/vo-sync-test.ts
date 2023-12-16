/* eslint-disable no-console */
/**
 * These CRDT tests are intended to test the synchronous use cases.
 * e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 * @file
 */
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {storeNewVersion} from '../lib/newStorage.js';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {mergeObjects} from '../lib/util/mergeObjects.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';
import type {Recipe, VersionNode} from '../lib/recipes.js';
import {diffObjects} from '../lib/util/diffObjects.js';
import {getChild} from '../lib/util/VersionTree.js';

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

        const o1_vh = await storeNewVersion(o1_v.obj);

        // const o1_hash = o1_v.hash;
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

        const o2_vh = await storeNewVersion(o2_v.obj);

        // const o2_hash = o2_v.hash;
        const o2 = o2_v.obj;

        console.log('#### CALL MERGE ITERATOR ####');

        const mergedObj = await mergeObjects(
            o1_vh.obj.node,
            o2_vh.obj.node,
            'OneSyncTest$CRDTOptional'
        );

        console.log('MERGED OBJECT', mergedObj);

        console.log('#### CALL DIFF ITERATOR ####');

        const diffMap = await diffObjects(o1, o2);

        console.log('#### DIFF RESULT ####');

        for (const [k, v] of diffMap) {
            console.log(k);

            for (const t of v) {
                // eslint-disable-next-line @typescript-eslint/no-base-to-string
                console.log(`  ${t.op}${t.key ? ' ' + t.key : ''} ${t.value}`);
            }
        }
    });

    it.skip('Get Child Test', async () => {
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

        const o1_vh = await storeNewVersion(o1_v.obj);

        console.log(o1_vh);

        console.log(
            'CHILD',
            await getChild(o1_v.obj, 'unversionedOptionalLvl1.unversionedOptionalLvl2.listNumApp')
        );
    });
});

/*
const x = await iterateObjectsMerge(
    'OneSyncTest$CRDTOptional',
    {} as unknown as VersionTree,
    {
        string(args): string {
            return args.tree.firstMergeNode.data;
        },
        integer(args): number {
            return args.tree.firstMergeNode.data;
        },
        number(args): number {
            return args.tree.firstMergeNode.data;
        },
        boolean(args): boolean {
            return args.tree.firstMergeNode.data;
        },
        referenceToObj(
            args
        ):
            | {action: 'setValue'; value: SHA256Hash}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            return {
                action: 'setValue',
                value: args.tree.firstMergeNode.data
            };
        },
        referenceToId(args): SHA256IdHash {
            return args.tree.firstMergeNode.data;
        },
        referenceToClob(args): SHA256Hash<CLOB> {
            return args.tree.firstMergeNode.data;
        },
        referenceToBlob(args): SHA256Hash<BLOB> {
            return args.tree.firstMergeNode.data;
        },
        mapEntry(
            args
        ):
            | {action: 'setValue'; value: unknown}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            return {
                action: 'setValue',
                value: args.tree.firstMergeNode.data
            };
        },
        bag(args): unknown[] {
            return args.tree.firstMergeNode.data;
        },
        array(args): unknown[] {
            return args.tree.firstMergeNode.data;
        },
        set(args): Set<unknown> {
            return args.tree.firstMergeNode.data;
        },
        objectProperty(
            args
        ):
            | {action: 'setValue'; value: unknown}
            | {action: 'iterate'; tree: VersionTree; type: OneObjectTypeNames} {
            return {
                action: 'setValue',
                value: args.tree.firstMergeNode.data
            };
        },
        stringifiable(args): string {
            return args.tree.firstMergeNode.data;
        }
    }
);

console.log(x);

*/
