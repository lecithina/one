import {expect} from 'chai';
import {start} from '../lib/logger';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createSingleObjectThroughPurePlan, getObjectByIdObj, VERSION_UPDATES} from '../lib/storage';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {OneCrdtObjectTypes, Recipe, CRDTMetaData} from '../lib/recipes';
import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import {generateCrdtRecipe} from '../lib/crdt-recipes';
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import * as StorageTestInit from './_helpers';

/**
 *  These CRDT tests are intended to test the asynchronous use cases.
 *  e.g.: When to use the instances modify the same CRDT object, the first one writes the
 *  update, but the second one will come later and will have the base-hash reference to the
 *  first version of the object.
 *
 *  If a CRDT metadata comes from another instance and that instance did updates on an older
 *  version, the merge shouldn't delete elements which were unknown to it.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTSimple: OneTest$CRDTSimple;
        OneTest$CRDTList: OneTest$CRDTList;
        OneTest$CRDTObjectList: OneTest$CRDTObjectList;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTSimple: Pick<OneTest$CRDTSimple, '$type$' | 'id'>;
        OneTest$CRDTList: Pick<OneTest$CRDTList, '$type$' | 'id'>;
        OneTest$CRDTObjectList: Pick<OneTest$CRDTObjectList, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTSimpleMeta: OneTest$CRDTSimpleMeta;
        OneTest$CRDTListMeta: OneTest$CRDTListMeta;
        OneTest$CRDTObjectListMeta: OneTest$CRDTObjectListMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTSimple: OneTest$CRDTSimpleMeta;
        OneTest$CRDTList: OneTest$CRDTListMeta;
        OneTest$CRDTObjectList: OneTest$CRDTObjectListMeta;
    }
}

interface OneTest$CRDTObjectList {
    $type$: 'OneTest$CRDTObjectList';
    id: string;
    objectList: Array<{str: string; num: number}>;
}

interface OneTest$CRDTList {
    $type$: 'OneTest$CRDTList';
    id: string;
    listNumApp: number[];
}

interface OneTest$CRDTSimple {
    $type$: 'OneTest$CRDTSimple';
    id: string;
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
}

interface OneTest$CRDTSimpleMeta extends CRDTMetaData<OneTest$CRDTSimple> {
    $type$: 'OneTest$CRDTSimpleMeta';
}

interface OneTest$CRDTListMeta extends CRDTMetaData<OneTest$CRDTList> {
    $type$: 'OneTest$CRDTListMeta';
}

interface OneTest$CRDTObjectListMeta extends CRDTMetaData<OneTest$CRDTObjectList> {
    $type$: 'OneTest$CRDTObjectListMeta';
}

const OneTest$CRDTObjectListRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTObjectList',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string'},
            isId: true
        },

        {
            itemprop: 'objectList',
            type: {
                type: 'bag',
                item: {
                    type: 'object',
                    object: [
                        {itemprop: 'str', type: {type: 'string'}},
                        {itemprop: 'num', type: {type: 'number'}}
                    ]
                }
            }
        }
    ]
};

const OneTest$CRDTListRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTList',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listNumApp',
            type: {
                type: 'bag',
                item: {
                    type: 'number'
                }
            }
        }
    ]
};

const OneTest$CRDTSimpleRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTSimple',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'str',
            type: {type: 'string'}
        },
        {
            itemprop: 'num',
            type: {type: 'number'}
        },
        {
            itemprop: 'listStrOne',
            type: {type: 'array', item: {type: 'string'}}
        },
        {
            itemprop: 'listStrApp',
            type: {type: 'bag', item: {type: 'string'}}
        },
        {
            itemprop: 'listNumApp',
            type: {type: 'bag', item: {type: 'number'}}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [
    OneTest$CRDTSimpleRecipe,
    OneTest$CRDTListRecipe,
    OneTest$CRDTObjectListRecipe
];

// ---------------------- Plans ----------------------
/**
 * This is the plan that is used to write CRDTObjects
 *
 * It is stringified and then added as module to the instance.
 *
 * @param {WriteStorageApi} WriteStorage
 * @param {OneCrdtObjectTypes} obj
 * @param {SHA256Hash<OneCrdtObjectTypes>} objBase
 * @returns {Promise<OneCrdtTypes>}
 */
async function writeCRDTObject(
    WriteStorage: WriteStorageApi,
    obj: OneCrdtObjectTypes,
    objBase?: SHA256Hash<OneCrdtObjectTypes>
): Promise<VersionedObjectResult<OneCrdtObjectTypes>> {
    return WriteStorage.storeVersionedObjectCRDT(obj, objBase);
}

