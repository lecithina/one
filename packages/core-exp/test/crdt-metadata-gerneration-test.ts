import {expect} from 'chai';
import {start} from '../lib/logger';
import {getObjectByIdObj} from '../lib/storage';
import {storeUnversionedObject, getObjectWithType} from '../lib/storage-unversioned-objects';
import type {SHA256Hash} from '../lib/util/type-checks';
import type {Recipe, CRDTMetaData} from '../lib/recipes';
import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import {generateCrdtMetaRecipe} from '../lib/crdt-recipes';
import {CRDT_IMPLEMENTATION_NAMES} from '../lib/crdt/CRDTRegistry';
import {LWWSet} from '../lib/crdt/LWWSet';
import {LWWRegister} from '../lib/crdt/LWWRegister';
import {ORRegister} from '../lib/crdt/ORRegister';
import {ORSet} from '../lib/crdt/ORSet';
import * as StorageTestInit from './_helpers';
import {initCrdtModules, storeVersionedObjectCRDT} from './_helpers-crdt';

/**
 *  These CRDT tests check that the CRDT recipe and metadata generation works as expected.
 */

// Load the logger module - it will listen on the MessageBus and log certain events
start({types: ['error']});

// -------------------- Types & Recipes --------------------
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        OneTest$GenerationUnversionedLevel1: OneTest$GenerationUnversionedLevel1;
        OneTest$GenerationUnversionedLevel2: OneTest$GenerationUnversionedLevel2;
    }

    export interface OneCrdtObjectInterfaces {
        OneTest$CRDTGenerationRecursive: OneTest$CRDTGenerationRecursive;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTGenerationRecursive: Pick<OneTest$CRDTGenerationRecursive, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTGenerationRecursiveMeta: OneTest$CRDTGenerationRecursiveMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTGenerationRecursive: OneTest$CRDTGenerationRecursiveMeta;
    }
}

interface OneTest$CRDTGenerationRecursive {
    $type$: 'OneTest$CRDTGenerationRecursive';
    id: string;
    unversionedLvl1: SHA256Hash<OneTest$GenerationUnversionedLevel1>;
}

const OneTest$CRDTGenerationRecursiveRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTGenerationRecursive',
    crdtConfig: new Map([
        ['unversionedLvl1.unversionedLvl2.listStrOne', CRDT_IMPLEMENTATION_NAMES.LWWSet]
    ]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'unversionedLvl1',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneTest$GenerationUnversionedLevel1'])
            }
        }
    ]
};

interface OneTest$CRDTGenerationRecursiveMeta
    extends CRDTMetaData<OneTest$CRDTGenerationRecursive> {
    $type$: 'OneTest$CRDTGenerationRecursiveMeta';
}

interface OneTest$GenerationUnversionedLevel1 {
    $type$: 'OneTest$GenerationUnversionedLevel1';
    listStrOne: string[];
    listStrApp: string[];
    unversionedLvl2: SHA256Hash<OneTest$GenerationUnversionedLevel2>;
}

const OneTest$GenerationUnversionedLevel1Recipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$GenerationUnversionedLevel1',
    rule: [
        {
            itemprop: 'unversionedLvl2',
            itemtype: {
                type: 'referenceToObj',
                allowedTypes: new Set(['OneTest$GenerationUnversionedLevel2'])
            }
        },
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        },
        {
            itemprop: 'listStrApp',
            itemtype: {type: 'bag', item: {type: 'string'}}
        }
    ]
};

interface OneTest$GenerationUnversionedLevel2 {
    $type$: 'OneTest$GenerationUnversionedLevel2';
    listStrOne: string[];
    listStrApp: string[];
}

const OneTest$GenerationUnversionedLevel2Recipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$GenerationUnversionedLevel2',
    rule: [
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        },
        {
            itemprop: 'listStrApp',
            itemtype: {type: 'bag', item: {type: 'string'}}
        }
    ]
};

const CRDT_TEST_RECIPES: Recipe[] = [
    OneTest$CRDTGenerationRecursiveRecipe,
    OneTest$GenerationUnversionedLevel1Recipe,
    OneTest$GenerationUnversionedLevel2Recipe
];

