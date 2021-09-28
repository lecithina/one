import {expect} from 'chai';
import {start} from '../lib/logger';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createSingleObjectThroughPurePlan, getObjectByIdObj, VERSION_UPDATES} from '../lib/storage';
import {storeUnversionedObject, getObjectWithType} from '../lib/storage-unversioned-objects';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {OneCrdtObjectTypes, Recipe, CRDTMetaData} from '../lib/recipes';
import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import {generateCrdtMetaRecipe} from '../lib/crdt-recipes';
import {storeVersionedObjectOmitVersionmap} from '../lib/storage-versioned-objects';
import * as StorageTestInit from './_helpers';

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

    export interface OneCrdtMetaObjectInterfaces {
        OneSyncTest$CRDTOptionalMeta: OneSyncTest$CRDTOptionalMeta;
        OneSyncTest$CRDTSimpleMeta: OneSyncTest$CRDTSimpleMeta;
        OneSyncTest$CRDTStringMeta: OneSyncTest$CRDTStringMeta;
        OneSyncTest$CRDTThrowMeta: OneSyncTest$CRDTThrowMeta;
        OneSyncTest$CRDTListMeta: OneSyncTest$CRDTListMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneSyncTest$CRDTOptional: OneSyncTest$CRDTOptionalMeta;
        OneSyncTest$CRDTSimple: OneSyncTest$CRDTSimpleMeta;
        OneSyncTest$CRDTString: OneSyncTest$CRDTStringMeta;
        OneSyncTest$CRDTThrow: OneSyncTest$CRDTThrowMeta;
        OneSyncTest$CRDTList: OneSyncTest$CRDTListMeta;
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

interface OneSyncTest$CRDTOptionalMeta extends CRDTMetaData<OneSyncTest$CRDTOptional> {
    $type$: 'OneSyncTest$CRDTOptionalMeta';
}

interface OneSyncTest$CRDTSimpleMeta extends CRDTMetaData<OneSyncTest$CRDTSimple> {
    $type$: 'OneSyncTest$CRDTSimpleMeta';
}

interface OneSyncTest$CRDTStringMeta extends CRDTMetaData<OneSyncTest$CRDTString> {
    $type$: 'OneSyncTest$CRDTStringMeta';
}

interface OneSyncTest$CRDTThrowMeta extends CRDTMetaData<OneSyncTest$CRDTThrow> {
    $type$: 'OneSyncTest$CRDTThrowMeta';
}

interface OneSyncTest$CRDTListMeta extends CRDTMetaData<OneSyncTest$CRDTList> {
    $type$: 'OneSyncTest$CRDTListMeta';
}

const OneSyncTest$CRDTThrowRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneSyncTest$CRDTThrow',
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

const CRDT_TEST_RECIPES: Recipe[] = [
    {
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
    },
    {
        $type$: 'Recipe',
        name: 'OneSyncTest$OptionalUnversionedLvl2',
        rule: [
            {
                itemprop: 'listNumApp',
                itemtype: {type: 'bag', item: {type: 'number'}}
            }
        ]
    },
    OneSyncTest$CRDTOptionalRecipe,
    OneSyncTest$CRDTSimpleRecipe,
    OneSyncTest$CRDTStringRecipe,
    OneSyncTest$CRDTThrowRecipe,
    OneSyncTest$CRDTListRecipe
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

/**
 * Store a CRDT object with the same API the chum uses.
 * @template T
 * @param {T} obj
 * @returns {Promise<T>}
 */
async function storeVersionedObjectCRDTMergeOnly<T extends OneCrdtObjectTypes>(
    obj: CRDTMetaData<T>
): Promise<VersionedObjectResult<T>> {
    return (await createSingleObjectThroughPurePlan(
        {
            module: '@module/CRDTWriteObjectMergeOnly',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        },
        obj
    )) as VersionedObjectResult<T>;
}

// ---------------------- Tests ----------------------
describe('CRDT sychronous test suite', () => {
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

        const OneSyncTest$CRDTOptionalMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneSyncTest$CRDTOptionalRecipe,
            'OneSyncTest$CRDTOptionalMeta'
        );

        const OneSyncTest$CRDTSimpleMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneSyncTest$CRDTSimpleRecipe,
            'OneSyncTest$CRDTSimpleMeta'
        );

        const OneSyncTest$CRDTStringMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneSyncTest$CRDTStringRecipe,
            'OneSyncTest$CRDTStringMeta'
        );

        const OneSyncTest$CRDTListMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneSyncTest$CRDTListRecipe,
            'OneSyncTest$CRDTListMeta'
        );

        [
            OneSyncTest$CRDTOptionalMetaRecipe,
            OneSyncTest$CRDTSimpleMetaRecipe,
            OneSyncTest$CRDTStringMetaRecipe,
            OneSyncTest$CRDTListMetaRecipe
        ].forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });
    });
    after(() => StorageTestInit.deleteTestDB());

    it(
        'Should throw when generating meta-recipe for optional list fields. The optional list' +
            ' fields are not yet supported for CRDTs.',
        () => {
            try {
                generateCrdtMetaRecipe(OneSyncTest$CRDTThrowRecipe, 'OneSyncTest$CRDTThrowMeta');
            } catch (e) {
                expect(e.message).contains('Optional lists for CRDTs are not supported');
            }
        }
    );

    it(
        'Should store and fetch simple CRDT object. The fetched object should match the stored' +
            ' properties',
        async () => {
            const crdt: OneSyncTest$CRDTSimple = {
                $type$: 'OneSyncTest$CRDTSimple',
                id: 'store_fetch',
                str: 'test crdt fetching',
                num: 234.4312,
                listStrOne: ['crdt1', 'crdt2', 'crdt3'],
                listStrApp: ['crdt11', 'crdt22', 'crdt33'],
                listNumApp: [11, 22, 33, 44]
            };
            await storeVersionedObjectCRDT(crdt);

            const crdtFetched = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTSimple',
                    id: 'store_fetch'
                })
            ).obj;
            expect(crdtFetched.$type$).to.equal(crdt.$type$);
            expect(crdtFetched.id).to.equal(crdt.id);
            expect(crdtFetched.str).to.equal(crdt.str);
            expect(crdtFetched.num).to.equal(crdt.num);
            expect(crdtFetched.listStrOne).to.have.same.members(crdt.listStrOne);
            expect(crdtFetched.listStrApp).to.have.same.members(crdt.listStrApp);
            expect(crdtFetched.listNumApp).to.have.same.members(crdt.listNumApp);
        }
    );

    it(
        'Should store a CRDT object which contains only a list 3 times and its content should' +
            ' not change.',
        async () => {
            const crdtV1: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'same_list_crdt',
                listNumApp: [1, 2, 3, 4, 5, 6]
            };
            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'same_list_crdt'
                })
            ).obj;
            expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
            expect(crdtFetchedV1.id).to.equal(crdtV1.id);
            expect(crdtFetchedV1.listNumApp).to.have.same.members(crdtV1.listNumApp);

            const crdtV2: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'same_list_crdt',
                listNumApp: [1, 2, 3, 4, 5, 6]
            };
            const crdtV2Result = await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'same_list_crdt'
                })
            ).obj;
            expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
            expect(crdtFetchedV2.id).to.equal(crdtV2.id);
            expect(crdtFetchedV2.listNumApp).to.have.same.members(crdtV2.listNumApp);

            const crdtV3: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'same_list_crdt',
                listNumApp: [1, 2, 3, 4, 5, 6]
            };
            await storeVersionedObjectCRDT(crdtV3, crdtV2Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'same_list_crdt'
                })
            ).obj;
            expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
            expect(crdtFetchedV3.id).to.equal(crdtV3.id);
            expect(crdtFetchedV3.listNumApp).to.have.same.members(crdtV3.listNumApp);
        }
    );

    it(
        'Should store synchronously 3 versions of CRDT object which contains only a list of' +
            ' numbers. The content of the CRDT object is checked after each upgrade',
        async () => {
            const crdtV1: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'list_crdt',
                listNumApp: [1, 2]
            };

            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'list_crdt'
                })
            ).obj;
            expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
            expect(crdtFetchedV1.id).to.equal(crdtV1.id);
            expect(crdtFetchedV1.listNumApp).to.have.same.members(crdtV1.listNumApp);

            const crdtV2: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'list_crdt',
                listNumApp: [1, 3]
            };
            const crdtV2Result = await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'list_crdt'
                })
            ).obj;
            expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
            expect(crdtFetchedV2.id).to.equal(crdtV2.id);
            expect(crdtFetchedV2.listNumApp).to.have.same.members(crdtV2.listNumApp);

            const crdtV3: OneSyncTest$CRDTList = {
                $type$: 'OneSyncTest$CRDTList',
                id: 'list_crdt',
                listNumApp: [1, 3, 4]
            };
            await storeVersionedObjectCRDT(crdtV3, crdtV2Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTList',
                    id: 'list_crdt'
                })
            ).obj;
            expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
            expect(crdtFetchedV3.id).to.equal(crdtV3.id);
            expect(crdtFetchedV3.listNumApp).to.have.same.members(crdtV3.listNumApp);
        }
    );

    it(
        'Should store synchronously 3 versions of simple CRDT object. The fetched content after' +
            ' each stored version should reflect the changes done to the object.',
        async () => {
            const crdtV1: OneSyncTest$CRDTSimple = {
                $type$: 'OneSyncTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version1',
                num: 1,
                listStrOne: ['one1', 'one2', 'one3'],
                listStrApp: ['app1', 'app2', 'app3'],
                listNumApp: [1, 2]
            };
            const crdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            const crdtFetchedV1 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTSimple',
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

            const crdtV2: OneSyncTest$CRDTSimple = {
                $type$: 'OneSyncTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version2',
                num: 2,
                listStrOne: ['one1', 'one3'],
                listStrApp: ['app1', 'app3'],
                listNumApp: [1, 3]
            };
            const crdtV2Result = await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);

            const crdtFetchedV2 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTSimple',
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

            const crdtV3: OneSyncTest$CRDTSimple = {
                $type$: 'OneSyncTest$CRDTSimple',
                id: 'store_three_versions',
                str: 'version3',
                num: 3,
                listStrOne: ['one1', 'one3', 'one4'],
                listStrApp: ['app1', 'app3', 'one4'],
                listNumApp: [1, 3, 4]
            };
            await storeVersionedObjectCRDT(crdtV3, crdtV2Result.hash);

            const crdtFetchedV3 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTSimple',
                    id: 'store_three_versions'
                })
            ).obj;
            expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
            expect(crdtFetchedV3.id).to.equal(crdtV3.id);
            expect(crdtFetchedV3.str).to.equal(crdtV3.str);
            expect(crdtFetchedV3.num).to.equal(crdtV3.num);
            expect(crdtFetchedV3.listStrOne).to.have.same.members(crdtV3.listStrOne);
            expect(crdtFetchedV3.listStrApp).to.have.same.members(crdtV3.listStrApp);
            expect(crdtFetchedV3.listNumApp).to.have.same.members(crdtV3.listNumApp);
        }
    );

    it(
        'Should treat non-list optional references with crdt-register. The non-list optional' +
            ' children should be handled with the CRDT-Register algorithm.',
        async () => {
            // First Version of the CRDT
            const unversionedLvl2V1: OneSyncTest$OptionalUnversionedLvl2 = {
                $type$: 'OneSyncTest$OptionalUnversionedLvl2',
                listNumApp: [1, 2, 3]
            };
            const unversionedOptionalLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
                .hash;

            const unversionedOptionalLvl1V1: OneSyncTest$OptionalUnversionedLvl1 = {
                $type$: 'OneSyncTest$OptionalUnversionedLvl1',
                listNumApp: [11, 22, 33],
                unversionedOptionalLvl2: unversionedOptionalLvl2V1Hash
            };
            const unversionedOptionalLvl1V1Hash = (
                await storeUnversionedObject(unversionedOptionalLvl1V1)
            ).hash;

            const crdtOptionalV1: OneSyncTest$CRDTOptional = {
                $type$: 'OneSyncTest$CRDTOptional',
                id: 'crdt_optional',
                unversionedOptionalLvl1: unversionedOptionalLvl1V1Hash
            };

            const crdOptionalV1Hash = (await storeVersionedObjectCRDT(crdtOptionalV1)).hash;

            // Second version of the CRDT
            const unversionedOptionalLvl2V2: OneSyncTest$OptionalUnversionedLvl2 = {
                $type$: 'OneSyncTest$OptionalUnversionedLvl2',
                listNumApp: [2, 4, 5, 6, 7]
            };
            const unversionedOptionalLvl2V2Hash = (
                await storeUnversionedObject(unversionedOptionalLvl2V2)
            ).hash;

            const unversionedOptionalLvl1V2: OneSyncTest$OptionalUnversionedLvl1 = {
                $type$: 'OneSyncTest$OptionalUnversionedLvl1',
                listNumApp: [22, 44, 55, 66, 77],
                unversionedOptionalLvl2: unversionedOptionalLvl2V2Hash
            };
            const unversionedOptionalLvl1V2Hash = (
                await storeUnversionedObject(unversionedOptionalLvl1V2)
            ).hash;

            const crdtOptionalV2: OneSyncTest$CRDTOptional = {
                $type$: 'OneSyncTest$CRDTOptional',
                id: 'crdt_optional',
                unversionedOptionalLvl1: unversionedOptionalLvl1V2Hash
            };

            await storeVersionedObjectCRDT(crdtOptionalV2, crdOptionalV1Hash);

            const crdtOptionalMergeResult = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTOptional',
                    id: 'crdt_optional'
                })
            ).obj;

            // Check the result of the CRDT merge
            expect(crdtOptionalMergeResult.id).equal(
                'crdt_optional',
                'proper object has been fetched'
            );

            // Check the result of the CRDT merge level 1 reference to unversioned child
            if (crdtOptionalMergeResult.unversionedOptionalLvl1 === undefined) {
                throw new Error('children reference should not be undefined');
            }

            const lvl1MergeResult = await getObjectWithType(
                crdtOptionalMergeResult.unversionedOptionalLvl1
            );

            expect(lvl1MergeResult.listNumApp).to.have.same.members(
                [22, 44, 55, 66, 77],
                'V2 overwrites V1'
            );

            // Check the result of the CRDT merge level 2 reference to unversioned child
            const lvl2MergeResult = await getObjectWithType(
                lvl1MergeResult.unversionedOptionalLvl2
            );

            expect(lvl2MergeResult.listNumApp).to.have.same.members(
                [2, 4, 5, 6, 7],
                'V2 overwrites V1'
            );
        }
    );

    /**
     * The test purpose is more to increase the test coverage, as the
     * storeVersionedObjectCRDTMergeOnly API calls exactly the same merging algorithm, but it
     * skips the metadata object creation.
     */
    xit(
        'Should run storeVersionedObjectCRDTMergeOnly API with manual made metadata object. This' +
            ' test works only for the LWW implementation, because the metadata is created' +
            ' manually in the test!',
        async () => {
            const crdt: OneSyncTest$CRDTString = {
                $type$: 'OneSyncTest$CRDTString',
                id: 'merge_only',
                str: 'teste merge only API'
            };

            // Now write the versioned object without updating the version map
            const objHash = (await storeVersionedObjectOmitVersionmap(crdt)).hash;

            const now = Date.now();
            const meta: CRDTMetaData<OneSyncTest$CRDTString> = {
                $type$: 'OneSyncTest$CRDTStringMeta',
                data: objHash,
                crdt: {id: {timestamp: now}, str: {timestamp: now}}
            };

            await storeVersionedObjectCRDTMergeOnly(meta);

            const crdtFetched = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTString',
                    id: 'merge_only'
                })
            ).obj;

            expect(crdtFetched.$type$).equal(crdt.$type$);
            expect(crdtFetched.id).equal(crdt.id);
            expect(crdtFetched.str).equal(crdt.str);

            const crdtV2: OneSyncTest$CRDTString = {
                $type$: 'OneSyncTest$CRDTString',
                id: 'merge_only',
                str: 'updated'
            };

            // Now write the versioned object without updating the version map
            const objHashV2 = (await storeVersionedObjectOmitVersionmap(crdtV2)).hash;

            const nowV2 = Date.now() + 1;
            const metaV2: CRDTMetaData<OneSyncTest$CRDTString> = {
                $type$: 'OneSyncTest$CRDTStringMeta',
                data: objHashV2,
                crdt: {id: {timestamp: nowV2}, str: {timestamp: nowV2}}
            };

            await storeVersionedObjectCRDTMergeOnly(metaV2);

            const crdtFetchedv2 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTString',
                    id: 'merge_only'
                })
            ).obj;

            expect(crdtFetchedv2.str).equal(crdtV2.str);
        }
    );

    /**
     * The test purpose is more to increase the test coverage, as the
     * storeVersionedObjectCRDTMergeOnly API calls exactly the same merging algorithm, but it
     * skips the metadata object creation.
     */
    it(
        'Should run storeVersionedObjectCRDTMergeOnly API with manual made metadata object. This' +
            ' test works only for the ORRegister implementation, because the metadata is created' +
            ' manually in the test!',
        async () => {
            const crdt: OneSyncTest$CRDTString = {
                $type$: 'OneSyncTest$CRDTString',
                id: 'merge_only',
                str: 'test merge only API'
            };

            // Now write the versioned object without updating the version map
            const objHash = (await storeVersionedObjectOmitVersionmap(crdt)).hash;

            const now = Date.now();
            const meta: CRDTMetaData<OneSyncTest$CRDTString> = {
                $type$: 'OneSyncTest$CRDTStringMeta',
                data: objHash,
                crdt: {
                    id: {
                        addList: [{timestamp: now, uniqueId: 'uniqueId', value: 'merge_only'}],
                        removeList: []
                    },
                    str: {
                        addList: [
                            {
                                timestamp: now,
                                uniqueId: 'uniqueIdString1',
                                value: 'test merge only API'
                            }
                        ],
                        removeList: []
                    }
                }
            };

            await storeVersionedObjectCRDTMergeOnly(meta);

            const crdtFetched = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTString',
                    id: 'merge_only'
                })
            ).obj;

            expect(crdtFetched.$type$).equal(crdt.$type$);
            expect(crdtFetched.id).equal(crdt.id);
            expect(crdtFetched.str).equal(crdt.str);

            const crdtV2: OneSyncTest$CRDTString = {
                $type$: 'OneSyncTest$CRDTString',
                id: 'merge_only',
                str: 'updated'
            };

            // Now write the versioned object without updating the version map
            const objHashV2 = (await storeVersionedObjectOmitVersionmap(crdtV2)).hash;

            const nowV2 = Date.now() + 1;
            const metaV2: CRDTMetaData<OneSyncTest$CRDTString> = {
                $type$: 'OneSyncTest$CRDTStringMeta',
                data: objHashV2,
                crdt: {
                    id: {
                        addList: [{timestamp: now, uniqueId: 'uniqueId', value: 'merge_only'}],
                        removeList: []
                    },
                    str: {
                        addList: [
                            {
                                timestamp: now,
                                uniqueId: 'uniqueIdString1',
                                value: 'test merge only API'
                            },
                            {timestamp: nowV2, uniqueId: 'uniqueIdString2', value: 'updated'}
                        ],
                        removeList: [
                            {
                                timestamp: now,
                                uniqueId: 'uniqueIdString1',
                                value: 'test merge only API'
                            }
                        ]
                    }
                }
            };

            await storeVersionedObjectCRDTMergeOnly(metaV2);

            const crdtFetchedv2 = (
                await getObjectByIdObj({
                    $type$: 'OneSyncTest$CRDTString',
                    id: 'merge_only'
                })
            ).obj;

            expect(crdtFetchedv2.str).equal(crdtV2.str);
        }
    );
});
