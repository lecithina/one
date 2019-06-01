'use strict';

import { expect } from 'chai';
import { CORE_RECIPES } from '../lib/recipes';
import { convertObjToMicrodata } from '../lib/object-to-microdata';
import { convertMicrodataToObject } from '../lib/microdata-to-object';
import { RECIPES } from './_register-types';
import { ensureRecipeObj } from '../lib/util/type-checks';
import { stringify } from '../lib/util/sorted-stringify';
describe('Object Recipes tests', () => {
  it('should type-check the core recipes', () => {
    for (const recipe of CORE_RECIPES) {
      ensureRecipeObj(recipe);
    }

    expect(true).to.be.true;
  });
  it('should type-check the test recipes', () => {
    for (const recipe of RECIPES) {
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