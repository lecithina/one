"use strict";

var _chai = require("chai");

var _microdataToObject = require("../lib/microdata-to-object");

var _objectToMicrodata = require("../lib/object-to-microdata");

var _recipes = require("../lib/recipes");

var _sortedStringify = require("../lib/util/sorted-stringify");

var _recipeChecks = require("../lib/util/recipe-checks");

var _registerTypes = require("./_register-types");

describe('Object Recipes tests', () => {
  it('should type-check the core recipes', () => {
    for (const recipe of _recipes.CORE_RECIPES) {
      (0, _recipeChecks.ensureRecipeObj)(recipe);
    }

    (0, _chai.expect)(true).to.be.true;
  });
  it('should type-check the test recipes', () => {
    for (const recipe of _registerTypes.RECIPES) {
      (0, _recipeChecks.ensureRecipeObj)(recipe);
    }

    (0, _chai.expect)(true).to.be.true;
  });
  it('should convert the core recipes to microdata and back', () => {
    for (const recipe of _recipes.CORE_RECIPES) {
      const microdata = (0, _objectToMicrodata.convertObjToMicrodata)(recipe);
      const obj = (0, _microdataToObject.convertMicrodataToObject)(microdata);
      (0, _chai.expect)((0, _sortedStringify.stringify)(obj)).to.equal((0, _sortedStringify.stringify)(recipe));
    }
  });
  it('should convert the test recipes to microdata and back', () => {
    for (const recipe of _registerTypes.RECIPES) {
      const microdata = (0, _objectToMicrodata.convertObjToMicrodata)(recipe);
      const obj = (0, _microdataToObject.convertMicrodataToObject)(microdata);
      (0, _chai.expect)((0, _sortedStringify.stringify)(obj)).to.equal((0, _sortedStringify.stringify)(recipe));
    }
  });
});