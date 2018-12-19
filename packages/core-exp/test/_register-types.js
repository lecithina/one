// @flow
'use strict';

/* eslint-disable arrow-parens */

/*::
import type {RecipeObj, RecipeRule} from '../lib/core-types.js.flow';
 */

const CoreTypes = require('../lib/core-types.js');
const ObjectRecipes = require('../lib/object-recipes.js');

const RECIPES/*: Array<RecipeObj>*/ = [
    {
        type: 'Recipe',
        name: 'OneTest$KeyValueMap',
        rule: [
            {
                itemprop: 'name'
            },
            {
                itemprop: 'keyJsType'
            },
            {
                itemprop: 'valueJsType'
            },
            {
                itemprop: 'item',
                rule: [
                    {
                        itemprop: 'key'
                    },
                    {
                        itemprop: 'value',
                        list: CoreTypes.ORDERED_BY.ONE
                    }
                ],
                list: CoreTypes.ORDERED_BY.APP
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$NestedKeyValueMap',
        rule: [
            {
                itemprop: 'name'
            },
            {
                itemprop: 'item',
                list: CoreTypes.ORDERED_BY.APP,
                rule: [
                    {
                        itemprop: 'key'
                    },
                    {
                        itemprop: 'value',
                        list: CoreTypes.ORDERED_BY.ONE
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
                itemprop: 'name'
            },
            {
                itemprop: 'reference',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'preorderedReferenceItem',
                list: CoreTypes.ORDERED_BY.APP,
                optional: true,
                rule: [
                    // Tests having the same itemprop name more than once in a nested object,
                    // which is allowed if it is on different levels of the object
                    {
                        itemprop: 'name'
                    },
                    {
                        itemprop: 'nestedReference1',
                        referenceTo: new Set(['*']),
                        list: CoreTypes.ORDERED_BY.ONE
                    }
                ]
            },
            {
                itemprop: 'unorderedReferenceItem',
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true,
                rule: [
                    {
                        itemprop: 'name'
                    },
                    {
                        itemprop: 'nestedReference2',
                        referenceTo: new Set(['*']),
                        list: CoreTypes.ORDERED_BY.ONE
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
                itemprop: 'string',
                valueType: 'string',
                regexp: /^[\w"'\s]*$/,
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'boolean',
                valueType: 'boolean',
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'number',
                valueType: 'number',
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'object',
                valueType: 'object',
                optional: true
                // Setting "list" is not possible or useful - think about it, you've
                // got the array in JSON format as a result anyway...
            },
            {
                itemprop: 'Map',
                valueType: 'object',
                // Array of Map objects
                parser: (json/*: string*/) => JSON.parse(json).map(o => new Map(o)),
                optional: true
            },
            {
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
                itemprop: 'messageID',
                isId: true
            },
            {
                itemprop: 'from',
                idReferenceTo: new Set(['Person']),
                // It is indeed possible for an email to have more than one From address.
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'to',
                idReferenceTo: new Set(['Person']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'cc',
                idReferenceTo: new Set(['Person']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'date',
                valueType: 'number',
                optional: true
            },
            {
                itemprop: 'subject',
                optional: true
            },
            {
                itemprop: 'html',
                clobLink: true,
                optional: true
            },
            {
                itemprop: 'text',
                clobLink: true,
                optional: true
            },
            {
                itemprop: 'attachment',
                blobLink: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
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
                itemprop: 'email'
            },
            {
                itemprop: 'host',
                isId: true
            },
            {
                itemprop: 'user',
                isId: true
            },
            {
                itemprop: 'password'
            },
            {
                itemprop: 'port',
                valueType: 'number'
            },
            {
                itemprop: 'tls',
                valueType: 'boolean',
                optional: true
            },
            {
                itemprop: 'tlsOptions',
                valueType: 'object',
                optional: true
            },
            {
                itemprop: 'autotls',
                optional: true
            },
            {
                itemprop: 'xoauth',
                optional: true
            },
            {
                itemprop: 'xoauth2',
                optional: true
            },
            {
                itemprop: 'connTimeout',
                valueType: 'number',
                optional: true
            },
            {
                itemprop: 'authTimeout',
                valueType: 'number',
                optional: true
            },
            {
                itemprop: 'keepalive',
                valueType: 'object',
                optional: true
            },
            {
                itemprop: 'delimiter',
                optional: true
            },
            {
                itemprop: 'fetchChunkSize',
                valueType: 'number',
                optional: true
            },
            {
                itemprop: 'fetchChunkDelay',
                valueType: 'number',
                optional: true
            },
            {
                itemprop: 'mailbox',
                idReferenceTo: new Set(['OneTest$Mailbox']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$Mailbox',
        rule: [
            {
                itemprop: 'account',
                isId: true
            },
            {
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'uidValidity',
                valueType: 'number'
            },
            {
                itemprop: 'uidEmailBlobMap',
                referenceTo: new Set(['OneTest$KeyValueMap']),
                optional: true
            },
            {
                itemprop: 'email',
                referenceTo: new Set(['OneTest$Email']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$ReferenceTest',
        rule: [
            {
                itemprop: 'versionedRef',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'clob',
                clobLink: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'blob',
                blobLink: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$VersionedReferenceTest',
        rule: [
            {
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'versionedRef',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'clob',
                clobLink: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'blob',
                blobLink: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$Matryoschka',
        rule: [
            {
                itemprop: 'name',
                optional: true
            },
            {
                itemprop: 'child',
                referenceTo: new Set(['OneTest$Matryoschka']),
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$IdPropIsReference',
        rule: [
            // To be able to test ID properties that are Reference objects - and throw in arrays
            {
                itemprop: 'id1',
                isId: true,
                referenceTo: new Set(['Person']),
                list: CoreTypes.ORDERED_BY.ONE
            },
            // To be able to test references hidden in nested objects
            // TODO At this point ID properties cannot be nested objects
            // {
            //     itemprop: 'id2',
            //     isId: true,
            //     rule: [
            //         {
            //             itemprop: 'inner',
            //             referenceTo: new Set(['Person']),
            //             list: CoreTypes.ORDERED_BY.ONE
            //         }
            //     ]
            // },
            {
                itemprop: 'data',
                list: CoreTypes.ORDERED_BY.ONE
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TestVersioned',
        rule: [
            {
                itemprop: 'id',
                isId: true,
                // To be able to test a versioned type where an ID property is an array
                list: CoreTypes.ORDERED_BY.ONE
            },
            {
                itemprop: 'data',
                list: CoreTypes.ORDERED_BY.ONE
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TestUnversioned',
        rule: [
            {
                itemprop: 'data',
                list: CoreTypes.ORDERED_BY.ONE
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$ClobAttachment',
        rule: [
            {
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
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
                itemprop: 'dataType',
                valueType: 'string'
            },
            {
                itemprop: 'data',
                blobLink: true
            }
        ]
    }
];

module.exports.RECIPES = RECIPES;

module.exports.VERSIONED_OBJECTS = RECIPES.reduce(
    (arr/*: Array<string>*/, recipe/*: RecipeObj*/)/*: Array<string>*/ => {
        if (recipe.rule.some((rule/*: RecipeRule*/)/*: boolean*/ => rule.isId === true)) {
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
