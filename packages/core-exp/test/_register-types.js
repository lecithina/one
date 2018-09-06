// @flow
'use strict';

/* eslint-disable arrow-parens */

/*::
import type {RecipeObj, RecipeRuleObj} from '../lib/core-types.js.flow';
 */

const ObjectRecipes = require('../lib/object-recipes.js');

const LIST_OPTIONS = ObjectRecipes.LIST_OPTIONS;

const RECIPES/*: Array<RecipeObj>*/ = [
    {
        type: 'Recipe',
        name: 'OneTest$KeyValueMap',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                itemprop: 'valuesAreArrays',
                valueType: 'boolean'
            },
            {
                type: 'RecipeRule',
                itemprop: 'keyJsType'
            },
            {
                type: 'RecipeRule',
                itemprop: 'valueJsType'
            },
            {
                type: 'RecipeRule',
                itemprop: 'item',
                referenceTo: new Set(['OneTest$KeyValueMapItem']),
                list: LIST_OPTIONS.ORDERED_BY_APP
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$KeyValueMapItem',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'key'
            },
            {
                type: 'RecipeRule',
                itemprop: 'value',
                list: LIST_OPTIONS.ORDERED_BY_ONE
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$NestedKeyValueMap',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                itemprop: 'item',
                list: LIST_OPTIONS.ORDERED_BY_APP,
                rule: [
                    {
                        type: 'RecipeRule',
                        itemprop: 'key'
                    },
                    {
                        type: 'RecipeRule',
                        itemprop: 'value',
                        list: LIST_OPTIONS.ORDERED_BY_ONE
                    }
                ]
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$NestedReferenceTest',
        rule: [
            // Test having the same itemprop "name" in different nesting levels
            {
                type: 'RecipeRule',
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                itemprop: 'reference',
                referenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'preorderedReferenceItem',
                list: LIST_OPTIONS.ORDERED_BY_APP,
                optional: true,
                rule: [
                    // Tests having the same itemprop name more than once in a nested object,
                    // which is allowed if it is on different levels of the object
                    {
                        type: 'RecipeRule',
                        itemprop: 'name'
                    },
                    {
                        type: 'RecipeRule',
                        itemprop: 'nestedReference1',
                        referenceTo: new Set(['*']),
                        list: LIST_OPTIONS.ORDERED_BY_ONE
                    }
                ]
            },
            {
                type: 'RecipeRule',
                itemprop: 'unorderedReferenceItem',
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true,
                rule: [
                    {
                        type: 'RecipeRule',
                        itemprop: 'name'
                    },
                    {
                        type: 'RecipeRule',
                        itemprop: 'nestedReference2',
                        referenceTo: new Set(['*']),
                        list: LIST_OPTIONS.ORDERED_BY_ONE
                    }
                ]
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TypeTest',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'string',
                valueType: 'string',
                regexp: /^\w*$/,
                list: LIST_OPTIONS.ORDERED_BY_APP,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'boolean',
                valueType: 'boolean',
                list: LIST_OPTIONS.ORDERED_BY_APP,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'number',
                valueType: 'number',
                list: LIST_OPTIONS.ORDERED_BY_APP,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'object',
                valueType: 'object',
                optional: true
                // Setting "list" is not possible or useful - think about it, you've
                // got the array in JSON format as a result anyway...
            },
            {
                type: 'RecipeRule',
                itemprop: 'Map',
                valueType: 'object',
                // Array of Map objects
                parser: (json/*: string*/) => JSON.parse(json).map(o => new Map(o)),
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'Set',
                valueType: 'object',
                // Array of Set objects
                parser: (json/*: string*/) => JSON.parse(json).map(o => new Set(o)),
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$Email',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'messageID',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'from',
                idReferenceTo: new Set(['Person']),
                // It is indeed possible for an email to have more than one From address.
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'to',
                idReferenceTo: new Set(['Person']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'cc',
                idReferenceTo: new Set(['Person']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'date',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'subject',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'html',
                clobLink: true,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'text',
                clobLink: true,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'attachment',
                blobLink: true,
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'rawEmail',
                blobLink: true,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$ImapAccount',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'email'
            },
            {
                type: 'RecipeRule',
                itemprop: 'host',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'user',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'password'
            },
            {
                type: 'RecipeRule',
                itemprop: 'port',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'tls',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'tlsOptions',
                valueType: 'object',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'autotls',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'xoauth',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'xoauth2',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'connTimeout',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'authTimeout',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'keepalive',
                valueType: 'object',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'delimiter',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'fetchChunkSize',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'fetchChunkDelay',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'mailbox',
                idReferenceTo: new Set(['OneTest$Mailbox']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$Mailbox',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'account',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'uidValidity',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'uidEmailBlobMap',
                referenceTo: new Set(['OneTest$KeyValueMap']),
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'email',
                referenceTo: new Set(['OneTest$Email']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$ReferenceTest',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'versionedRef',
                referenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'clob',
                clobLink: true,
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'blob',
                blobLink: true,
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$VersionedReferenceTest',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'versionedRef',
                referenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'clob',
                clobLink: true,
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'blob',
                blobLink: true,
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$Matryoschka',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'child',
                referenceTo: new Set(['OneTest$Matryoschka']),
                list: LIST_OPTIONS.ORDERED_BY_ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TestVersioned',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'start',
                valueType: 'number',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'date',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'value'
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TestUnversioned',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'start',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'date',
                valueType: 'number',
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'value'
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$ClobAttachment',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
                type: 'RecipeRule',
                itemprop: 'data',
                clobLink: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$BlobAttachment',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
                type: 'RecipeRule',
                itemprop: 'data',
                blobLink: true
            }
        ]
    }
];

module.exports.RECIPES = RECIPES;

module.exports.VERSIONED_OBJECTS = RECIPES.reduce(
    (arr/*: string[]*/, recipe/*: RecipeObj*/)/*: string[]*/ => {
        if (recipe.rule.some((rule/*: RecipeRuleObj*/)/*: boolean*/ => rule.isId === true)) {
            arr.push(recipe.name);
        }

        return arr;
    },
    []
);

module.exports.addTestTypes = function () {
    RECIPES.forEach((recipe/*: RecipeObj*/) => {
        if (!ObjectRecipes.hasRecipe(recipe.name)) {
            ObjectRecipes.temporarilyAddRecipeToRuntime(recipe);
        }
    });
};
