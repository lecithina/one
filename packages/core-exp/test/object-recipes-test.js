// @flow
'use strict';

import type {RecipeObj} from '../src/core-types.js';

const expect = require('chai').expect;

const CoreTypes = require('../lib/core-types.js');
// const ObjectRecipes = require('../lib/object-recipes.js');
const TypeChecks = require('../lib/type-checks.js');

describe('Recipes tests', () => {
    it('should type-check the core recipes', () => {
        for (const [, recipe]: [string, RecipeObj] of CoreTypes.RECIPES.entries()) {
            // Throws an error if the recipe has a problem
            TypeChecks.ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });
});