// ---------------------- Tests ----------------------
describe(
    'CRDT recursive suite. The purpose of the suite is to check rather the CRDT' +
        ' implementation works recursively in the desired use-cases.',
    () => {
        before(async () => {
            await StorageTestInit.init();
            await initCrdtModules();

            CRDT_TEST_RECIPES.forEach(recipe => {
                if (!hasRecipe(recipe.name)) {
                    addRecipeToRuntime(recipe);
                }
            });
        });
        after(() => StorageTestInit.deleteTestDB());

        it.only('should generate and register the right meta recipes', async () => {
            const generatedCrdtMetaRecipe: Recipe = generateCrdtMetaRecipe(
                OneTest$CRDTGenerationRecursiveRecipe,
                'OneTest$CRDTGenerationRecursiveMeta'
            );
            // check if the crdtConfig from the parent was probably applied in the generation.

            const unversionedLvl2_listStrOne_rules =
                // @ts-ignore
                generatedCrdtMetaRecipe.rule[1].itemtype.rules[1].itemtype.rules[0].itemtype
                    .rules[0].itemtype.rules;

            /* eslint-disable @typescript-eslint/no-unsafe-call, no-console */
            const isLWWSetRecipeRule = LWWSet.checkRecipeRules(unversionedLvl2_listStrOne_rules);

            console.log('isLWWSet', isLWWSetRecipeRule);
            console.log(
                'isLWWRegister',
                LWWRegister.checkRecipeRules(unversionedLvl2_listStrOne_rules)
            );
            console.log('isORSet', ORSet.checkRecipeRules(unversionedLvl2_listStrOne_rules));
            console.log(
                'isORRegister',
                ORRegister.checkRecipeRules(unversionedLvl2_listStrOne_rules)
            );
            /* eslint-enable @typescript-eslint/no-unsafe-call, no-console */

            // expect(isLWWSetRecipeRule).to.be.true;
            [generatedCrdtMetaRecipe].forEach(recipe => {
                if (!hasRecipe(recipe.name)) {
                    addRecipeToRuntime(recipe);
                }
            });
        });

        it(
            'Synchronous test: Should store 2 versions of crdt and check unversioned children are' +
                ' being treated recursively as CRDTs',
            async () => {
                // First Version of the CRDT
                const unversionedLvl2V1: OneTest$GenerationUnversionedLevel2 = {
                    $type$: 'OneTest$GenerationUnversionedLevel2',
                    listStrOne: ['1', '2', '3'],
                    listStrApp: ['a', 'b', 'c']
                };
                const unversionedLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
                    .hash;
                const unversionedLvl1V1: OneTest$GenerationUnversionedLevel1 = {
                    $type$: 'OneTest$GenerationUnversionedLevel1',
                    listStrOne: ['11', '22', '33'],
                    listStrApp: ['aa', 'bb', 'cc'],
                    unversionedLvl2: unversionedLvl2V1Hash
                };

                const unversionedLvl1V1Hash = (await storeUnversionedObject(unversionedLvl1V1))
                    .hash;

                const crdtV1: OneTest$CRDTGenerationRecursive = {
                    $type$: 'OneTest$CRDTGenerationRecursive',
                    id: 'merge_crdt',
                    unversionedLvl1: unversionedLvl1V1Hash
                };

                const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtV1);
                // Second version of the CRDT
                const unversionedLvl2V2: OneTest$GenerationUnversionedLevel2 = {
                    $type$: 'OneTest$GenerationUnversionedLevel2',
                    listStrOne: ['2', '4', '5', '6'],
                    listStrApp: ['b', 'd', 'e', 'f']
                };
                const unversionedLvl2V2Hash = (await storeUnversionedObject(unversionedLvl2V2))
                    .hash;

                const unversionedLvl1V2: OneTest$GenerationUnversionedLevel1 = {
                    $type$: 'OneTest$GenerationUnversionedLevel1',
                    listStrOne: ['22', '44', '55', '66'],
                    listStrApp: ['bb', 'dd', 'ee', 'ff'],
                    unversionedLvl2: unversionedLvl2V2Hash
                };
                const unversionedLvl1V2Hash = (await storeUnversionedObject(unversionedLvl1V2))
                    .hash;

                const crdtV2: OneTest$CRDTGenerationRecursive = {
                    $type$: 'OneTest$CRDTGenerationRecursive',
                    id: 'merge_crdt',
                    unversionedLvl1: unversionedLvl1V2Hash
                };
                await storeVersionedObjectCRDT(crdtV2, storeCrdtV1Result.hash);

                const crdtMergeResult = (
                    await getObjectByIdObj({
                        $type$: 'OneTest$CRDTGenerationRecursive',
                        id: 'merge_crdt'
                    })
                ).obj;

                // Check the result of the CRDT merge
                expect(crdtMergeResult.id).equal('merge_crdt', 'proper object has been fetched');

                // Check the result of the CRDT merge level 1 reference to unversioned child
                const lvl1MergeResult = await getObjectWithType(crdtMergeResult.unversionedLvl1);
                expect(lvl1MergeResult.listStrApp).to.have.same.members(
                    ['bb', 'dd', 'ee', 'ff'],
                    'one value kept from V1, other 2 from V2'
                );
                expect(lvl1MergeResult.listStrOne).to.have.same.members(
                    ['22', '44', '55', '66'],
                    'one value kept from V1, other 2 from V2'
                );

                // Check the result of the CRDT merge level 2 reference to unversioned child
                const lvl2MergeResult = await getObjectWithType(lvl1MergeResult.unversionedLvl2);

                expect(lvl2MergeResult.listStrApp).to.have.same.members(
                    ['b', 'd', 'e', 'f'],
                    'crdt-set impl merge result should be the concatanation of the arrays'
                );
                expect(lvl2MergeResult.listStrOne).to.have.same.members(
                    ['2', '4', '5', '6'],
                    'crdt-set impl merge result should be the concatanation of the arrays'
                );
            }
        );

        it(
            'Asynchronous test: Should store 2 versions of crdt and check unversioned children are' +
                ' being treated recursively as CRDTs',
            async () => {
                // First Version of the CRDT
                const unversionedLvl2V1: OneTest$GenerationUnversionedLevel2 = {
                    $type$: 'OneTest$GenerationUnversionedLevel2',
                    listStrOne: ['1', '2', '3'],
                    listStrApp: ['a', 'b', 'c']
                };
                const unversionedLvl2V1Hash = (await storeUnversionedObject(unversionedLvl2V1))
                    .hash;

                const unversionedLvl1V1: OneTest$GenerationUnversionedLevel1 = {
                    $type$: 'OneTest$GenerationUnversionedLevel1',
                    listStrOne: ['11', '22', '33'],
                    listStrApp: ['aa', 'bb', 'cc'],
                    unversionedLvl2: unversionedLvl2V1Hash
                };
                const unversionedLvl1V1Hash = (await storeUnversionedObject(unversionedLvl1V1))
                    .hash;

                const crdtV1: OneTest$CRDTGenerationRecursive = {
                    $type$: 'OneTest$CRDTGenerationRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V1Hash
                };

                const storeCrdtV1Result = await storeVersionedObjectCRDT(crdtV1);

                // Second version of the CRDT
                const unversionedLvl2V2: OneTest$GenerationUnversionedLevel2 = {
                    $type$: 'OneTest$GenerationUnversionedLevel2',
                    listStrOne: ['2', '4', '5', '6'],
                    listStrApp: ['b', 'd', 'e', 'f']
                };
                const unversionedLvl2V2Hash = (await storeUnversionedObject(unversionedLvl2V2))
                    .hash;

                const unversionedLvl1V2: OneTest$GenerationUnversionedLevel1 = {
                    $type$: 'OneTest$GenerationUnversionedLevel1',
                    listStrOne: ['22', '44', '55', '66'],
                    listStrApp: ['bb', 'dd', 'ee', 'ff'],
                    unversionedLvl2: unversionedLvl2V2Hash
                };
                const unversionedLvl1V2Hash = (await storeUnversionedObject(unversionedLvl1V2))
                    .hash;

                const crdtV2: OneTest$CRDTGenerationRecursive = {
                    $type$: 'OneTest$CRDTGenerationRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V2Hash
                };

                await storeVersionedObjectCRDT(crdtV2, storeCrdtV1Result.hash);

                // Third version of the CRDT
                const unversionedLvl2V3: OneTest$GenerationUnversionedLevel2 = {
                    $type$: 'OneTest$GenerationUnversionedLevel2',
                    listStrOne: ['6', '7', '10'],
                    listStrApp: ['b', 'c', 'e', 'x']
                };
                const unversionedLvl2V3Hash = (await storeUnversionedObject(unversionedLvl2V3))
                    .hash;

                const unversionedLvl1V3: OneTest$GenerationUnversionedLevel1 = {
                    $type$: 'OneTest$GenerationUnversionedLevel1',
                    listStrOne: ['66', '77', '100'],
                    listStrApp: ['bb', 'cc', 'ee', 'xx'],
                    unversionedLvl2: unversionedLvl2V3Hash
                };
                const unversionedLvl1V3Hash = (await storeUnversionedObject(unversionedLvl1V3))
                    .hash;

                const crdtV3: OneTest$CRDTGenerationRecursive = {
                    $type$: 'OneTest$CRDTGenerationRecursive',
                    id: 'merge_crdt_async',
                    unversionedLvl1: unversionedLvl1V3Hash
                };

                // Use the base hash of the first version of the CRDT, to simulate an async use-case
                await storeVersionedObjectCRDT(crdtV3, storeCrdtV1Result.hash);

                const crdtMergeResult = (
                    await getObjectByIdObj({
                        $type$: 'OneTest$CRDTGenerationRecursive',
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

                // Check the result of the CRDT merge level 2 reference to unversioned child
                const lvl2MergeResult = await getObjectWithType(lvl1MergeResult.unversionedLvl2);

                expect(lvl2MergeResult.listStrApp).to.have.same.members(['b', 'd', 'e', 'f', 'x']);
                expect(lvl2MergeResult.listStrOne).to.have.same.members(['4', '5', '6', '7', '10']);
            }
        );
    }
);
