/* eslint-disable @typescript-eslint/no-var-requires */

import {expect} from 'chai';
import {convertMicrodataToObject} from '../lib/microdata-to-object';
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import {CORE_RECIPES} from '../lib/recipes';
import {stringify} from '../lib/util/sorted-stringify';
import {ensureRecipeObj} from '../lib/util/recipe-checks';
import {addCoreRecipesToRuntime, removeCoreRecipesFromRuntime} from '../lib/object-recipes';
import {RECIPES} from './_register-types';

describe('Object Recipes tests', () => {
    before(addCoreRecipesToRuntime);
    after(removeCoreRecipesFromRuntime);
    it('should type-check the core recipes', () => {
        for (const recipe of CORE_RECIPES) {
            // Throws an error if the recipe has a problem
            ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should type-check the test recipes', () => {
        for (const recipe of RECIPES) {
            // Throws an error if the recipe has a problem
            ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should convert the core recipes to microdata and back', () => {
        for (const recipe of CORE_RECIPES) {
            const microdata = convertObjToMicrodata(recipe);
            const obj = convertMicrodataToObject(microdata);
            expect(stringify(obj)).to.equal(stringify(recipe));
        }
    });

    it('should convert the test recipes to microdata and back', () => {
        for (const recipe of RECIPES) {
            const microdata = convertObjToMicrodata(recipe);
            const obj = convertMicrodataToObject(microdata);
            expect(stringify(obj)).to.equal(stringify(recipe));
        }
    });
});
