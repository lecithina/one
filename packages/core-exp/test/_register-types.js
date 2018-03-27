// @flow
'use strict';

const ObjectRecipes = require('../lib/object-recipes.js');

module.exports.addTestTypes = function () {

    if (!ObjectRecipes.hasType('KeyValueMap')) {
        ObjectRecipes.addRecipe({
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
                    sequenceMatters: true,
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('KeyValueMapItem')) {
        ObjectRecipes.addRecipe({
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
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('NestedKeyValueMap')) {
        ObjectRecipes.addRecipe({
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
                    sequenceMatters: true,
                    multiple: true,
                    rule: [
                        {
                            type: 'RecipeRule',
                            itemprop: 'key'
                        },
                        {
                            type: 'RecipeRule',
                            itemprop: 'value',
                            multiple: true
                        }
                    ]
                }
            ]
        });
    }

    // See JsTypeStringsType for allowed types
    // JsTypeStringsType = 'string' | 'boolean' | 'number' | 'object';
    if (!ObjectRecipes.hasType('TypeTest')) {
        ObjectRecipes.addRecipe({
            type: 'Recipe',
            name: 'TypeTest',
            rule: [
                {
                    type: 'RecipeRule',
                    itemprop: 'string',
                    valueType: 'string',
                    multiple: true,
                    sequenceMatters: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'boolean',
                    valueType: 'boolean',
                    multiple: true,
                    sequenceMatters: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'number',
                    valueType: 'number',
                    multiple: true,
                    sequenceMatters: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'object',
                    valueType: 'object'
                    // multiple: true is not possible or useful - think about it, you've got the
                    // array in JSON format as a result anyway...
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'Map',
                    valueType: 'object',
                    // Array of Map objects
                    parser: json => JSON.parse(json).map(o => new Map(o))
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'Set',
                    valueType: 'object',
                    // Array of Set objects
                    parser: json => JSON.parse(json).map(o => new Set(o))
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('Email')) {
        ObjectRecipes.addRecipe({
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
                    referenceTo: new Set(['Reference', 'Person']),
                    // It is indeed possible for an email to have more than one From address.
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'to',
                    referenceTo: new Set(['Reference', 'Person']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'cc',
                    referenceTo: new Set(['Reference', 'Person']),
                    multiple: true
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
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'rawEmail',
                    blobLink: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('ImapAccount')) {
        ObjectRecipes.addRecipe({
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
                    referenceTo: new Set(['Reference', 'Mailbox']),
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('Mailbox')) {
        ObjectRecipes.addRecipe({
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
                    referenceTo: new Set(['Reference', 'KeyValueMap'])
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'email',
                    referenceTo: new Set(['Reference', 'Email']),
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('ReferenceTest')) {
        ObjectRecipes.addRecipe({
            type: 'Recipe',
            name: 'ReferenceTest',
            rule: [
                {
                    type: 'RecipeRule',
                    itemprop: 'versionedRef',
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'unversionedRef',
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'idRef',
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'clob',
                    clobLink: true,
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'blob',
                    blobLink: true,
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('VersionedReferenceTest')) {
        ObjectRecipes.addRecipe({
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
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'unversionedRef',
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'idRef',
                    referenceTo: new Set(['Reference', '*']),
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'clob',
                    clobLink: true,
                    multiple: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'blob',
                    blobLink: true,
                    multiple: true
                }
            ]
        });
    }

    if (!ObjectRecipes.hasType('Matryoschka')) {
        ObjectRecipes.addRecipe({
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
                    referenceTo: new Set(['Reference', 'Matryoschka']),
                    multiple: true
                }
            ]
        });
    }

};
