// @flow
'use strict';

/* eslint-disable arrow-parens */

/*::
import type {RecipeObj} from '../lib/object-recipes.js.flow';
 */

const ObjectRecipes = require('../lib/object-recipes.js');

const COLLECTION = ObjectRecipes.COLLECTION;

const RECIPES/*: Array<RecipeObj>*/ = [
    {
        type: 'Recipe',
        name: 'KeyValueMap',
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
                referenceTo: new Set(['KeyValueMapItem']),
                collection: COLLECTION.ARRAY
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'KeyValueMapItem',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'key'
            },
            {
                type: 'RecipeRule',
                itemprop: 'value',
                collection: COLLECTION.BAG
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'NestedKeyValueMap',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                itemprop: 'item',
                collection: COLLECTION.ARRAY,
                rule: [
                    {
                        type: 'RecipeRule',
                        itemprop: 'key'
                    },
                    {
                        type: 'RecipeRule',
                        itemprop: 'value',
                        collection: COLLECTION.BAG
                    }
                ]
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'TypeTest',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'string',
                valueType: 'string',
                collection: COLLECTION.ARRAY
            },
            {
                type: 'RecipeRule',
                itemprop: 'boolean',
                valueType: 'boolean',
                collection: COLLECTION.ARRAY
            },
            {
                type: 'RecipeRule',
                itemprop: 'number',
                valueType: 'number',
                collection: COLLECTION.ARRAY
            },
            {
                type: 'RecipeRule',
                itemprop: 'object',
                valueType: 'object'
                // Setting "collection" is not possible or useful - think about it, you've
                // got the array in JSON format as a result anyway...
            },
            {
                type: 'RecipeRule',
                itemprop: 'Map',
                valueType: 'object',
                // Array of Map objects
                parser: (json/*: string*/) => JSON.parse(json).map(o => new Map(o))
            },
            {
                type: 'RecipeRule',
                itemprop: 'Set',
                valueType: 'object',
                // Array of Set objects
                parser: (json/*: string*/) => JSON.parse(json).map(o => new Set(o))
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'Email',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'messageID',
                isId: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'from',
                referenceTo: new Set(['Person']),
                // It is indeed possible for an email to have more than one From address.
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'to',
                referenceTo: new Set(['Person']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'cc',
                referenceTo: new Set(['Person']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'date',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'subject'
            },
            {
                type: 'RecipeRule',
                itemprop: 'html',
                clobLink: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'text',
                clobLink: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'attachment',
                blobLink: true,
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'rawEmail',
                blobLink: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'ImapAccount',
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
                valueType: 'boolean'
            },
            {
                type: 'RecipeRule',
                itemprop: 'tlsOptions',
                valueType: 'object'  // i.e. JSON
            },
            {
                type: 'RecipeRule',
                itemprop: 'autotls'
            },
            {
                type: 'RecipeRule',
                itemprop: 'xoauth'
            },
            {
                type: 'RecipeRule',
                itemprop: 'xoauth2'
            },
            {
                type: 'RecipeRule',
                itemprop: 'connTimeout',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'authTimeout',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'keepalive',
                valueType: 'object'  // i.e. JSON
            },
            {
                type: 'RecipeRule',
                itemprop: 'delimiter'
            },
            {
                type: 'RecipeRule',
                itemprop: 'fetchChunkSize',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'fetchChunkDelay',
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                itemprop: 'mailbox',
                referenceTo: new Set(['Mailbox']),
                collection: COLLECTION.BAG
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'Mailbox',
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
                referenceTo: new Set(['KeyValueMap'])
            },
            {
                type: 'RecipeRule',
                itemprop: 'email',
                referenceTo: new Set(['Email']),
                collection: COLLECTION.BAG
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'ReferenceTest',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'versionedRef',
                referenceTo: new Set(['*']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'idRef',
                referenceTo: new Set(['*']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'clob',
                clobLink: true,
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'blob',
                blobLink: true,
                collection: COLLECTION.BAG
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'VersionedReferenceTest',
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
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'idRef',
                referenceTo: new Set(['*']),
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'clob',
                clobLink: true,
                collection: COLLECTION.BAG
            },
            {
                type: 'RecipeRule',
                itemprop: 'blob',
                blobLink: true,
                collection: COLLECTION.BAG
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'Matryoschka',
        rule: [
            {
                type: 'RecipeRule',
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                itemprop: 'child',
                referenceTo: new Set(['Matryoschka']),
                collection: COLLECTION.BAG
            }
        ]
    }
];

module.exports.RECIPES = RECIPES;

module.exports.addTestTypes = function () {
    RECIPES.forEach((recipe/*: RecipeObj*/) => {
        if (!ObjectRecipes.hasType(recipe.name)) {
            ObjectRecipes.addRecipe(recipe);
        }
    });
};
