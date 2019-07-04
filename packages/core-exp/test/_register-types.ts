import {Recipe} from '@OneCoreTypes';
import {addRecipeToRuntime, hasRecipe} from '../lib/object-recipes';
import {ORDERED_BY} from '../lib/recipes';

export const RECIPES: ReadonlyArray<Recipe> = [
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
                list: ORDERED_BY.APP,
                rule: [
                    {
                        itemprop: 'key'
                    },
                    {
                        itemprop: 'value',
                        list: ORDERED_BY.ONE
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
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'preorderedReferenceItem',
                list: ORDERED_BY.APP,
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
                        list: ORDERED_BY.ONE
                    }
                ]
            },
            {
                itemprop: 'unorderedReferenceItem',
                list: ORDERED_BY.ONE,
                optional: true,
                rule: [
                    {
                        itemprop: 'name'
                    },
                    {
                        itemprop: 'nestedReference2',
                        referenceTo: new Set(['*']),
                        list: ORDERED_BY.ONE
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
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'boolean',
                valueType: 'boolean',
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'number',
                valueType: 'number',
                list: ORDERED_BY.APP,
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
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'Set',
                valueType: 'Set',
                list: ORDERED_BY.APP,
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
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'to',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'cc',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'clob',
                clobReference: true,
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                itemprop: 'blob',
                blobReference: true,
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'unversionedRef',
                referenceTo: new Set(['*']),
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'idRef',
                idReferenceTo: new Set(['*']),
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'clob',
                clobReference: true,
                list: ORDERED_BY.APP,
                optional: true
            },
            {
                itemprop: 'blob',
                blobReference: true,
                list: ORDERED_BY.APP,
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
                list: ORDERED_BY.ONE,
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
                list: ORDERED_BY.ONE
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
            //             list: ORDERED_BY.ONE
            //         }
            //     ]
            // },
            {
                itemprop: 'data',
                list: ORDERED_BY.ONE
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
                list: ORDERED_BY.ONE
            },
            {
                itemprop: 'data',
                list: ORDERED_BY.ONE
            }
        ]
    },
    {
        type: 'Recipe',
        name: 'OneTest$TestUnversioned',
        rule: [
            {
                itemprop: 'data',
                list: ORDERED_BY.ONE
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
    },
    // This especially tests the microdata-to-id-hash algorithm because there is a property with
    // the same name as an ID property (nested, to make that possible)
    {
        type: 'Recipe',
        name: 'OneTest$IdPropNestedNames',
        rule: [
            {
                itemprop: 'propertyName',
                list: ORDERED_BY.ONE,
                isId: true
            },
            {
                itemprop: 'otherName',
                isId: true
            },
            {
                itemprop: 'nested',
                list: ORDERED_BY.ONE,
                rule: [
                    {
                        itemprop: 'nestedItem',
                        optional: true
                    },
                    {
                        itemprop: 'propertyName'
                    }
                ]
            },
            {
                itemprop: 'thirdIdProp',
                list: ORDERED_BY.ONE,
                isId: true
            }
        ]
    }
];

export const VERSIONED_OBJECTS: string[] = RECIPES.reduce((arr: string[], recipe: Recipe) => {
    if (recipe.rule.some(rule => rule.isId === true)) {
        arr.push(recipe.name);
    }

    return arr;
}, []);

/**
 * @returns {void}
 */
export function addTestTypes(): void {
    RECIPES.forEach(recipe => {
        if (!hasRecipe(recipe.name)) {
            addRecipeToRuntime(recipe);
        }
    });
}
