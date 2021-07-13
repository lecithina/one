import {expect} from 'chai';
import {start} from '../lib/logger';
import type {VersionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createSingleObjectThroughPurePlan, getObjectByIdObj, VERSION_UPDATES} from '../lib/storage';
import {storeUnversionedObject, getObjectWithType} from '../lib/storage-unversioned-objects';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {OneCrdtObjectTypes, Recipe, CRDTMetaData} from '../lib/recipes';
import {ORDERED_BY} from '../lib/recipes';
import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import {generateCrdtRecipe} from '../lib/crdt-recipes';
import {storeVersionedObjectOmitVersionmap} from '../lib/storage-versioned-objects';
import * as StorageTestInit from './_helpers';

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$UnversionedOptionalLvl1: OneTest$UnversionedOptionalLvl1;
        OneTest$UnversionedOptionalLvl2: OneTest$UnversionedOptionalLvl2;
        OneTest$UnversionedLvl1: OneTest$UnversionedLvl1;
        OneTest$UnversionedLvl2: OneTest$UnversionedLvl2;
        OneTest$CRDTRecursiveMeta: OneTest$CRDTRecursiveMeta;
    }

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTOptional: OneTest$CRDTOptional;
        OneTest$CRDTSimple: OneTest$CRDTSimple;
        OneTest$CRDTString: OneTest$CRDTString;
        OneTest$CRDTThrow: OneTest$CRDTThrow;
        OneTest$CRDTRecursive: OneTest$CRDTRecursive;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTOptional: Pick<OneTest$CRDTOptional, '$type$' | 'id'>;
        OneTest$CRDTSimple: Pick<OneTest$CRDTSimple, '$type$' | 'id'>;
        OneTest$CRDTString: Pick<OneTest$CRDTString, '$type$' | 'id'>;
        OneTest$CRDTThrow: Pick<OneTest$CRDTThrow, '$type$' | 'id'>;
        OneTest$CRDTRecursive: Pick<OneTest$CRDTRecursive, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTOptionalMeta: OneTest$CRDTOptionalMeta;
        OneTest$CRDTSimpleMeta: OneTest$CRDTSimpleMeta;
        OneTest$CRDTStringMeta: OneTest$CRDTStringMeta;
        OneTest$CRDTThrowMeta: OneTest$CRDTThrowMeta;
        OneTest$CRDTRecursiveMeta: OneTest$CRDTRecursiveMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTOptional: OneTest$CRDTOptionalMeta;
        OneTest$CRDTSimple: OneTest$CRDTSimpleMeta;
        OneTest$CRDTString: OneTest$CRDTStringMeta;
        OneTest$CRDTThrow: OneTest$CRDTThrowMeta;
        OneTest$CRDTRecursive: OneTest$CRDTRecursiveMeta;
    }
}

interface OneTest$CRDTRecursive {
    $type$: 'OneTest$CRDTRecursive';
    id: string;
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
    unversionedLvl1: SHA256Hash<OneTest$UnversionedLvl1>;
}

interface OneTest$UnversionedLvl1 {
    $type$: 'OneTest$UnversionedLvl1';
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
    unversionedLvl2: SHA256Hash<OneTest$UnversionedLvl2>;
}

interface OneTest$UnversionedLvl2 {
    $type$: 'OneTest$UnversionedLvl2';
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
}

interface OneTest$CRDTString {
    $type$: 'OneTest$CRDTString';
    id: string;
    str: string;
}

