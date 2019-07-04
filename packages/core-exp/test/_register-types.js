"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.addTestTypes = addTestTypes;
exports.VERSIONED_OBJECTS = exports.RECIPES = void 0;

var _objectRecipes = require("../lib/object-recipes");

var _recipes = require("../lib/recipes");

const RECIPES = [{
  type: 'Recipe',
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
  type: 'Recipe',
  name: 'OneTest$NestedReferenceTest',
  rule: [{
    itemprop: 'name'
  }, {
    itemprop: 'reference',
    referenceTo: new Set(['*']),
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
      referenceTo: new Set(['*']),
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
      referenceTo: new Set(['*']),
      list: _recipes.ORDERED_BY.ONE
    }]
  }]
}, {
  type: 'Recipe',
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
  type: 'Recipe',
  name: 'OneTest$Email',
  rule: [{
    itemprop: 'messageID',
    isId: true
  }, {
    itemprop: 'from',
    idReferenceTo: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'to',
    idReferenceTo: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'cc',
    idReferenceTo: new Set(['Person']),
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
    clobReference: true,
    optional: true
  }, {
    itemprop: 'text',
    blobReference: true,
    optional: true
  }, {
    itemprop: 'attachment',
    blobReference: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'rawEmail',
    blobReference: true,
    optional: true
  }]
}, {
  type: 'Recipe',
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
    idReferenceTo: new Set(['OneTest$Mailbox']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  type: 'Recipe',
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
    referenceTo: new Set(['OneTest$KeyValueMap']),
    optional: true
  }, {
    itemprop: 'email',
    referenceTo: new Set(['OneTest$Email']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$ReferenceTest',
  rule: [{
    itemprop: 'versionedRef',
    referenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'unversionedRef',
    referenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'idRef',
    idReferenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'clob',
    clobReference: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }, {
    itemprop: 'blob',
    blobReference: true,
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$VersionedReferenceTest',
  rule: [{
    itemprop: 'name',
    isId: true
  }, {
    itemprop: 'versionedRef',
    referenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'unversionedRef',
    referenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'idRef',
    idReferenceTo: new Set(['*']),
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'clob',
    clobReference: true,
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }, {
    itemprop: 'blob',
    blobReference: true,
    list: _recipes.ORDERED_BY.APP,
    optional: true
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$Matryoschka',
  rule: [{
    itemprop: 'name',
    optional: true
  }, {
    itemprop: 'child',
    referenceTo: new Set(['OneTest$Matryoschka']),
    list: _recipes.ORDERED_BY.ONE,
    optional: true
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$IdPropIsReference',
  rule: [{
    itemprop: 'id1',
    isId: true,
    referenceTo: new Set(['Person']),
    list: _recipes.ORDERED_BY.ONE
  }, {
    itemprop: 'data',
    list: _recipes.ORDERED_BY.ONE
  }]
}, {
  type: 'Recipe',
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
  type: 'Recipe',
  name: 'OneTest$TestUnversioned',
  rule: [{
    itemprop: 'data',
    list: _recipes.ORDERED_BY.ONE
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$ClobAttachment',
  rule: [{
    itemprop: 'dataType',
    valueType: 'string'
  }, {
    itemprop: 'data',
    clobReference: true
  }]
}, {
  type: 'Recipe',
  name: 'OneTest$BlobAttachment',
  rule: [{
    itemprop: 'dataType',
    valueType: 'string'
  }, {
    itemprop: 'data',
    blobReference: true
  }]
}, {
  type: 'Recipe',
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