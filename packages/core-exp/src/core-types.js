// @flow
'use strict';

import type {RecipeObj} from './object-recipes.js';

// These constants are defined here to avoid a circular module import: module object-recipes.js
// imports the RECIPES Map and is the place where the enum is (and should be) defined that
// uses and exports these string constants.
const ORDERED_BY_ONE = 'orderedByONE';
const ORDERED_BY_APP = 'orderedByApp';

module.exports.ORDERED_BY_ONE = ORDERED_BY_ONE;

module.exports.ORDERED_BY_APP = ORDERED_BY_APP;

/**
 * Declare the private ONE storage for RECIPES. They describe how objects are built and are used
 * to create the Javascript, JSON and the microdata representations of ONE objects.
 *
 * NOTE #1: THE EXAMPLES ARE <b>WITH</b> NEWLINES AND INDENTATION FOR READABILITY. The actual
 * output will not have spaces or newlines!
 *
 * NOTE #2: We use "string" instead of "OneObjectTypeNames" as the Flow type for the key
 * throughout the code because we found issues with using the much more concrete union type. For
 * example, checking if a string we get from a random source (such as storage) is a known type
 * already leads to (type-related) trouble.
 *
 * @private
 * @type {Map.<string, RecipeObj>}
 */
const RECIPES: Map<string, RecipeObj> = new Map([
    {
        type: 'Recipe',
        name: 'Access',
        rule: [
            {
                type: 'RecipeRule',
                // The object hash of the object this access object grants access to.
                // <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'object',
                referenceTo: new Set(['*']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'person',
                // ID reference
                referenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'group',
                // ID reference
                referenceTo: new Set(['Group']),
                list: ORDERED_BY_ONE
            }
        ]
    },

    // EXACT SAME AS 'Access', only the name is different
    {
        type: 'Recipe',
        name: 'AccessMutable',
        rule: [
            {
                type: 'RecipeRule',
                // The object hash of the object this access object grants access to.
                // <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'object',
                referenceTo: new Set(['*']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'person',
                // ID reference
                referenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'group',
                // ID reference
                referenceTo: new Set(['Group']),
                list: ORDERED_BY_ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Chum',
        rule: [
            {
                type: 'RecipeRule',
                // Every chum is identified by a name.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                // Names of the two instances that can exchange data via this chum.
                // <span itemprop="instance">instance name</span>
                itemprop: 'instance',
                isId: true,
                list: ORDERED_BY_APP  // always 2
            },
            {
                type: 'RecipeRule',
                // Person hash of the two persons who can exchange data via this Chum.
                // Also used to authenticate the remote user.
                // <span itemprop="person">personHash</span>
                itemprop: 'person',
                isId: true,
                list: ORDERED_BY_APP  // always 2
            },
            {
                type: 'RecipeRule',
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
                type: 'RecipeRule',
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="AtoBObjects" itemscope itemtype="http://gecko.io/Reference">
                //     .... (id, versioned, unversioned reference)
                // </span>
                itemprop: 'AtoBObjects',
                referenceTo: new Set(['*']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="BtoAObjects" itemscope itemtype="http://gecko.io/Reference">
                //     .... (id, versioned, unversioned reference)
                // </span>
                itemprop: 'BtoAObjects',
                referenceTo: new Set(['*']),
                list: ORDERED_BY_ONE
            },
            // Transfers of CLOBs/BLOBs (non ONE objects) need to be plain hashes
            {
                type: 'RecipeRule',
                // Links to CLOBs or BLOBs
                // <span itemprop="AtoBOther">hash</span>
                itemprop: 'AtoBOther',
                hashLink: true,
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // Links to CLOBs or BLOBs
                // <span itemprop="BtoAOther">hash</span>
                itemprop: 'BtoAOther',
                hashLink: true,
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // For logging purposes: List of hashes of files sent for which we did not
                // receive an acknowledgement
                // <span itemprop="unacknowledged">["hash1","hash2"]</span>
                itemprop: 'unacknowledged',
                valueType: 'object',
                parser: json => new Set(JSON.parse(json)),
                optional: true
            },
            {
                type: 'RecipeRule',
                // For logging purposes: statistical data
                // <span itemprop="statistics">{sent:...,received:...}</span>
                itemprop: 'statistics',
                valueType: 'object',
                optional: true
            },
            {
                type: 'RecipeRule',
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
                type: 'RecipeRule',
                // <span itemprop="name">${name}</a>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="personId" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${person-idHash}</a>
                // </span>
                itemprop: 'personId',
                // ID reference
                referenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Instance',
        rule: [
            {
                type: 'RecipeRule',
                // Every instance is identified by name, which should be unique per user.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                // The owner of the app represented by its person ID.
                // <span itemprop="ownerId" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'ownerId',
                // ID reference
                referenceTo: new Set(['Person']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to Recipe objects.
                // <span itemprop="recipe" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                // </span>
                itemprop: 'recipe',
                referenceTo: new Set(['Recipe']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // Reference to Module objects.
                // <span itemprop="module" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'module',
                referenceTo: new Set(['Module']),
                list: ORDERED_BY_ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Module',
        rule: [
            {
                type: 'RecipeRule',
                // The name should include namespace-components. The name is what other scripts use
                // to call (import) this module's code.
                // <span itemprop="name">some-name</span>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="version">0.1</span>
                itemprop: 'version',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="provides">types provided by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'provides',
                list: ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="requires">types required by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'requires',
                list: ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                // Pointer to a Javascript file stored as CLOB and named for its crypto-hash
                // <span itemprop="code">${hash}</span>
                itemprop: 'code',
                clobLink: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Person',
        rule: [
            {
                type: 'RecipeRule',
                // <span itemprop="email">winfried@mail.com</span>
                itemprop: 'email',
                isId: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                optional: true
            },
            {
                type: 'RecipeRule',
                // SHA-256 hash of a password
                // <span itemprop="secret">secret to authenticate</span>
                itemprop: 'secret',
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Plan',
        rule: [
            {
                type: 'RecipeRule',
                // <span itemprop="parameters">${JSON}</span>
                itemprop: 'parameters'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="moduleName">${module-name}</span>
                itemprop: 'moduleName'
            },
            {
                type: 'RecipeRule',
                itemprop: 'moduleHash',
                referenceTo: new Set(['Module']),
                optional: true
            },
            {
                type: 'RecipeRule',
                // Modules for which we have a Module object to point to. These are versioned code
                // modules stored in ONE storage itself.
                itemprop: 'moduleDependency',
                referenceTo: new Set(['Module']),
                list: ORDERED_BY_ONE,
                optional: true
            },
            {
                type: 'RecipeRule',
                // Modules for which we don't have a hash but only a name. These are 3rd party
                // modules e.g. npm packages but also core ONE library modules.
                // <span itemprop="namedDependency">${string}</span>
                itemprop: 'namedDependency',
                list: ORDERED_BY_ONE,
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'PlanEnd',
        rule: [
            {
                type: 'RecipeRule',
                // The hash of the Plan that this object is for. Objects of this type are written
                // when the respective Plan was successfully completed. Their writing marks the end
                // of the transaction. Plans for which no PlanEnd object exists are considered
                // incomplete and have to be rerun.
                // <span itemprop="plan">${hash}</span>
                itemprop: 'plan'
            },
            {
                type: 'RecipeRule',
                // The time the Plan object was created (and the Plan started). This cannot be in
                // the Plan object because a time-dependent Plan object and -hash would prevent us
                // from finding out if a Plan with the exact same arguments was previously created.
                // <span itemprop="date">${Date}</span>
                itemprop: 'startTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                // The time the PlanEnd object was created (and the Plan ended).
                // <span itemprop="date">${Date}</span>
                itemprop: 'endTime',
                // While it's a "Date", we prefer the representation as integer (the number of
                // milliseconds elapsed since 1 January 1970 00:00:00 UTC). It can easily be
                // converted into a Date object at any time but is much easier to use as an
                // integer, for example to find a minimum or maximum or for sorting dates.
                valueType: 'number'
            },
            {
                type: 'RecipeRule',
                // The hash of Plan objects created by plan (above).
                itemprop: 'child',
                referenceTo: new Set(['Plan']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all versioned
                // objects created by that Plan.
                itemprop: 'objectVersioned',
                list: ORDERED_BY_ONE,
                rule: [
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // A Reference to an object
                        // <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
                        //   <a itemprop="hash" href="${hash}">${hash}</a>
                        //   <span itemprop="id">${hash}</span>
                        // </span>
                        itemprop: 'object',
                        referenceTo: new Set(['*'])
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // The ONE type name of the created object
                        // <span itemprop="objType">${objType}</span>
                        itemprop: 'objType'
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // This property is used in PlanEnd's "object" array. In order to recreate
                        // the original Plan result completely "status" (exists, new) needs to be
                        // stored as well. <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status'
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // This property is used in PlanEnd's "object" array.
                        // <span itemprop="timestamp">${number}</span>
                        itemprop: 'timestamp',
                        valueType: 'number',
                        optional: true
                    }
                ]
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all unversioned
                // objects created by that Plan.
                itemprop: 'objectUnversioned',
                list: ORDERED_BY_ONE,
                rule: [
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // A Reference to an object
                        // <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
                        //   <a itemprop="hash" href="${hash}">${hash}</a>
                        //   <span itemprop="id">${hash}</span>
                        // </span>
                        itemprop: 'object',
                        referenceTo: new Set(['*'])
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // The ONE type name of the created object
                        // <span itemprop="objType">${objType}</span>
                        itemprop: 'objType'
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // This property is used in PlanEnd's "object" array. In order to recreate
                        // the original Plan result completely "status" (new, exists) needs to be
                        // stored as well. <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status'
                    }
                ]
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all CLOBs created
                // by that Plan.
                itemprop: 'clob',
                list: ORDERED_BY_ONE,
                rule: [
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // The hash of a concrete versioned ONE object.
                        // <span itemprop="objHash">${hash}</span>
                        itemprop: 'objHash',
                        // Any concrete(!) (i.e. non-ID) *unversioned* object (hash)
                        clobLink: true
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // This property is used in PlanEnd's "object" array. In order to recreate
                        // the original Plan result completely "status" (new, exists) needs to be
                        // stored as well. <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status'
                    }
                ]
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all BLOBs created
                // by that Plan.
                itemprop: 'blob',
                list: ORDERED_BY_ONE,
                rule: [
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // The hash of a concrete versioned ONE object.
                        // <span itemprop="objHash">${hash}</span>
                        itemprop: 'objHash',
                        // Any concrete(!) (i.e. non-ID) *unversioned* object (hash)
                        blobLink: true
                    },
                    {
                        type: 'RecipeRule',
                        // MANDATORY
                        // This property is used in PlanEnd's "object" array. In order to recreate
                        // the original Plan result completely "status" (new, exists) needs to be
                        // stored as well. <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status'
                    }
                ]
            },
            {
                type: 'RecipeRule',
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
                list: ORDERED_BY_APP,
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Recipe',  // This recipe describes _itself_ :-)
        rule: [
            {
                type: 'RecipeRule',
                // MANDATORY
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
                // MANDATORY
                itemprop: 'rule',
                referenceTo: new Set(['RecipeRule']),
                list: ORDERED_BY_APP
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'RecipeRule',
        rule: [
            {
                type: 'RecipeRule',
                // <span itemprop="itemprop">${itemprop}</span>
                itemprop: 'itemprop'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="makeHref">${true}</span>
                itemprop: 'makeHref',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // type?: Set<OneObjectTypeNames | '*'>,
                // <span itemprop="referenceTo">${...}</span>
                itemprop: 'referenceTo',
                valueType: 'object',
                parser: json => new Set(JSON.parse(json)),
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="isId">${true}</span>
                itemprop: 'isId',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="list">${'orderedByONE'|'orderedByApp'}</span>
                itemprop: 'list',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="hashLink">${true}</span>
                itemprop: 'hashLink',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="idLink">${true}</span>
                itemprop: 'idLink',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="clobLink">${true}</span>
                itemprop: 'clobLink',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="blobLink">${true}</span>
                itemprop: 'blobLink',
                valueType: 'boolean',
                optional: true
            },
            {
                type: 'RecipeRule',
                // valueType?: ValueTypeStrings
                // <span itemprop="valueType">${'string'|'boolean'|'number'|'object'}</span>
                itemprop: 'valueType',
                optional: true
            },
            {
                type: 'RecipeRule',
                // If valueType is 'object' one can have a custom "parser" function that gets the
                // JSON string as argument
                // <span itemprop="parser">...Javascript parser function body code...</span>
                itemprop: 'parser',
                valueType: 'function',
                optional: true
            },
            {
                type: 'RecipeRule',
                // For nested objects
                itemprop: 'rule',
                referenceTo: new Set(['RecipeRule']),
                list: ORDERED_BY_APP,
                optional: true
            },
            {
                type: 'RecipeRule',
                itemprop: 'optional',
                valueType: 'boolean',
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Reference',
        rule: [
            {
                type: 'RecipeRule',
                // VERSIONED object reference: MANDATORY
                // UNVERSIONED object reference: MANDATORY
                // ID object reference: undefined
                // <a itemprop="hash" href="${hash}">${hash}</a>
                itemprop: 'hash',
                hashLink: true,
                makeHref: true,
                optional: true
            },
            {
                type: 'RecipeRule',
                // VERSIONED object reference: MANDATORY
                // UNVERSIONED object reference: undefined
                // ID object reference: MANDATORY
                // The ID hash of the object the reference points to (which is the concrete hash).
                // <span itemprop="id">${hash}</span>
                itemprop: 'id',
                idLink: true,
                optional: true
            }
        ]
    }

    // The .map() saves us from having to create the array of [string,recipe] needed to
    // initialize the Map - and we really want a Map not an array to make lookups just a tiny
    // bit easier than a full array search.
].map((recipe: RecipeObj) => [recipe.name, recipe]));

module.exports.RECIPES = RECIPES;
