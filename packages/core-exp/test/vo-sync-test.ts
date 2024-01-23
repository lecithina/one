/* eslint-disable no-console */
/**
 * These CRDT tests are intended to test the synchronous use cases.
 * e.g. Some UI client fetches a CRDT object from the db and the performs multiple update calls.
 * @file
 */
import {closeAndDeleteCurrentInstance} from '../lib/instance.js';
import {start} from '../lib/logger.js';
import {getCurrentVersionHead, storeNewVersion} from '../lib/newStorage.js';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {mergeObjects} from '../lib/util/mergeObjects.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';
import type {Recipe, VersionNode} from '../lib/recipes.js';
import {getChild, VersionTree} from '../lib/util/VersionTree.js';

import * as StorageTestInit from './_helpers.js';

start({types: ['log', 'debug', 'error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {}

    export interface OneVersionedObjectInterfaces {
        Test$Optional: Test$Optional;
    }

    export interface OneIdObjectInterfaces {
        Test$Optional: Pick<Test$Optional, '$type$' | 'id'>;
    }
}

interface Test$Optional {
    $type$: 'Test$Optional';
    $versionHash$?: SHA256Hash<VersionNode>;
    id: string;
    value?: string;
}

const Test$OptionalRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Test$Optional',
    rule: [
        {
            itemprop: 'id',
            isId: true
        },
        {
            itemprop: 'value',
            optional: true
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [Test$OptionalRecipe];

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
        const o1 = await storeNewVersion({
            $type$: 'Test$Optional',
            id: 'id',
            value: 'abcd'
        });

        const o2 = await storeNewVersion({
            $type$: 'Test$Optional',
            id: 'id',
            value: 'abcdefg'
        });

        console.log('#### CALL MERGE ITERATOR ####');

        const mergedObj = await mergeObjects(o1.obj.node, o2.obj.node, 'Test$Optional');

        console.log('MERGED OBJECT', mergedObj);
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

        console.log('CHILD', await getChild(o1_v.obj, 'unversionedOptionalLvl1', true));
    });

    it.only('Person test', async () => {
        async function dumpTree(): Promise<void> {
            const vhResult = await getCurrentVersionHead(r1.obj.idHash);
            const tree = await VersionTree.constructCompleteVersionTree(vhResult.obj.node);
            // const tree2 = await tree.createTreeForSubPath('name#Register');

            console.log('');
            console.log('TREE');
            /* console.log('first', tree.firstMergeNode.hash);
            console.log('second', tree.secondMergeNode.hash);*/
            console.log(tree.getStringRepresentation());

            for (const node of tree.allNodes) {
                console.log(node.depth, node.type === 'empty' ? 'empty' : node.hash, node.type);
            }
        }

        const r1 = await storeNewVersion({
            $type$: 'Person',
            email: 'e@e',
            name: 'Erik H'
        });

        await dumpTree();

        await storeNewVersion({
            $type$: 'Person',
            $versionHash$: r1.obj.node,
            email: 'e@e',
            name: 'Erik Hohoho'
        });
        await dumpTree();

        await storeNewVersion({
            $type$: 'Person',
            email: 'e@e',
            name: 'Erik Zhou'
        });

        await dumpTree();

        const r2 = await storeNewVersion({
            $type$: 'Person',
            email: 'e@e',
            name: 'Erik H'
        });

        await dumpTree();

        await storeNewVersion({
            $type$: 'Person',
            $versionHash$: r2.obj.node,
            email: 'e@e',
            name: 'Erik Hohoho'
        });
        await dumpTree();

        await storeNewVersion({
            $type$: 'Person',
            email: 'e@e',
            name: 'Erik Zhou'
        });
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