interface OneTest$CRDTThrow {
    $type$: 'OneTest$CRDTThrow';
    id: string;
    listStrApp?: string[];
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

interface OneTest$CRDTOptional {
    $type$: 'OneTest$CRDTOptional';
    id: string;
    unversionedOptionalLvl1?: SHA256Hash<OneTest$UnversionedOptionalLvl1>;
}

interface OneTest$UnversionedOptionalLvl1 {
    $type$: 'OneTest$UnversionedOptionalLvl1';
    listNumApp: number[];
    unversionedOptionalLvl2: SHA256Hash<OneTest$UnversionedOptionalLvl2>;
}

interface OneTest$UnversionedOptionalLvl2 {
    $type$: 'OneTest$UnversionedOptionalLvl2';
    listNumApp: number[];
}

interface OneTest$CRDTOptionalMeta extends CRDTMetaData<OneTest$CRDTOptional> {
    $type$: 'OneTest$CRDTOptionalMeta';
}

interface OneTest$CRDTSimpleMeta extends CRDTMetaData<OneTest$CRDTSimple> {
    $type$: 'OneTest$CRDTSimpleMeta';
}

interface OneTest$CRDTStringMeta extends CRDTMetaData<OneTest$CRDTString> {
    $type$: 'OneTest$CRDTStringMeta';
}

interface OneTest$CRDTThrowMeta extends CRDTMetaData<OneTest$CRDTThrow> {
    $type$: 'OneTest$CRDTThrowMeta';
}

interface OneTest$CRDTRecursiveMeta extends CRDTMetaData<OneTest$CRDTRecursive> {
    $type$: 'OneTest$CRDTRecursiveMeta';
}

const OneTest$CRDTThrowRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTThrow',
    rule: [
        {
            itemprop: 'id',
            valueType: 'string',
            isId: true
        },
        {
            itemprop: 'listStrApp',
            valueType: 'string',
            list: ORDERED_BY.APP,
            optional: true
        }
    ]
};

const OneTest$CRDTSimpleRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTSimple',
    rule: [
        {
            itemprop: 'id',
            valueType: 'string',
            isId: true
        },
        {
            itemprop: 'str',
            valueType: 'string'
        },
        {
            itemprop: 'num',
            valueType: 'number'
        },
        {
            itemprop: 'listStrOne',
            valueType: 'string',
            list: ORDERED_BY.ONE
        },
        {
            itemprop: 'listStrApp',
            valueType: 'string',
            list: ORDERED_BY.APP
        },
        {
            itemprop: 'listNumApp',
            valueType: 'number',
            list: ORDERED_BY.APP
        }
    ]
};
const OneTest$CRDTOptionalRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTOptional',
    rule: [
        {
            itemprop: 'id',
            valueType: 'string',
            isId: true
        },
        {
            itemprop: 'unversionedOptionalLvl1',
            referenceToObj: new Set(['OneTest$UnversionedOptionalLvl1']),
            optional: true
        }
    ]
};

const OneTest$CRDTRecursiveRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTRecursive',
    rule: [
        {
            itemprop: 'id',
            valueType: 'string',
            isId: true
        },
        {
            itemprop: 'unversionedLvl1',
            referenceToObj: new Set(['OneTest$UnversionedLvl1'])
        },
        {
            itemprop: 'str',
            valueType: 'string'
        },
        {
            itemprop: 'num',
            valueType: 'number'
        },
        {
            itemprop: 'listStrOne',
            valueType: 'string',
            list: ORDERED_BY.ONE
        },
        {
            itemprop: 'listStrApp',
            valueType: 'string',
            list: ORDERED_BY.APP
        },
        {
            itemprop: 'listNumApp',
            valueType: 'number',
            list: ORDERED_BY.APP
        }
    ]
};

