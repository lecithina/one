// @flow
'use strict';

import type {RecipeObj} from '../src/core-types.js';

const expect = require('chai').expect;

const CoreTypes = require('../lib/core-types.js');
const TestTypes = require('./_register-types.js');
// const ObjectRecipes = require('../lib/object-recipes.js');
const TypeChecks = require('../lib/type-checks.js');

describe('Object Recipes tests', () => {
    it('should type-check the core recipes', () => {
        for (const [, recipe]: [string, RecipeObj] of CoreTypes.RECIPES.entries()) {
            // Throws an error if the recipe has a problem
            TypeChecks.ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should type-check the test recipes', () => {
        for (const recipe: RecipeObj of TestTypes.RECIPES) {
            // Throws an error if the recipe has a problem
            TypeChecks.ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });
});
