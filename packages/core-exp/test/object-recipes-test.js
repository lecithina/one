'use strict';

/* eslint-disable @typescript-eslint/no-var-requires */

/*::
import {RecipeObj} from '../lib/core-types.js.flow';
 */

const expect = require('chai').expect;

const CoreTypes = require('../lib/core-types.js');
const {convertObjToMicrodata} = require('../lib/object-to-microdata.js');
const {convertMicrodataToObject} = require('../lib/microdata-to-object.js');
const TestTypes = require('./_register-types.js');
// const ObjectRecipes = require('../lib/object-recipes.js');
const TypeChecks = require('../lib/util/type-checks.js');

const stringify = require('../lib/util/sorted-stringify.js').stringify;

describe('Object Recipes tests', () => {
    it('should type-check the core recipes', () => {
        for (const recipe/*: RecipeObj*/ of CoreTypes.CORE_RECIPES) {
            // Throws an error if the recipe has a problem
            TypeChecks.ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should type-check the test recipes', () => {
        for (const recipe/*: RecipeObj*/ of TestTypes.RECIPES) {
            // Throws an error if the recipe has a problem
            TypeChecks.ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should convert the core recipes to microdata and back', () => {
        for (const recipe/*: RecipeObj*/ of CoreTypes.CORE_RECIPES) {
            const microdata/*: string*/ = convertObjToMicrodata(recipe);
            const obj/*: RecipeObj*/ = convertMicrodataToObject(microdata);
            expect(stringify(obj)).to.equal(stringify(recipe));
        }
    });

    it('should convert the test recipes to microdata and back', () => {
        for (const recipe/*: RecipeObj*/ of TestTypes.RECIPES) {
            const microdata/*: string*/ = convertObjToMicrodata(recipe);
            const obj/*: RecipeObj*/ = convertMicrodataToObject(microdata);
            expect(stringify(obj)).to.equal(stringify(recipe));
        }
    });
});
