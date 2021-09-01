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
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import * as StorageTestInit from './_helpers';

/**
 *  These CRDT tests check that the CRDT algorithm is handling the unversioned children as CRDTs.
 *  The recursivity does apply only if the child rule of the CRDT recipe respects the following
 *  conditions:
 *  - the reference is to an unversioned object
 *  - the reference is to an object with a concrete type ( '*' not accepted)
 *  - the reference is to an object with a single type
 *  - the rule is not a list (it will be handled by the CRDT-Set algorithm)
 *  - the rule is not optional (it will be handlded by the CRDT-Register algorithm)
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$RecursiveUnversionedLvl1: OneTest$RecursiveUnversionedLvl1;
        OneTest$RecursiveUnversionedLvl2: OneTest$RecursiveUnversionedLvl2;
    }

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTRecursive: OneTest$CRDTRecursive;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTRecursive: Pick<OneTest$CRDTRecursive, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTRecursiveMeta: OneTest$CRDTRecursiveMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTRecursive: OneTest$CRDTRecursiveMeta;
    }
}

interface OneTest$CRDTRecursive {
    $type$: 'OneTest$CRDTRecursive';
    id: string;
    unversionedLvl1: SHA256Hash<OneTest$RecursiveUnversionedLvl1>;
}

interface OneTest$RecursiveUnversionedLvl1 {
    $type$: 'OneTest$RecursiveUnversionedLvl1';
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
    unversionedLvl2: SHA256Hash<OneTest$RecursiveUnversionedLvl2>;
}

interface OneTest$RecursiveUnversionedLvl2 {
    $type$: 'OneTest$RecursiveUnversionedLvl2';
    str: string;
    num: number;
    listStrOne: string[];
    listStrApp: string[];
    listNumApp: number[];
}

interface OneTest$CRDTRecursiveMeta extends CRDTMetaData<OneTest$CRDTRecursive> {
    $type$: 'OneTest$CRDTRecursiveMeta';
}

const OneTest$CRDTRecursiveRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTRecursive',
    rule: [
        {
            itemprop: 'id',
            type: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'unversionedLvl1',
            type: {
                type: 'referenceToObj',
                referenceToObj: new Set(['OneTest$RecursiveUnversionedLvl1'])
            }
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [
    {
        $type$: 'Recipe',
        name: 'OneTest$RecursiveUnversionedLvl2',
        rule: [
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
    },
    {
        $type$: 'Recipe',
        name: 'OneTest$RecursiveUnversionedLvl1',
        rule: [
            {
                itemprop: 'unversionedLvl2',
                type: {
                    type: 'referenceToObj',
                    referenceToObj: new Set(['OneTest$RecursiveUnversionedLvl2'])
                }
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
    },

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

// ---------------------- Tests ----------------------
describe(
    'CRDT recursive suite. The purpose of the suite is to check rather the CRDT' +
        ' implementation works recursively in the desired use-cases.',
    () => {
        before(async () => {
            await StorageTestInit.init();

            const storeCrdtModuleCode =
                '"use strict;"\nmodule.exports.createObjects = ' + writeCRDTObject.toString();
            await StorageTestInit.createCodeModule('CRDTWriteObject', storeCrdtModuleCode);

            const storeCRDTMergeOnlyModuleCode =
                '"use strict;"\nmodule.exports.createObjects = ' +
                writeCRDTObjectMergeOnly.toString();
            await StorageTestInit.createCodeModule(
                'CRDTWriteObjectMergeOnly',
                storeCRDTMergeOnlyModuleCode
            );

            CRDT_TEST_RECIPES.forEach(recipe => {
                if (!hasRecipe(recipe.name)) {
                    addRecipeToRuntime(recipe);
                }
            });

            const OneTest$CRDTRecursiveMetaRecipe: Recipe = generateCrdtRecipe(
                OneTest$CRDTRecursiveRecipe,
                'OneTest$CRDTRecursiveMeta'
            );

            [OneTest$CRDTRecursiveMetaRecipe].forEach(recipe => {
                if (!hasRecipe(recipe.name)) {
                    addRecipeToRuntime(recipe);
                }
            });
        });
        after(() => StorageTestInit.deleteTestDB());

        it(
            'Synchronous test: Should store 2 versions of crdt and check unversioned children are' +
                ' being treated recursively as CRDTs',
            async () => {
                // First Version of the CRDT
                const unversionedLvl2V1: OneTest$RecursiveUnversionedLvl2 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl2',
                    str: 'lvl2V1',
                    num: 1,
                    listStrOne: ['1', '2', '3'],
                    listStrApp: ['a', 'b', 'c'],
                    listNumApp: [1, 2, 3]
                };
                const unversionedLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
                    .hash;
                const unversionedLvl1V1: OneTest$RecursiveUnversionedLvl1 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl1',
                    str: 'lvl1V1',
                    num: 11,
                    listStrOne: ['11', '22', '33'],
                    listStrApp: ['aa', 'bb', 'cc'],
                    listNumApp: [11, 22, 33],
                    unversionedLvl2: unversionedLvl2V1Hash
                };

                const unversionedLvl1V1Hash = (await storeUnversionedObject(unversionedLvl1V1))
                    .hash;

                const crdtV1: OneTest$CRDTRecursive = {
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt',
                    unversionedLvl1: unversionedLvl1V1Hash
                };

                const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtV1);
                // Second version of the CRDT
                const unversionedLvl2V2: OneTest$RecursiveUnversionedLvl2 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl2',
                    str: 'lvl2V2',
                    num: 2,
                    listStrOne: ['2', '4', '5', '6'],
                    listStrApp: ['b', 'd', 'e', 'f'],
                    listNumApp: [2, 4, 5, 6, 7]
                };
                const unversionedLvl2V2Hash = (await storeUnversionedObject(unversionedLvl2V2))
                    .hash;

                const unversionedLvl1V2: OneTest$RecursiveUnversionedLvl1 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl1',
                    str: 'lvl1V2',
                    num: 22,
                    listStrOne: ['22', '44', '55', '66'],
                    listStrApp: ['bb', 'dd', 'ee', 'ff'],
                    listNumApp: [22, 44, 55, 66, 77],
                    unversionedLvl2: unversionedLvl2V2Hash
                };
                const unversionedLvl1V2Hash = (await storeUnversionedObject(unversionedLvl1V2))
                    .hash;

                const crdtV2: OneTest$CRDTRecursive = {
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt',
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
                expect(lvl1MergeResult.listStrApp).to.have.same.members(
                    ['bb', 'dd', 'ee', 'ff'],
                    'one value kept from V1, other 2 from V2'
                );
                expect(lvl1MergeResult.listStrOne).to.have.same.members(
                    ['22', '44', '55', '66'],
                    'one value kept from V1, other 2 from V2'
                );
                expect(lvl1MergeResult.listNumApp).to.have.same.members(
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
                expect(lvl2MergeResult.listStrApp).to.have.same.members(
                    ['b', 'd', 'e', 'f'],
                    'crdt-set impl merge result should be the concatanation of the arrays'
                );
                expect(lvl2MergeResult.listStrOne).to.have.same.members(
                    ['2', '4', '5', '6'],
                    'crdt-set impl merge result should be the concatanation of the arrays'
                );
                expect(lvl2MergeResult.listNumApp).to.have.same.members(
                    [2, 4, 5, 6, 7],
                    'crdt-set impl merge result should be the concatanation of the arrays'
                );
            }
        );

        it(
            'Asynchronous test: Should store 2 versions of crdt and check unversioned children are' +
                ' being treated recursively as CRDTs',
            async () => {
                // First Version of the CRDT
                const unversionedLvl2V1: OneTest$RecursiveUnversionedLvl2 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl2',
                    str: 'lvl2V1',
                    num: 1,
                    listStrOne: ['1', '2', '3'],
                    listStrApp: ['a', 'b', 'c'],
                    listNumApp: [1, 2, 3]
                };
                const unversionedLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
                    .hash;

                const unversionedLvl1V1: OneTest$RecursiveUnversionedLvl1 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl1',
                    str: 'lvl1V1',
                    num: 11,
                    listStrOne: ['11', '22', '33'],
                    listStrApp: ['aa', 'bb', 'cc'],
                    listNumApp: [11, 22, 33],
                    unversionedLvl2: unversionedLvl2V1Hash
                };
                const unversionedLvl1V1Hash = (await storeUnversionedObject(unversionedLvl1V1))
                    .hash;

                const crdtV1: OneTest$CRDTRecursive = {
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V1Hash
                };

                const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtV1);

                // Second version of the CRDT
                const unversionedLvl2V2: OneTest$RecursiveUnversionedLvl2 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl2',
                    str: 'lvl2V2',
                    num: 2,
                    listStrOne: ['2', '4', '5', '6'],
                    listStrApp: ['b', 'd', 'e', 'f'],
                    listNumApp: [2, 4, 5, 6, 7]
                };
                const unversionedLvl2V2Hash = (await storeUnversionedObject(unversionedLvl2V2))
                    .hash;

                const unversionedLvl1V2: OneTest$RecursiveUnversionedLvl1 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl1',
                    str: 'lvl1V2',
                    num: 22,
                    listStrOne: ['22', '44', '55', '66'],
                    listStrApp: ['bb', 'dd', 'ee', 'ff'],
                    listNumApp: [22, 44, 55, 66, 77],
                    unversionedLvl2: unversionedLvl2V2Hash
                };
                const unversionedLvl1V2Hash = (await storeUnversionedObject(unversionedLvl1V2))
                    .hash;

                const crdtV2: OneTest$CRDTRecursive = {
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V2Hash
                };

                await storeVersionedObjectCRDT(crdtV2, storeCrdtV1Result.hash);

                // Third version of the CRDT
                const unversionedLvl2V3: OneTest$RecursiveUnversionedLvl2 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl2',
                    str: 'lvl2V3',
                    num: 3,
                    listStrOne: ['6', '7', '10'],
                    listStrApp: ['b', 'c', 'e', 'x'],
                    listNumApp: [2, 3, 7, 8]
                };
                const unversionedLvl2V3Hash = (await storeUnversionedObject(unversionedLvl2V3))
                    .hash;

                const unversionedLvl1V3: OneTest$RecursiveUnversionedLvl1 = {
                    $type$: 'OneTest$RecursiveUnversionedLvl1',
                    str: 'lvl1V3',
                    num: 33,
                    listStrOne: ['66', '77', '100'],
                    listStrApp: ['bb', 'cc', 'ee', 'xx'],
                    listNumApp: [22, 33, 77, 88],
                    unversionedLvl2: unversionedLvl2V3Hash
                };
                const unversionedLvl1V3Hash = (await storeUnversionedObject(unversionedLvl1V3))
                    .hash;

                const crdtV3: OneTest$CRDTRecursive = {
                    $type$: 'OneTest$CRDTRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V3Hash
                };

                // Use the base hash of the first version of the CRDT, to simulate an async use-case
                await storeVersionedObjectCRDT(crdtV3, storeCrdtV1Result.hash);

                const crdtMergeResult = (
                    await getObjectByIdObj({
                        $type$: 'OneTest$CRDTRecursive',
                        id: 'merge_crdt_async'
                    })
                ).obj;

                // Check the result of the CRDT merge
                expect(crdtMergeResult.id).equal(
                    'merge_crdt_async',
                    'proper object has been fetched'
                );

                // Check the result of the CRDT merge level 1 reference to unversioned child
                const lvl1MergeResult = await getObjectWithType(crdtMergeResult.unversionedLvl1);
                expect(lvl1MergeResult.str).equal(
                    'lvl1V3',
                    'the latest stored value should be the result for crdt-register fields'
                );
                expect(lvl1MergeResult.num).equal(
                    33,
                    'the latest stored value should be the result for crdt-register fields'
                );
                expect(lvl1MergeResult.listStrApp).to.have.same.members([
                    'bb',
                    'dd',
                    'ee',
                    'ff',
                    'xx'
                ]);
                expect(lvl1MergeResult.listStrOne).to.have.same.members([
                    '44',
                    '55',
                    '66',
                    '77',
                    '100'
                ]);
                expect(lvl1MergeResult.listNumApp).to.have.same.members([22, 44, 55, 66, 77, 88]);

                // Check the result of the CRDT merge level 2 reference to unversioned child
                const lvl2MergeResult = await getObjectWithType(lvl1MergeResult.unversionedLvl2);
                expect(lvl2MergeResult.str).equal(
                    'lvl2V3',
                    'the latest stored value should be the result for crdt-register fields'
                );
                expect(lvl2MergeResult.num).equal(
                    3,
                    'the latest stored value should be the result for crdt-register fields'
                );
                expect(lvl2MergeResult.listStrApp).to.have.same.members(['b', 'd', 'e', 'f', 'x']);
                expect(lvl2MergeResult.listStrOne).to.have.same.members(['4', '5', '6', '7', '10']);
                expect(lvl2MergeResult.listNumApp).to.have.same.members([2, 4, 5, 6, 7, 8]);
            }
        );
    }
);
