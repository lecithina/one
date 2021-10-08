import {expect} from 'chai';
import {start} from '../lib/logger';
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
import {initCrdtModules} from './_helpers-crdt';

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
        OneTest$CRDTGeneration: OneTest$CRDTGeneration;
        OneTest$CRDTGenerationRecursive: OneTest$CRDTGenerationRecursive;
    }

    export interface OneCrdtIdObjectInterfaces {
        OneTest$CRDTGeneration: Pick<OneTest$CRDTGeneration, '$type$' | 'id'>;
        OneTest$CRDTGenerationRecursive: Pick<OneTest$CRDTGenerationRecursive, '$type$' | 'id'>;
    }

    export interface OneCrdtMetaObjectInterfaces {
        OneTest$CRDTGenerationMeta: OneTest$CRDTGenerationMeta;
        OneTest$CRDTGenerationRecursiveMeta: OneTest$CRDTGenerationRecursiveMeta;
    }

    export interface OneCrdtToMetaObjectInterfaces {
        OneTest$CRDTGeneration: OneTest$CRDTGenerationMeta;
        OneTest$CRDTGenerationRecursive: OneTest$CRDTGenerationRecursiveMeta;
    }
}

interface OneTest$CRDTGeneration {
    $type$: 'OneTest$CRDTGeneration';
    id: string;
    listStrOne: string[];
}

const OneTest$CRDTGenerationRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'OneTest$CRDTGeneration',
    crdtConfig: new Map([['listStrOne', CRDT_IMPLEMENTATION_NAMES.LWWSet]]),
    rule: [
        {
            itemprop: 'id',
            itemtype: {type: 'string'},
            isId: true
        },
        {
            itemprop: 'listStrOne',
            itemtype: {type: 'array', item: {type: 'string'}}
        }
    ]
};

interface OneTest$CRDTGenerationMeta extends CRDTMetaData<OneTest$CRDTGeneration> {
    $type$: 'OneTest$CRDTGenerationMeta';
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
    OneTest$CRDTGenerationRecipe,
    OneTest$CRDTGenerationRecursiveRecipe,
    OneTest$GenerationUnversionedLevel1Recipe,
    OneTest$GenerationUnversionedLevel2Recipe
];

// ---------------------- Tests ----------------------
describe('CRDT check if the metadata generation works.', () => {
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

    it('should generate and register the right meta recipes', async () => {
        const generatedCrdtMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneTest$CRDTGenerationRecipe,
            'OneTest$CRDTGenerationMeta'
        );

        const listStrOne_rules =
            // @ts-ignore
            generatedCrdtMetaRecipe.rule[1].itemtype.rules[1].itemtype.rules;
        const isLWWSetRecipeRule = LWWSet.checkRecipeRules(listStrOne_rules);
        expect(isLWWSetRecipeRule).to.be.true;
    });

    it('should generate and register the right meta recipes for children', async () => {
        const generatedCrdtMetaRecipe: Recipe = generateCrdtMetaRecipe(
            OneTest$CRDTGenerationRecursiveRecipe,
            'OneTest$CRDTGenerationRecursiveMeta'
        );
        /* eslint-disable @typescript-eslint/no-unsafe-call, no-console */

        // check if the crdtConfig did not apply to the first level.
        const unversionedLvl1_listStrOne_rules =
            // @ts-ignore
            generatedCrdtMetaRecipe.rule[1].itemtype.rules[1].itemtype.rules[1].itemtype.rules;

        const isOrSetRecipeRule = ORSet.checkRecipeRules(unversionedLvl1_listStrOne_rules);
        console.log('isORSet', isOrSetRecipeRule);
        console.log(
            'isLWWRegister',
            LWWRegister.checkRecipeRules(unversionedLvl1_listStrOne_rules)
        );
        console.log('isLWWSet', LWWSet.checkRecipeRules(unversionedLvl1_listStrOne_rules));
        console.log('isORRegister', ORRegister.checkRecipeRules(unversionedLvl1_listStrOne_rules));
        expect(isOrSetRecipeRule).to.be.true;

        // check if the crdtConfig did apply to the second level.
        const unversionedLvl2_listStrOne_rules =
            // @ts-ignore
            generatedCrdtMetaRecipe.rule[1].itemtype.rules[1].itemtype.rules[0].itemtype.rules[0]
                .itemtype.rules;

        const isLWWSetRecipeRule = LWWSet.checkRecipeRules(unversionedLvl2_listStrOne_rules);

        console.log('isLWWSet', isLWWSetRecipeRule);
        console.log(
            'isLWWRegister',
            LWWRegister.checkRecipeRules(unversionedLvl2_listStrOne_rules)
        );
        console.log('isORSet', ORSet.checkRecipeRules(unversionedLvl2_listStrOne_rules));
        console.log('isORRegister', ORRegister.checkRecipeRules(unversionedLvl2_listStrOne_rules));
        /* eslint-enable @typescript-eslint/no-unsafe-call, no-console */

        expect(isLWWSetRecipeRule).to.be.true;
        [generatedCrdtMetaRecipe].forEach(recipe => {
            if (!hasRecipe(recipe.name)) {
                addRecipeToRuntime(recipe);
            }
        });
    });
});
