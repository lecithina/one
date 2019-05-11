'use strict';

/* eslint-disable @typescript-eslint/no-var-requires */

import {expect} from 'chai';

import CoreTypes from '../lib/core-types';
import {convertObjToMicrodata} from '../lib/object-to-microdata';
import {convertMicrodataToObject} from '../lib/microdata-to-object';
import {RECIPES} from './_register-types';
import {ensureRecipeObj} from '../lib/util/type-checks';

import {stringify} from '../lib/util/sorted-stringify';

describe('Object Recipes tests', () => {
    it('should type-check the core recipes', () => {
        for (const recipe/*: RecipeObj*/ of CoreTypes.CORE_RECIPES) {
            // Throws an error if the recipe has a problem
            ensureRecipeObj(recipe);
        }

        expect(true).to.be.true;
    });

    it('should type-check the test recipes', () => {
        for (const recipe/*: RecipeObj*/ of RECIPES) {
            // Throws an error if the recipe has a problem
            ensureRecipeObj(recipe);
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
        for (const recipe/*: RecipeObj*/ of RECIPES) {
            const microdata/*: string*/ = convertObjToMicrodata(recipe);
            const obj/*: RecipeObj*/ = convertMicrodataToObject(microdata);
            expect(stringify(obj)).to.equal(stringify(recipe));
        }
    });
});
