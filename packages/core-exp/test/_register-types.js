"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.addTestTypes = addTestTypes;
exports.VERSIONED_OBJECTS = exports.RECIPES = void 0;

var _objectRecipes = require("../lib/object-recipes");

var _recipes = require("../lib/recipes");

const SharedNamedRuleRef1 = {
  itemprop: 'inheritRuleProp1',
  rule: [{
    itemprop: 'override1',
    inheritFromNamedRule: 'NamedRuleForTest'
  }]
};
const SharedNamedRuleRef2 = {
  itemprop: 'inheritRuleProp2',
  rule: [{
    itemprop: 'override2',
    inheritFromNamedRule: 'NamedRuleForTest'
  }]
};
const RECIPES = [{
  $type$: 'Recipe',
  name: 'OneTest$KeyValueMap',
  rule: [{
    itemprop: 'name'
  }, {
    itemprop: 'keyJsType',
    optional: true
  }, {
    itemprop: 'valueJsType',
    optional: true
  }, {
    itemprop: 'item',
    list: _recipes.ORDERED_BY.APP,
    rule: [{
      itemprop: 'key'
    }, {
      itemprop: 'value',
      list: _recipes.ORDERED_BY.ONE
    }]
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$NestedReferenceTest',
  rule: [{
    itemprop: 'name'
  }, {
    itemprop: 'reference',
    referenceToObj: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'preorderedReferenceItem',
    list: _recipes.ORDERED_BY.APP,
    optional: true,
    rule: [{
      itemprop: 'name'
    }, {
      itemprop: 'nestedReference1',
      referenceToObj: new Set(['*']),
      list: _recipes.ORDERED_BY.ONE
    }]
  }, {
    itemprop: 'unorderedReferenceItem',
    list: _recipes.ORDERED_BY.ONE,
    optional: true,
    rule: [{
      itemprop: 'name'
    }, {
      itemprop: 'nestedReference2',
      referenceToObj: new Set(['*']),
      list: _recipes.ORDERED_BY.ONE
    }]
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$TypeTest',
  rule: [{
    itemprop: 'string',
    valueType: 'string',
    regexp: /^[\w"'\s]*$/,
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'boolean',
    valueType: 'boolean',
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'number',
    valueType: 'number',
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'object',
    valueType: 'object',
    optional: true
  }, {
    itemprop: 'Map',
    valueType: 'Map',
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'Set',
    valueType: 'Set',
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$Email',
  rule: [{
    itemprop: 'messageID',
    isId: true
  }, {
    itemprop: 'from',
    referenceToId: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'to',
    referenceToId: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'cc',
    referenceToId: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'date',
    valueType: 'number',
    optional: true
  }, {
    itemprop: 'subject',
    optional: true
  }, {
    itemprop: 'html',
    referenceToClob: true,
    optional: true
  }, {
    itemprop: 'text',
    referenceToBlob: true,
    optional: true
  }, {
    itemprop: 'attachment',
    referenceToBlob: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'rawEmail',
    referenceToBlob: true,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$ImapAccount',
  rule: [{
    itemprop: 'email'
  }, {
    itemprop: 'host',
    isId: true
  }, {
    itemprop: 'user',
    isId: true
  }, {
    itemprop: 'password'
  }, {
    itemprop: 'port',
    valueType: 'number'
  }, {
    itemprop: 'tls',
    valueType: 'boolean',
    optional: true
  }, {
    itemprop: 'tlsOptions',
    valueType: 'object',
    optional: true
  }, {
    itemprop: 'autotls',
    optional: true
  }, {
    itemprop: 'xoauth',
    optional: true
  }, {
    itemprop: 'xoauth2',
    optional: true
  }, {
    itemprop: 'connTimeout',
    valueType: 'number',
    optional: true
  }, {
    itemprop: 'authTimeout',
    valueType: 'number',
    optional: true
  }, {
    itemprop: 'keepalive',
    valueType: 'object',
    optional: true
  }, {
    itemprop: 'delimiter',
    optional: true
  }, {
    itemprop: 'fetchChunkSize',
    valueType: 'number',
    optional: true
  }, {
    itemprop: 'fetchChunkDelay',
    valueType: 'number',
    optional: true
  }, {
    itemprop: 'mailbox',
    referenceToId: new Set(['OneTest$Mailbox']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$Mailbox',
  rule: [{
    itemprop: 'account',
    isId: true
  }, {
    itemprop: 'name',
    isId: true
  }, {
    itemprop: 'uidValidity',
    valueType: 'number'
  }, {
    itemprop: 'uidEmailBlobMap',
    referenceToObj: new Set(['OneTest$KeyValueMap']),
    optional: true
  }, {
    itemprop: 'email',
    referenceToObj: new Set(['OneTest$Email']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$ReferenceTest',
  rule: [{
    itemprop: 'versionedRef',
    referenceToObj: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'unversionedRef',
    referenceToObj: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'idRef',
    referenceToId: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'clob',
    referenceToClob: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'blob',
    referenceToBlob: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$VersionedReferenceTest',
  rule: [{
    itemprop: 'name',
    isId: true
  }, {
    itemprop: 'versionedRef',
    referenceToObj: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'unversionedRef',
    referenceToObj: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'idRef',
    referenceToId: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'clob',
    referenceToClob: true,
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'blob',
    referenceToBlob: true,
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$Matryoschka',
  rule: [{
    itemprop: 'name',
    optional: true
  }, {
    itemprop: 'child',
    referenceToObj: new Set(['OneTest$Matryoschka']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$IdPropIsReference',
  rule: [{
    itemprop: 'id1',
    isId: true,
    referenceToObj: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE
  }, {
    itemprop: 'data',
    list: _recipes.ORDERED_BY.ONE
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$TestVersioned',
  rule: [{
    itemprop: 'id',
    isId: true,
    list: _recipes.ORDERED_BY.ONE
  }, {
    itemprop: 'data',
    list: _recipes.ORDERED_BY.ONE
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$TestUnversioned',
  rule: [{
    itemprop: 'data',
    list: _recipes.ORDERED_BY.ONE
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$ClobAttachment',
  rule: [{
    itemprop: 'dataType',
    valueType: 'string'
  }, {
    itemprop: 'data',
    referenceToClob: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$BlobAttachment',
  rule: [{
    itemprop: 'dataType',
    valueType: 'string'
  }, {
    itemprop: 'data',
    referenceToBlob: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$IdPropNestedNames',
  rule: [{
    itemprop: 'propertyName',
    list: _recipes.ORDERED_BY.ONE,
    isId: true
  }, {
    itemprop: 'otherName',
    isId: true
  }, {
    itemprop: 'nested',
    list: _recipes.ORDERED_BY.ONE,
    rule: [{
      itemprop: 'nestedItem',
      optional: true
    }, {
      itemprop: 'propertyName'
    }]
  }, {
    itemprop: 'thirdIdProp',
    list: _recipes.ORDERED_BY.ONE,
    isId: true
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$ImploderRecipe',
  rule: [{
    itemprop: 'prop1',
    valueType: 'string'
  }, {
    itemprop: 'nestedObject',
    optional: true,
    name: 'nestedObjectProp',
    list: _recipes.ORDERED_BY.APP,
    rule: [{
      itemprop: 'nestedProp1',
      optional: true
    }, {
      itemprop: 'nestedReference',
      referenceToObj: new Set(['*']),
      optional: true
    }]
  }]
}, {
  $type$: 'Recipe',
  name: 'OneTest$Inherit1Recipe',
  rule: [{
    itemprop: 'namedRuleProp1',
    name: 'NamedRuleForTest',
    rule: [{
      itemprop: 'namedRuleItem1'
    }]
  }, SharedNamedRuleRef1, SharedNamedRuleRef2]
}, {
  $type$: 'Recipe',
  name: 'OneTest$Inherit2Recipe',
  rule: [{
    itemprop: 'namedRuleProp2',
    name: 'NamedRuleForTest',
    rule: [{
      itemprop: 'namedRuleItem2'
    }]
  }, SharedNamedRuleRef1, SharedNamedRuleRef2]
}];
exports.RECIPES = RECIPES;
const VERSIONED_OBJECTS = RECIPES.reduce((arr, recipe) => {
  if (recipe.rule.some(rule => rule.isId === true)) {
    arr.push(recipe.name);
  }

  return arr;
}, []);
exports.VERSIONED_OBJECTS = VERSIONED_OBJECTS;

function addTestTypes() {
  RECIPES.forEach(recipe => {
    if (!(0, _objectRecipes.hasRecipe)(recipe.name)) {
      (0, _objectRecipes.addRecipeToRuntime)(recipe);
    }
  });
}