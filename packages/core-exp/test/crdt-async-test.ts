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
import {getCrdtMetaObjectWithType} from '../lib/crdt';
import * as StorageTestInit from './_helpers';

/**
 *  These CRDT tests are intended to test the asynchronous use cases. e.g.: when to use the
 *  instances modify the same CRDT object, the first one writes the update, but the second one
 *  will come later and will have the base-hash reference to the first version of the object.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$CRDTSimpleMeta: OneTest$CRDTSimpleMeta;
    }

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTSimple: OneTest$CRDTSimple;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTSimple: Pick<OneTest$CRDTSimple, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTSimpleMeta: OneTest$CRDTSimpleMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTSimple: OneTest$CRDTSimpleMeta;
    }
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

const CRDT_TEST_RECIPES: Recipe[] = [OneTest$CRDTSimpleRecipe];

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

        [OneTest$CRDTSimpleMetaRecipe].forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });
    });
    after(() => StorageTestInit.deleteTestDB());

    it(
        'Should store 3rd version of CRDT with base hash of first version and check data has not' +
            ' been lost. The 3rd store call should not remove data added by the second call and' +
            ' which is not known to the caller of the first store call.',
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
            const metaV1 = await getCrdtMetaObjectWithType(
                crdtV1Result.hash,
                crdtV1Result.obj.$type$
            );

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
                listStrOne: ['one3', 'one5', 'one6'],
                listStrApp: ['app3', 'app5', 'app6'],
                listNumApp: [3, 5, 6]
            };

            const crdtV2Result = await storeVersionedObjectCRDT(crdtV2, crdtV1Result.hash);
            const metaV2 = await getCrdtMetaObjectWithType(
                crdtV2Result.hash,
                crdtV2Result.obj.$type$
            );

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

            const crdtV3Result = await storeVersionedObjectCRDT(crdtV3, crdtV1Result.hash);
            const metaV3 = await getCrdtMetaObjectWithType(
                crdtV3Result.hash,
                crdtV3Result.obj.$type$
            );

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
});
