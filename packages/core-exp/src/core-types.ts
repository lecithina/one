'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module defines the core ONE object types. It has the type definitions as well as the
 * recipes.
 *
 * **The module deliberately does not import any other module.** This ensures that there are no
 * cyclic imports (type imports don't count, they don't exist any more at runtime).
 * @module
 */

import {Recipe} from 'types';

/**
 * The allowed values for {@link RecipeRule}'s property `list` for list properties (i.e. more
 * than one value for the given `itemprop`). Leave the property undefined if the value is not a
 * list but a single value.
 *
 * Background/reason: The same elements but a different order will produce a different SHA-256
 * hash of the content! Here is when you tell one that this is what is intended or not.
 *
 * - `ORDERED_BY.ONE`: When converting an array of values to microdata the result will be
 * alphabetically ordered to impose a reproducible order, in order to guarantee that the same
 * unordered "bag" of data produces the exact same microdata and the exact same SHA-256 hash.
 * This means that an array of the exact same elements in different order is going to lead to a
 * microdata representation that is always the same. IT also means that when reading the ONE
 * object back from storage the order will be whatever the alphabetical sorting of the microdata
 * elements produced, which may be different from the original order when the data was saved.
 *
 * - `ORDERED_BY.APP`: When converting the array of values the order is left as-is. This means
 * that an array of the exact same elements in different order is going to lead to a microdata
 * representation that is different, which leads to a different SHA-256 hash.
 * @static
 * @type {Object}
 * @property {'orderedByONE'} ONE
 * @property {'orderedByApp'} APP
 */
export const ORDERED_BY = {
    ONE: 'orderedByONE',
    APP: 'orderedByApp'
} as const;

/**
 * Declare the private ONE storage for RECIPES. They describe how objects are built and are used
 * to create the Javascript, JSON and the microdata representations of ONE objects.
 *
 * NOTE #1: THE EXAMPLES ARE **WITH** NEWLINES AND INDENTATION FOR READABILITY. The actual
 * output will not have spaces or newlines!
 *
 * NOTE #2: We use "string" instead of "OneObjectTypeNames" as the type for the key throughout
 * the code because we found issues with using the much more concrete union type. For example,
 * checking if a string we get from a random source (such as storage) is a known type already
 * leads to (type-related) trouble.
 * @static
 * @type {Recipe[]}
 */