const OneTest$CRDTStringRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTString',
    rule: [
        {
            itemprop: 'id',
            valueType: 'string',
            isId: true
        },
        {
            itemprop: 'str',
            valueType: 'string'
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedOptionalLvl1',
        rule: [
            {
                itemprop: 'unversionedOptionalLvl2',
                referenceToObj: new Set(['OneTest$UnversionedOptionalLvl2'])
            },
            {
                itemprop: 'listNumApp',
                valueType: 'number',
                list: ORDERED_BY.APP
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedOptionalLvl2',
        rule: [
            {
                itemprop: 'listNumApp',
                valueType: 'number',
                list: ORDERED_BY.APP
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedLvl2',
        rule: [
            {
                itemprop: 'str',
                valueType: 'string'
            },
            {
                itemprop: 'num',
                valueType: 'number'
            },
            {
                itemprop: 'listStrOne',
                valueType: 'string',
                list: ORDERED_BY.ONE
            },
            {
                itemprop: 'listStrApp',
                valueType: 'string',
                list: ORDERED_BY.APP
            },
            {
                itemprop: 'listNumApp',
                valueType: 'number',
                list: ORDERED_BY.APP
            }
        ]
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$UnversionedLvl1',
        rule: [
            {
                itemprop: 'unversionedLvl2',
                referenceToObj: new Set(['OneTest$UnversionedLvl2'])
            },
            {
                itemprop: 'str',
                valueType: 'string'
            },
            {
                itemprop: 'num',
                valueType: 'number'
            },
            {
                itemprop: 'listStrOne',
                valueType: 'string',
                list: ORDERED_BY.ONE
            },
            {
                itemprop: 'listStrApp',
                valueType: 'string',
                list: ORDERED_BY.APP
            },
            {
                itemprop: 'listNumApp',
                valueType: 'number',
                list: ORDERED_BY.APP
            }
        ]
    },
    OneTest$CRDTOptionalRecipe,
    OneTest$CRDTSimpleRecipe,
    OneTest$CRDTStringRecipe,
    OneTest$CRDTThrowRecipe,
    OneTest$CRDTRecursiveRecipe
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
describe('CRDT test suite', () => {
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

        const OneTest$CRDTOptionalMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTOptionalRecipe,
            'OneTest$CRDTOptionalMeta'
        );

        const OneTest$CRDTSimpleMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTSimpleRecipe,
            'OneTest$CRDTSimpleMeta'
        );

        const OneTest$CRDTStringMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTStringRecipe,
            'OneTest$CRDTStringMeta'
        );

        const OneTest$CRDTRecursiveMetaRecipe: Recipe = generateCrdtRecipe(
            OneTest$CRDTRecursiveRecipe,
            'OneTest$CRDTRecursiveMeta'
        );

        [
            OneTest$CRDTOptionalMetaRecipe,
            OneTest$CRDTSimpleMetaRecipe,
            OneTest$CRDTStringMetaRecipe,
            OneTest$CRDTRecursiveMetaRecipe
        ].forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });
    });
    after(() => StorageTestInit.deleteTestDB());

    it('Should throw when generating meta-recipe for optional list fields', () => {
        try {
            generateCrdtRecipe(OneTest$CRDTThrowRecipe, 'OneTest$CRDTThrowMeta');
        } catch (e) {
            expect(e.message).equal('Optional lists for CRDTs are not supported.');
        }
    });

    it('Should store and fetch simple CRDT object ', async () => {
        const crdt: OneTest$CRDTSimple = {
            $type$: 'OneTest$CRDTSimple',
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
                $type$: 'OneTest$CRDTSimple',
                id: 'store_fetch'
            })
        ).obj;
        expect(crdtFetched.$type$).to.equal(crdt.$type$);
        expect(crdtFetched.id).to.equal(crdt.id);
        expect(crdtFetched.str).to.equal(crdt.str);
        expect(crdtFetched.num).to.equal(crdt.num);
        expect(crdtFetched.listStrOne).to.deep.equal(crdt.listStrOne);
        expect(crdtFetched.listStrApp).to.deep.equal(crdt.listStrApp);
        expect(crdtFetched.listNumApp).to.deep.equal(crdt.listNumApp);
    });

    it('Should store 3 versions of simple CRDT object ', async () => {
        const crdtV1: OneTest$CRDTSimple = {
            $type$: 'OneTest$CRDTSimple',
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
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions'
            })
        ).obj;
        expect(crdtFetchedV1.$type$).to.equal(crdtV1.$type$);
        expect(crdtFetchedV1.id).to.equal(crdtV1.id);
        expect(crdtFetchedV1.str).to.equal(crdtV1.str);
        expect(crdtFetchedV1.num).to.equal(crdtV1.num);
        expect(crdtFetchedV1.listStrOne).to.deep.equal(crdtV1.listStrOne);
        expect(crdtFetchedV1.listStrApp).to.deep.equal(crdtV1.listStrApp);
        expect(crdtFetchedV1.listNumApp).to.deep.equal(crdtV1.listNumApp);

        const crdtV2: OneTest$CRDTSimple = {
            $type$: 'OneTest$CRDTSimple',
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
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions'
            })
        ).obj;
        expect(crdtFetchedV2.$type$).to.equal(crdtV2.$type$);
        expect(crdtFetchedV2.id).to.equal(crdtV2.id);
        expect(crdtFetchedV2.str).to.equal(crdtV2.str);
        expect(crdtFetchedV2.num).to.equal(crdtV2.num);
        expect(crdtFetchedV2.listStrOne).to.deep.equal(crdtV2.listStrOne);
        expect(crdtFetchedV2.listStrApp).to.deep.equal(crdtV2.listStrApp);
        expect(crdtFetchedV2.listNumApp).to.deep.equal(crdtV2.listNumApp);

        const crdtV3: OneTest$CRDTSimple = {
            $type$: 'OneTest$CRDTSimple',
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
                $type$: 'OneTest$CRDTSimple',
                id: 'store_three_versions'
            })
        ).obj;
        expect(crdtFetchedV3.$type$).to.equal(crdtV3.$type$);
        expect(crdtFetchedV3.id).to.equal(crdtV3.id);
        expect(crdtFetchedV3.str).to.equal(crdtV3.str);
        expect(crdtFetchedV3.num).to.equal(crdtV3.num);
        expect(crdtFetchedV3.listStrOne).to.deep.equal(crdtV3.listStrOne);
        expect(crdtFetchedV3.listStrApp).to.deep.equal(crdtV3.listStrApp);
        expect(crdtFetchedV3.listNumApp).to.deep.equal(crdtV3.listNumApp);
    });

    it('Should treat non-list optional references with crdt-register', async () => {
        // First Version of the CRDT
        const unversionedLvl2V1: OneTest$UnversionedOptionalLvl2 = {
            $type$: 'OneTest$UnversionedOptionalLvl2',
            listNumApp: [1, 2, 3]
        };
        const unversionedOptionalLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
            .hash;

        const unversionedOptionalLvl1V1: OneTest$UnversionedOptionalLvl1 = {
            $type$: 'OneTest$UnversionedOptionalLvl1',
            listNumApp: [11, 22, 33],
            unversionedOptionalLvl2: unversionedOptionalLvl2V1Hash
        };
        const unversionedOptionalLvl1V1Hash = (
            await storeUnversionedObject(unversionedOptionalLvl1V1)
        ).hash;

        const crdtOptionalV1: OneTest$CRDTOptional = {
            $type$: 'OneTest$CRDTOptional',
            id: 'crdt_optional',
            unversionedOptionalLvl1: unversionedOptionalLvl1V1Hash
        };

        const crdOptionalV1Hash = (await storeVersionedObjectCRDT(crdtOptionalV1)).hash;

        // Second version of the CRDT
        const unversionedOptionalLvl2V2: OneTest$UnversionedOptionalLvl2 = {
            $type$: 'OneTest$UnversionedOptionalLvl2',
            listNumApp: [2, 4, 5, 6, 7]
        };
        const unversionedOptionalLvl2V2Hash = (
            await storeUnversionedObject(unversionedOptionalLvl2V2)
        ).hash;

        const unversionedOptionalLvl1V2: OneTest$UnversionedOptionalLvl1 = {
            $type$: 'OneTest$UnversionedOptionalLvl1',
            listNumApp: [22, 44, 55, 66, 77],
            unversionedOptionalLvl2: unversionedOptionalLvl2V2Hash
        };
        const unversionedOptionalLvl1V2Hash = (
            await storeUnversionedObject(unversionedOptionalLvl1V2)
        ).hash;

        const crdtOptionalV2: OneTest$CRDTOptional = {
            $type$: 'OneTest$CRDTOptional',
            id: 'crdt_optional',
            unversionedOptionalLvl1: unversionedOptionalLvl1V2Hash
        };

        await storeVersionedObjectCRDT(crdtOptionalV2, crdOptionalV1Hash);

        const crdtOptionalMergeResult = (
            await getObjectByIdObj({
                $type$: 'OneTest$CRDTOptional',
                id: 'crdt_optional'
            })
        ).obj;

        // Check the result of the CRDT merge
        expect(crdtOptionalMergeResult.id).equal('crdt_optional', 'proper object has been fetched');

        // Check the result of the CRDT merge level 1 reference to unversioned child
        if (crdtOptionalMergeResult.unversionedOptionalLvl1 === undefined) {
            throw new Error('children reference should not be undefined');
        }

        const lvl1MergeResult = await getObjectWithType(
            crdtOptionalMergeResult.unversionedOptionalLvl1
        );

        expect(lvl1MergeResult.listNumApp).to.deep.equal([22, 44, 55, 66, 77], 'V2 overwrites V1');

        // Check the result of the CRDT merge level 2 reference to unversioned child
        const lvl2MergeResult = await getObjectWithType(lvl1MergeResult.unversionedOptionalLvl2);

        expect(lvl2MergeResult.listNumApp).to.deep.equal([2, 4, 5, 6, 7], 'V2 overwrites V1');
    });

    /**
     * The test purpose is more to increase the test coverage, as the
     * storeVersionedObjectCRDTMergeOnly API calls exactly the same merging algorithm, but it
     * skips the metadata object creation.
     */
    it('Should run storeVersionedObjectCRDTMergeOnly API with manual made metadata object', async () => {
        const crdt: OneTest$CRDTString = {
            $type$: 'OneTest$CRDTString',
            id: 'merge_only',
            str: 'teste merge only API'
        };

        // Now write the versioned object without updating the version map
        const objHash = (await storeVersionedObjectOmitVersionmap(crdt)).hash;

        const now = Date.now();
        const meta: CRDTMetaData<OneTest$CRDTString> = {
            $type$: 'OneTest$CRDTStringMeta',
            data: objHash,
            crdt: {id: {timestamp: now}, str: {timestamp: now}}
        };

        await storeVersionedObjectCRDTMergeOnly(meta);

        const crdtFetched = (
            await getObjectByIdObj({
                $type$: 'OneTest$CRDTString',
                id: 'merge_only'
            })
        ).obj;

        expect(crdtFetched.$type$).equal(crdt.$type$);
        expect(crdtFetched.id).equal(crdt.id);
        expect(crdtFetched.str).equal(crdt.str);

        const crdtV2: OneTest$CRDTString = {
            $type$: 'OneTest$CRDTString',
            id: 'merge_only',
            str: 'updated'
        };

        // Now write the versioned object without updating the version map
        const objHashV2 = (await storeVersionedObjectOmitVersionmap(crdtV2)).hash;

        const nowV2 = Date.now() + 1;
        const metaV2: CRDTMetaData<OneTest$CRDTString> = {
            $type$: 'OneTest$CRDTStringMeta',
            data: objHashV2,
            crdt: {id: {timestamp: nowV2}, str: {timestamp: nowV2}}
        };

        await storeVersionedObjectCRDTMergeOnly(metaV2);

        const crdtFetchedv2 = (
            await getObjectByIdObj({
                $type$: 'OneTest$CRDTString',
                id: 'merge_only'
            })
        ).obj;

        expect(crdtFetchedv2.str).equal(crdtV2.str);
    });

    it(
        'Should store 2 versions of crdt and check unversioned children are being treated' +
            ' recursively as CRDTs',
        async () => {
            // First Version of the CRDT
            const unversionedLvl2V1: OneTest$UnversionedLvl2 = {
                $type$: 'OneTest$UnversionedLvl2',
                str: 'lvl2V1',
                num: 1,
                listStrOne: ['1', '2', '3'],
                listStrApp: ['a', 'b', 'c'],
                listNumApp: [1, 2, 3]
            };
            const unversionedLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1)).hash;

            const unversionedLvl1V1: OneTest$UnversionedLvl1 = {
                $type$: 'OneTest$UnversionedLvl1',
                str: 'lvl1V1',
                num: 11,
                listStrOne: ['11', '22', '33'],
                listStrApp: ['aa', 'bb', 'cc'],
                listNumApp: [11, 22, 33],
                unversionedLvl2: unversionedLvl2V1Hash
            };
            const unversionedLvl1V1Hash = (await storeUnversionedObject(unversionedLvl1V1)).hash;

            const crdtV1: OneTest$CRDTRecursive = {
                $type$: 'OneTest$CRDTRecursive',
                id: 'merge_crdt',
                str: 'crdtV1',
                num: 111,
                listStrOne: ['crdt1', 'crdt2', 'crdt3'],
                listStrApp: ['crdt11', 'crdt22', 'crdt33'],
                listNumApp: [111, 222, 333, 444],
                unversionedLvl1: unversionedLvl1V1Hash
            };
            const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtV1);

            // Second version of the CRDT
            const unversionedLvl2V2: OneTest$UnversionedLvl2 = {
                $type$: 'OneTest$UnversionedLvl2',
                str: 'lvl2V2',
                num: 2,
                listStrOne: ['2', '4', '5', '6'],
                listStrApp: ['b', 'd', 'e', 'f'],
                listNumApp: [2, 4, 5, 6, 7]
            };
            const unversionedLvl2V2Hash = (await storeUnversionedObject(unversionedLvl2V2)).hash;

            const unversionedLvl1V2: OneTest$UnversionedLvl1 = {
                $type$: 'OneTest$UnversionedLvl1',
                str: 'lvl1V2',
                num: 22,
                listStrOne: ['22', '44', '55', '66'],
                listStrApp: ['bb', 'dd', 'ee', 'ff'],
                listNumApp: [22, 44, 55, 66, 77],
                unversionedLvl2: unversionedLvl2V2Hash
            };
            const unversionedLvl1V2Hash = (await storeUnversionedObject(unversionedLvl1V2)).hash;

            const crdtV2: OneTest$CRDTRecursive = {
                $type$: 'OneTest$CRDTRecursive',
                id: 'merge_crdt',
                str: '2',
                num: 2,
                listStrOne: ['crdt2', 'crdt4', 'crdt5', 'crdt6'],
                listStrApp: ['crdt22', 'crdt44', 'crdt55', 'crdt66'],
                listNumApp: [444, 222, 555, 666, 777],
                unversionedLvl1: unversionedLvl1V2Hash
            };
            await storeVersionedObjectCRDT(crdtV2, storeCrdtV1Result.hash);

            const crdtMergeResult = (
                await getObjectByIdObj({
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt'
                })
            ).obj;

            // Check the result of the CRDT merge
            expect(crdtMergeResult.id).equal('merge_crdt', 'proper object has been fetched');
            expect(crdtMergeResult.str).equal(
                '2',
                'the latest stored value should be the result for crdt-register fields'
            );
            expect(crdtMergeResult.num).equal(
                2,
                'the latest stored value should be the result for  crdt-register fields'
            );
            expect(crdtMergeResult.listStrOne).to.have.same.members(
                ['crdt2', 'crdt4', 'crdt5', 'crdt6'],
                'one value kept from V1, other 3 from V2'
            );
            expect(crdtMergeResult.listStrApp).to.have.same.members(
                ['crdt22', 'crdt44', 'crdt55', 'crdt66'],
                'one value kept from V1, other 3 from V2'
            );
            expect(crdtMergeResult.listNumApp).to.have.same.members(
                [444, 222, 555, 666, 777],
                'one value kept from V1, other 4 from V2'
            );

            // Check the result of the CRDT merge level 1 reference to unversioned child
            const lvl1MergeResult = await getObjectWithType(crdtMergeResult.unversionedLvl1);
            expect(lvl1MergeResult.str).equal(
                'lvl1V2',
                'the latest stored value should be the result for crdt-register fields'
            );
            expect(lvl1MergeResult.num).equal(
                22,
                'the latest stored value should be the result for crdt-register fields'
            );
            expect(lvl1MergeResult.listStrApp).to.deep.equal(
                ['bb', 'dd', 'ee', 'ff'],
                'one value kept from V1, other 2 from V2'
            );
            expect(lvl1MergeResult.listStrOne).to.deep.equal(
                ['22', '44', '55', '66'],
                'one value kept from V1, other 2 from V2'
            );
            expect(lvl1MergeResult.listNumApp).to.deep.equal(
                [22, 44, 55, 66, 77],
                'one value kept from V1, other 3 from V2'
            );

            // Check the result of the CRDT merge level 2 reference to unversioned child
            const lvl2MergeResult = await getObjectWithType(lvl1MergeResult.unversionedLvl2);
            expect(lvl2MergeResult.str).equal(
                'lvl2V2',
                'the latest stored value should be the result for crdt-register fields'
            );
            expect(lvl2MergeResult.num).equal(
                2,
                'the latest stored value should be the result for crdt-register fields'
            );
            expect(lvl2MergeResult.listStrApp).to.deep.equal(
                ['b', 'd', 'e', 'f'],
                'crdt-set impl merge result should be the concatanation of the arrays'
            );
            expect(lvl2MergeResult.listStrOne).to.deep.equal(
                ['2', '4', '5', '6'],
                'crdt-set impl merge result should be the concatanation of the arrays'
            );
            expect(lvl2MergeResult.listNumApp).to.deep.equal(
                [2, 4, 5, 6, 7],
                'crdt-set impl merge result should be the concatanation of the arrays'
            );
        }
    );
});