/**
 * This is the plan that is used to write CRDTObjects with the API used by chums.
 *
 * It is stringified and then added as module to the instance.
 *
 * @param {WriteStorageApi} WriteStorage
 * @param {OneCrdtObjectTypes} obj
 * @returns {Promise<OneCrdtTypes>}
 */
async function writeCRDTObjectMergeOnly(
    WriteStorage: WriteStorageApi,
    obj: CRDTMetaData<OneCrdtObjectTypes>
): Promise<VersionedObjectResult<OneCrdtObjectTypes>> {
    return WriteStorage.storeVersionedObjectCRDTMergeOnly(obj);
}

/**
 * Write a CRDT Object
 * @template T
 * @param {T} obj
 * @param {SHA256Hash<T>} objBase
 * @returns {Promise<T>}
 */
async function storeVersionedObjectCRDT<T extends OneCrdtObjectTypes>(
    obj: T,
    objBase?: SHA256Hash<T>
): Promise<VersionedObjectResult<T>> {
    return (await createSingleObjectThroughPurePlan(
        {
            module: '@module/CRDTWriteObject',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        },
        obj,
        objBase
    )) as VersionedObjectResult<T>;
}

// ---------------------- Tests ----------------------
describe('CRDT async test suite', () => {
    before(async () => {
        await StorageTestInit.init();

        const storeCrdtModuleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObject.toString();
        await StorageTestInit.createCodeModule('CRDTWriteObject', storeCrdtModuleCode);

        const storeCRDTMergeOnlyModuleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObjectMergeOnly.toString();
        await StorageTestInit.createCodeModule(
            'CRDTWriteObjectMergeOnly',
            storeCRDTMergeOnlyModuleCode
        );

        CRDT_TEST_RECIPES.forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });

        const OneTest$CRDTSimpleMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTSimpleRecipe,
            'OneTest$CRDTSimpleMeta'
        );

        const OneTest$CRDTListMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTListRecipe,
            'OneTest$CRDTListMeta'
        );

        const OneTest$CRDTObjectListMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTObjectListRecipe,
            'OneTest$CRDTObjectListMeta'
        );

        [
            OneTest$CRDTSimpleMetaRecipe,
            OneTest$CRDTListMetaRecipe,
            OneTest$CRDTObjectListMetaRecipe
        ].forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });
    });
    after(() => StorageTestInit.deleteTestDB());

    it(
        'Should store 3rd version of CRDT with base hash of first version and check data has not' +
            ' been lost. The 3rd store call should not remove data added by the second call and' +
            ' which is unknown to the caller of the third store call.',
        async () => {
            const crdtV1: OneTest$CRDTSimple = {
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version1',
                num: 1,
                listStrOne: ['one1', 'one2', 'one3'],
                listStrApp: ['app1', 'app2', 'app3'],
                listNumApp: [1, 2, 3]
            };

            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTSimple',
                    id: 'store_three_versions'
                })
            ).obj;

            expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
            expect(crdtFetchedV1.id).to.equal(crdtV1.id);
            expect(crdtFetchedV1.str).to.equal(crdtV1.str);
            expect(crdtFetchedV1.num).to.equal(crdtV1.num);
            expect(crdtFetchedV1.listStrOne).to.have.same.members(crdtV1.listStrOne);
            expect(crdtFetchedV1.listStrApp).to.have.same.members(crdtV1.listStrApp);
            expect(crdtFetchedV1.listNumApp).to.have.same.members(crdtV1.listNumApp);

            const crdtV2: OneTest$CRDTSimple = {
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version2',
                num: 2,
                listStrOne: ['one3', 'one5', 'one6'],
                listStrApp: ['app3', 'app5', 'app6'],
                listNumApp: [3, 5, 6]
            };
            await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTSimple',
                    id: 'store_three_versions'
                })
            ).obj;
            expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
            expect(crdtFetchedV2.id).to.equal(crdtV2.id);
            expect(crdtFetchedV2.str).to.equal(crdtV2.str);
            expect(crdtFetchedV2.num).to.equal(crdtV2.num);
            expect(crdtFetchedV2.listStrOne).to.have.same.members(crdtV2.listStrOne);
            expect(crdtFetchedV2.listStrApp).to.have.same.members(crdtV2.listStrApp);
            expect(crdtFetchedV2.listNumApp).to.have.same.members(crdtV2.listNumApp);

            const crdtV3: OneTest$CRDTSimple = {
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version3',
                num: 3,
                listStrOne: ['one3', 'one4', 'one5'],
                listStrApp: ['app3', 'app4', 'app5'],
                listNumApp: [3, 4, 5]
            };

            await storeVersionedObjectCRDT(crdtV3, crdtV1Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTSimple',
                    id: 'store_three_versions'
                })
            ).obj;
            expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
            expect(crdtFetchedV3.id).to.equal(crdtV3.id);
            expect(crdtFetchedV3.str).to.equal(crdtV3.str);
            expect(crdtFetchedV3.num).to.equal(crdtV3.num);
            expect(crdtFetchedV3.listStrOne).to.have.same.members(['one3', 'one4', 'one5', 'one6']);
            expect(crdtFetchedV3.listStrApp).to.have.same.members(['app3', 'app4', 'app5', 'app6']);
            expect(crdtFetchedV3.listNumApp).to.have.same.members([3, 4, 5, 6]);
        }
    );

    it(
        'Should check asynchronous store calls result in the corect data. The tested CRDT object' +
            'contains only one list of numbers as property. The asynchronous call is simulated' +
            ' by using the same base hash for 2 different store calls.',
        async () => {
            const crdtV1: OneTest$CRDTList = {
                $type$: 'OneTest$CRDTList',
                id: 'async_list_crdt',
                listNumApp: [1, 2, 3]
            };

            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTList',
                    id: 'async_list_crdt'
                })
            ).obj;

            expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
            expect(crdtFetchedV1.id).to.equal(crdtV1.id);
            expect(crdtFetchedV1.listNumApp).to.have.same.members(crdtV1.listNumApp);

            const crdtV2: OneTest$CRDTList = {
                $type$: 'OneTest$CRDTList',
                id: 'async_list_crdt',
                listNumApp: [3, 5, 6]
            };
            await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTList',
                    id: 'async_list_crdt'
                })
            ).obj;
            expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
            expect(crdtFetchedV2.id).to.equal(crdtV2.id);
            expect(crdtFetchedV2.listNumApp).to.have.same.members(crdtV2.listNumApp);

            const crdtV3: OneTest$CRDTList = {
                $type$: 'OneTest$CRDTList',
                id: 'async_list_crdt',
                listNumApp: [3, 4, 5]
            };

            await storeVersionedObjectCRDT(crdtV3, crdtV1Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTList',
                    id: 'async_list_crdt'
                })
            ).obj;

            expect(crdtFetchedV3.listNumApp).to.have.same.members([3, 4, 5, 6]);
        }
    );

    it(
        'Should check asynchronous store calls result in the corect data. The tested CRDT object' +
            'contains only one list of objects as property. The asynchronous call is simulated' +
            ' by using the same base hash for 2 different store calls.',
        async () => {
            const crdtV1: OneTest$CRDTObjectList = {
                $type$: 'OneTest$CRDTObjectList',
                id: 'async_object_list_crdt',
                objectList: [
                    {num: 1, str: '1'},
                    {num: 2, str: '2'},
                    {num: 3, str: '3'}
                ]
            };

            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTObjectList',
                    id: 'async_object_list_crdt'
                })
            ).obj;

            expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
            expect(crdtFetchedV1.id).to.equal(crdtV1.id);
            expect(crdtFetchedV1.objectList).to.have.deep.members(crdtV1.objectList);

            const crdtV2: OneTest$CRDTObjectList = {
                $type$: 'OneTest$CRDTObjectList',
                id: 'async_object_list_crdt',
                objectList: [
                    {num: 2, str: '2'},
                    {num: 3, str: '3'},
                    {num: 4, str: '4'}
                ]
            };

            await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTObjectList',
                    id: 'async_object_list_crdt'
                })
            ).obj;

            expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
            expect(crdtFetchedV2.id).to.equal(crdtV2.id);
            expect(crdtFetchedV2.objectList).to.have.deep.members([
                {num: 2, str: '2'},
                {num: 3, str: '3'},
                {num: 4, str: '4'}
            ]);

            const crdtV3: OneTest$CRDTObjectList = {
                $type$: 'OneTest$CRDTObjectList',
                id: 'async_object_list_crdt',
                objectList: [
                    {num: 1, str: '1'},
                    {num: 3, str: '3'},
                    {num: 4, str: '4'}
                ]
            };
            await storeVersionedObjectCRDT(crdtV3, crdtV1Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTObjectList',
                    id: 'async_object_list_crdt'
                })
            ).obj;

            expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
            expect(crdtFetchedV3.id).to.equal(crdtV3.id);
            expect(crdtFetchedV3.objectList).to.have.deep.members([
                {num: 3, str: '3'},
                {num: 4, str: '4'}
            ]);
        }
    );
});
