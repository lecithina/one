'use strict';

var _chai = require("chai");

var _coreTypes = require("../lib/core-types");

var _objectToMicrodata = require("../lib/object-to-microdata");

var _microdataToObject = require("../lib/microdata-to-object");

var _registerTypes = require("./_register-types");

var _typeChecks = require("../lib/util/type-checks");

var _sortedStringify = require("../lib/util/sorted-stringify");

describe('Object Recipes tests', () => {
  it('should type-check the core recipes', () => {
    for (const recipe of _coreTypes.CORE_RECIPES) {
      (0, _typeChecks.ensureRecipeObj)(recipe);
    }

    (0, _chai.expect)(true).to.be.true;
  });
  it('should type-check the test recipes', () => {
    for (const recipe of _registerTypes.RECIPES) {
      (0, _typeChecks.ensureRecipeObj)(recipe);
    }

    (0, _chai.expect)(true).to.be.true;
  });
  it('should convert the core recipes to microdata and back', () => {
    for (const recipe of _coreTypes.CORE_RECIPES) {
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