export const CORE_RECIPES: ReadonlyArray<Recipe> = [
    {
        type: 'Recipe',
        name: 'Access',
        rule: [
            {
                itemprop: 'object',
                referenceTo: new Set(['*']),
                isId: true
            },
            {
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'person',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE
            },
            {
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
                list: ORDERED_BY.ONE
            }
        ]
    },

    // EXACT SAME AS 'Access', only the name is different
    {
        type: 'Recipe',
        name: 'AccessMutable',
        rule: [
            {
                itemprop: 'object',
                referenceTo: new Set(['*']),
                isId: true
            },
            {
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'person',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE
            },
            {
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
                list: ORDERED_BY.ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'IdAccess',
        rule: [
            {
                itemprop: 'id',
                idReferenceTo: new Set(['*']),
                isId: true
            },
            {
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'person',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE
            },
            {
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
                list: ORDERED_BY.ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Chum',
        rule: [
            {
                // Every chum is identified by a name.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                // Names of the two instances that can exchange data via this chum.
                // <span itemprop="instance">instance name</span>
                itemprop: 'instance',
                isId: true,
                list: ORDERED_BY.APP  // always 2
            },
            {
                // Person hash of the two persons who can exchange data via this Chum.
                // Also used to authenticate the remote user.
                // <span itemprop="person">personHash</span>
                itemprop: 'person',
                isId: true,
                list: ORDERED_BY.APP,  // always 2
                regexp: /^(undefined|[0-9a-f]{64})$/  // Our type "SHA256Hash"
            },
            {
                // Milliseconds-since 1/1/1970 timestamp
                // <span itemprop="highestRemoteTimestamp">timestamp</span>
                itemprop: 'highestRemoteTimestamp',
                valueType: 'number'
            },
            // The transfer lists cannot be saved as "array of two" (pairs) because they already
            // are arrays (list:'orderedByONE'), and saving them as JSON-encoded strings is not
            // possible since that would prevent the reverse-map updates for the reference links
            // as well as any other hash-link based functionality.
            {
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="AtoBObjects" itemscope itemtype="http://refin.io/Reference">
                //     .... (a reference)
                // </span>
                itemprop: 'AtoBObjects',
                referenceTo: new Set(['*']),
                list: ORDERED_BY.ONE
            },
            {
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="BtoAObjects" itemscope itemtype="http://refin.io/Reference">
                //     .... (a reference)
                // </span>
                itemprop: 'BtoAObjects',
                referenceTo: new Set(['*']),
                list: ORDERED_BY.ONE
            },
            // Transfers of CLOBs/BLOBs (non ONE objects) need to be plain hashes
            {
                // Links to CLOBs or BLOBs
                // <span itemprop="AtoBOther">hash</span>
                itemprop: 'AtoBOther',
                blobReference: true,
                list: ORDERED_BY.ONE
            },
            {
                // Links to CLOBs or BLOBs
                // <span itemprop="BtoAOther">hash</span>
                itemprop: 'BtoAOther',
                blobReference: true,
                list: ORDERED_BY.ONE
            },
            {
                // For logging purposes: List of hashes of files sent for which we did not
                // receive an acknowledgement
                // <span itemprop="unacknowledged">["hash1","hash2"]</span>
                itemprop: 'unacknowledged',
                valueType: 'Set',
                optional: true
            },
            {
                // For logging purposes: statistical data
                // <span itemprop="statistics">{sent:...,received:...}</span>
                itemprop: 'statistics',
                valueType: 'object',
                optional: true
            },
            {
                // For logging purposes: List of errors raised by importer or exporter
                // <span itemprop="errors">["..."]</span>
                itemprop: 'errors',
                valueType: 'object',
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Group',
        rule: [
            {
                // <span itemprop="name">${name}</a>
                itemprop: 'name',
                isId: true
            },
            {
                // <span itemprop="personId" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${person-idHash}</a>
                // </span>
                itemprop: 'personId',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY.ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Instance',
        rule: [
            {
                // Every instance is identified by name, which should be unique per user.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                // The owner of the app represented by its person ID.
                // <span itemprop="ownerId" itemscope itemtype="http://refin.io/ReferenceToId">
                //   <span itemprop="idHash">${hash}</a>
                // </span>
                itemprop: 'ownerId',
                idReferenceTo: new Set(['Person']),
                isId: true
            },
            {
                // Reference to Recipe objects.
                // <span itemprop="recipe" itemscope itemtype="http://refin.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                // </span>
                itemprop: 'recipe',
                referenceTo: new Set(['Recipe']),
                list: ORDERED_BY.ONE
            },
            {
                // Reference to Module objects.
                // <span itemprop="module" itemscope itemtype="http://refin.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                // </span>
                itemprop: 'module',
                referenceTo: new Set(['Module']),
                list: ORDERED_BY.ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'InstanceOptions',
        rule: [
            {
                // Every instance belongs to an owner which can be identified by its email
                // <span itemprop="email">some-email</span>
                itemprop: 'email',
                valueType: 'string',
                isId: true
            },
            {
                // Every instance is identified by name, which should be unique per user.
                // <span itemprop="instanceName">some-name</span>
                itemprop: 'instanceName',
                valueType: 'string',
                isId: true
            },
            {
                // If `true` and the instance does not yet exist
                // it is created, including all directories. If `false` and the instance does not
                // exist the promise is rejected with an error. <span
                // itemprop="createIfMissing">true-or-false</span>
                itemprop: 'createIfMissing',
                valueType: 'boolean',
                optional: true
            },
            {
                // For filesystem based storage (node.js) the directory
                // where this ONE instances can store and read its objects. On browsers the name of
                // the IndexedDB database, if this is not set a default of "OneDB" is used. This
                // option is unused on mobile (react-native). <span
                // itemprop="directory">some-path</span>
                itemprop: 'directory',
                valueType: 'string',
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Module',
        rule: [
            {
                // The name should include namespace-components. The name is what other scripts use
                // to call (import) this module's code.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                // <span itemprop="version">0.1</span>
                itemprop: 'version',
                optional: true
            },
            {
                // <span itemprop="provides">types provided by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'provides',
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                // <span itemprop="requires">types required by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'requires',
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                // Pointer to a Javascript file stored as CLOB and named for its crypto-hash
                // <span itemprop="code">${hash}</span>
                itemprop: 'code',
                clobReference: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Person',
        rule: [
            {
                // <span itemprop="email">winfried@mail.com</span>
                itemprop: 'email',
                isId: true
            },
            {
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                optional: true
            },
            {
                // SHA-256 hash of a password
                // <span itemprop="secret">secret to authenticate</span>
                itemprop: 'secret',
                regexp: /^[0-9a-f]{64}$/,  // Our type "SHA256Hash"
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Plan',
        rule: [
            {
                // <span itemprop="parameters">${JSON}</span>
                itemprop: 'parameters'
            },
            {
                // <span itemprop="impureParam">${random}</span>
                itemprop: 'impureParam',
                optional: true
            },
            {
                // <span itemprop="moduleName">${module-name}</span>
                itemprop: 'moduleName'
            },
            {
                itemprop: 'moduleHash',
                referenceTo: new Set(['Module']),
                optional: true
            },
            {
                // Modules for which we have a Module object to point to. These are versioned code
                // modules stored in ONE storage itself.
                itemprop: 'moduleDependency',
                referenceTo: new Set(['Module']),
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                // Modules for which we don't have a hash but only a name. These are 3rd party
                // modules e.g. npm packages but also core ONE library modules.
                // <span itemprop="namedDependency">${string}</span>
                itemprop: 'namedDependency',
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                // The time the Plan object was created (and the Plan started). This cannot be in
                // the Plan object because a time-dependent Plan object and -hash would prevent us
                // from finding out if a Plan with the exact same arguments was previously created.
                // <span itemprop="date">${Date}</span>
                itemprop: 'startTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                valueType: 'number',
                optional: true
            },
            {
                // The time the final Plan object was created (and the Plan ended).
                // <span itemprop="date">${Date}</span>
                itemprop: 'endTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                valueType: 'number',
                optional: true
            },
            {
                // The hashes of Plan objects created by the current Plan. Order will not be
                // preserved, because we assume it may be timing dependent and we don't want
                // such time-based randomness in the results.
                itemprop: 'child',
                referenceTo: new Set(['Plan']),
                list: ORDERED_BY.ONE,
                optional: true
            },
            {
                // The results of the Plan in the form of the creation results of all ONE objects
                // created by that Plan.
                itemprop: 'object',
                list: ORDERED_BY.ONE,
                optional: true,
                rule: [
                    {
                        // A Reference to an object, so that there is a reverse map for each
                        // object pointing back to Plan(End) objects that created it.
                        // <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
                        //   <a itemprop="hash" href="${hash}">${hash}</a>
                        // </span>
                        itemprop: 'reference',
                        referenceTo: new Set(['*'])
                    },
                    {
                        // The ONE type name of the created object
                        // <span itemprop="type">${type}</span>
                        itemprop: 'type'
                    },
                    {
                        // This property is used in Plan's "object" array. In order to recreate
                        // the original Plan result completely "status" (exists, new) needs to be
                        // stored as well for full documentation of the Plan's results.
                        // <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status',
                        regexp: /^(new|exists)$/
                    },
                    {
                        // Only used when the object is versioned
                        // <span itemprop="idHash">${hash}</span>
                        itemprop: 'idHash',
                        regexp: /^[0-9a-f]{64}$/,  // Our type "SHA256Hash"
                        optional: true
                    },
                    {
                        // Only used when the object is versioned
                        // <span itemprop="timestamp">${number}</span>
                        itemprop: 'timestamp',
                        valueType: 'number',
                        optional: true
                    }
                ]
            },
            {
                // The results of the Plan in the form of the creation results of all BLOBs created
                // by that Plan.
                itemprop: 'blob',
                list: ORDERED_BY.ONE,
                optional: true,
                rule: [
                    {
                        // <span itemprop="object" itemscope
                        // itemtype="http://refin.io/ReferenceToBlob">
                        //   <a itemprop="hash" href="${hash}">${hash}</a>
                        // </span>
                        itemprop: 'reference',
                        blobReference: true
                    },
                    {
                        // This property is used in Plan's "object" array. In order to recreate
                        // the original Plan result completely "status" (exists, new) needs to be
                        // stored as well for full documentation of the Plan's results.
                        // <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status',
                        regexp: /^(new|exists)$/
                    }
                ]
            },
            {
                // The results of the Plan in the form of the creation results of all CLOBs created
                // by that Plan.
                itemprop: 'clob',
                list: ORDERED_BY.ONE,
                optional: true,
                rule: [
                    {
                        // <span itemprop="object" itemscope
                        // itemtype="http://refin.io/ReferenceToClob">
                        //   <a itemprop="hash" href="${hash}">${hash}</a>
                        // </span>
                        itemprop: 'reference',
                        clobReference: true
                    },
                    {
                        // This property is used in Plan's "object" array. In order to recreate
                        // the original Plan result completely "status" (exists, new) needs to be
                        // stored as well for full documentation of the Plan's results.
                        // <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status',
                        regexp: /^(new|exists)$/
                    }
                ]
            },
            {
                itemprop: 'errors',
                valueType: 'object',
                optional: true
            },
            {
                // Hashes of the objects actually returned by the Plan-creation function. The
                // function may choose to return only some of the objects it creates, usually
                // because of a hierarchy of created objects only the top-level is of interest to
                // the caller of the Plan. If we returned the flat list of *all* created
                // (hierarchical!) objects it would be confusing to the caller and require extra
                // code to sort it out.
                // NOTE: The actual linking to the objects is achieved with the "object" array
                // property above! This here merely is a list which of those referenced objects were
                // actually returned by the original object creation function, so that if we return
                // a cached result we can limit the returned objects to the same ones. Therefore,
                // this does NOT need to be marked "link: ..." either - it is not actually a link.
                // We assume that the order matters and preserve the original order of the returns.
                // <span itemprop="returns">${hash}</span>
                itemprop: 'returns',
                list: ORDERED_BY.APP,
                regexp: /^[0-9a-f]{64}$/,  // Our type "SHA256Hash"
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Recipe',  // This recipe describes _itself_ :-)
        rule: [
            {
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                isId: true
            },
            {
                itemprop: 'rule',
                name: 'RecipeRule',  // NAMED RULE for recursion
                rule: [
                    {
                        // <span itemprop="itemprop">${itemprop}</span>
                        itemprop: 'itemprop'
                    },
                    {
                        // <span itemprop="makeHref">${true}</span>
                        itemprop: 'makeHref',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        itemprop: 'referenceTo',
                        valueType: 'Set',
                        optional: true
                    },
                    {
                        itemprop: 'idReferenceTo',
                        valueType: 'Set',
                        optional: true
                    },
                    {
                        itemprop: 'blobReference',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        itemprop: 'clobReference',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // <span itemprop="isId">${true}</span>
                        itemprop: 'isId',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // <span itemprop="list">${'orderedByONE'|'orderedByApp'}</span>
                        itemprop: 'list',
                        regexp: /^(orderedByONE|orderedByApp)$/,
                        optional: true
                    },
                    {
                        // <span itemprop="hashLink">${true}</span>
                        itemprop: 'hashLink',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // <span itemprop="idLink">${true}</span>
                        itemprop: 'idLink',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // <span itemprop="clobLink">${true}</span>
                        itemprop: 'clobLink',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // <span itemprop="blobLink">${true}</span>
                        itemprop: 'blobLink',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        // valueType?: ValueTypeStrings
                        // <span itemprop="valueType">...</span>
                        itemprop: 'valueType',
                        regexp: /^(string|boolean|number|regexp|object|Map|Set)$/,
                        optional: true
                    },
                    {
                        // <span itemprop="regexp">${RegExp}</span>
                        itemprop: 'regexp',
                        valueType: 'regexp',
                        optional: true
                    },
                    {
                        // For nested objects
                        itemprop: 'rule',
                        // Inherit everything from the linked rule...
                        inheritFromNamedRule: 'RecipeRule',
                        // ..except that this itemprop is optional
                        optional: true
                    },
                    {
                        itemprop: 'optional',
                        valueType: 'boolean',
                        optional: true
                    },
                    {
                        itemprop: 'name',
                        optional: true
                    },
                    {
                        itemprop: 'inheritFromNamedRule',
                        optional: true
                    }
                ],
                list: ORDERED_BY.APP
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Reference',
        rule: [
            {
                // <a itemprop="hash" href="${hash}">${hash}</a>
                itemprop: 'hash',
                hashLink: true,
                makeHref: true,
                optional: false
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'ReferenceToBlob',
        rule: [
            {
                itemprop: 'hash',
                blobLink: true,
                makeHref: true,
                optional: false
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'ReferenceToClob',
        rule: [
            {
                itemprop: 'hash',
                clobLink: true,
                makeHref: true,
                optional: false
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'ReferenceToId',
        rule: [
            {
                // The ID hash of all the objects the reference points to
                // <span itemprop="idHash">${hash}</span>
                itemprop: 'idHash',
                idLink: true,
                makeHref: true,
                optional: false
            }
        ]
    }
];
