'use strict';

/* eslint-disable arrow-parens, @typescript-eslint/no-var-requires,jsdoc/require-returns */

export interface OneTest$KeyValueMapObj {
    type: 'OneTest$KeyValueMap';
}

export interface OneTest$NestedKeyValueMapObj {
    type: 'OneTest$NestedKeyValueMap';
}

export interface OneTest$NestedReferenceTestObj {
    type: 'OneTest$NestedReferenceTest';
}

export interface OneTest$TypeTestObj {
    type: 'OneTest$TypeTest';
    string?: string[];
    boolean?: boolean[];
    number?: number[];
    object?: AnyObject;
    Map?: Map<any, any>[];
    Set?: Set<any>[];
}

export interface OneTest$EmailObj {
    type: 'OneTest$Email';
    messageID: string;
    subject?: string;
    from?: Array<{type: 'ReferenceToId', idHash: string}>;
    to?: Array<{type: 'ReferenceToId', idHash: string}>;
    date?: number;
    html?: {type: 'ReferenceToClob', hash: string};
    text?: {type: 'ReferenceToBlob', hash: string};
    rawEmail?: {type: 'ReferenceToBlob', hash: string};
    attachment?: Array<{type:'ReferenceToBlob', hash: string}>;
}

export interface OneTest$ImapAccountObj extends AnyObject {
    type: 'OneTest$ImapAccount';
}

export interface OneTest$MailboxObj extends AnyObject {
    type: 'OneTest$Mailbox';
}

export interface OneTest$ReferenceTestObj {
    type: 'OneTest$ReferenceTest';
    versionedRef?: ReferenceObj[];
    unversionedRef?: ReferenceObj[];
    idRef?: ReferenceToIdObj[];
    clob?: ReferenceToClobObj[];
    blob?: ReferenceToBlobObj[];
}

export interface OneTest$VersionedReferenceTestObj {
    type: 'OneTest$VersionedReferenceTest';
    name: string;
    versionedRef?: Array<{type: 'Reference', hash: string}>;
    unversionedRef?: Array<{type: 'Reference', hash: string}>;
    idRef?: Array<{type: 'ReferenceToId', idHash: string}>;
    clob?: string[];
    blob?: string[];
}

export interface OneTest$MatryoschkaObj {
    type: 'OneTest$Matryoschka';
    name?: string;
    child?: Array<{type: 'Reference', hash: string} | OneTest$MatryoschkaObj>;
}

export interface OneTest$IdPropIsReference {
    type: 'OneTest$IdPropIsReference';
    id1: Array<{type: 'Reference', hash: string} | {type: 'Person', email: string}>;
    id2: Array<{inner: {type: 'Reference', hash: string} | {type: 'Person', email: string}}>;
    data: string[];
}

export interface OneTest$TestVersionedObj {
    type: 'OneTest$TestVersioned';
    id: string[];
    data: string[];
}

export interface OneTest$TestUnversionedObj {
    type: 'OneTest$TestUnversioned';
    data: string[];
}

export interface OneTest$ClobAttachmentObj {
    type: 'OneTest$ClobAttachment';
    dataType: string;
    data: {type: 'ReferenceToClob', hash: string};
}

export interface OneTest$BlobAttachmentObj {
    type: 'OneTest$BlobAttachment';
    dataType: string;
    data: {type: 'ReferenceToBlob', hash: string};
}

import * as CoreTypes from '../lib/core-types';
import * as ObjectRecipes from '../lib/object-recipes';
import {
    AnyObject,
    RecipeObj,
    ReferenceObj,
    ReferenceToBlobObj,
    ReferenceToClobObj,
    ReferenceToIdObj
} from '../src/core-types';

export const RECIPES: ReadonlyArray<RecipeObj> = [
    {
        type: 'Recipe',
        name: 'OneTest$KeyValueMap',
        rule: [
            {
                itemprop: 'name'
            },
            {
                itemprop: 'keyJsType',
                optional: true
            },
            {
                itemprop: 'valueJsType',
                optional: true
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
                valueType: 'Map',
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'Set',
                valueType: 'Set',
                list: CoreTypes.ORDERED_BY.APP,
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
                clobReference: true,
                optional: true
            },
            {
                itemprop: 'text',
                blobReference: true,
                optional: true
            },
            {
                itemprop: 'attachment',
                blobReference: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'rawEmail',
                blobReference: true,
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
                clobReference: true,
                list: CoreTypes.ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'blob',
                blobReference: true,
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
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'clob',
                clobReference: true,
                list: CoreTypes.ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'blob',
                blobReference: true,
                list: CoreTypes.ORDERED_BY.APP,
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
                clobReference: true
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
                blobReference: true
            }
        ]
    }
];

export const VERSIONED_OBJECTS: string[] = RECIPES.reduce(
    (arr: string[], recipe: RecipeObj) => {
        if (recipe.rule.some(rule => rule.isId === true)) {
            arr.push(recipe.name);
        }

        return arr;
    },
    []
);

/**
 * @returns {void}
 */
export function addTestTypes () {
    RECIPES.forEach(/** @param {RecipeObj} recipe*/ recipe => {
        if (!ObjectRecipes.hasRecipe(recipe.name)) {
            ObjectRecipes.addRecipeToRuntime(recipe);
        }
    });
}
