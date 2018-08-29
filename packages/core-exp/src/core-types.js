// @flow
'use strict';

import type {FileCreation, UnversionedCreationResult, VersionedCreationResult} from './storage.js';
import type {WebsocketStatistics} from './websocket-promisifier.js';
import type {Void} from './type-checks.js';

/**
 * Create an alias for "string" that nevertheless to human readers of the code better shows the
 * meaning: This variable or parameter isn't just any string, it's a crypto-hash.
 * @global
 * @typedef {string} SHA256Hash A SHA-256 hash in the form of 64 hexadecimal characters (lowercase)
 */
// "OUTSOURCED" to global definition in flow-typed/One.js
// export opaque type SHA256Hash: string = string;

/**
 * A list of all string constants for all ONE object types for which we have a recipe.
 * The "type" property strings, not the Flow types.
 * @global
 * @typedef {
 *   "Link" | "Plan" | "PlanEnd" | "UnversionedObjectCreation" | "VersionedObjectCreation"|
 *   "RecipeRule" | "Reference"
 * } OneUnversionedObjectTypeNames
 */
export type OneUnversionedObjectTypeNames = 'Link' | 'Plan' | 'PlanEnd' | 'RecipeRule' |
    'Reference' | 'ReferenceToId' | AppUnversionedObjectTypeNames | AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *   PlanObj | PlanEndObj | RecipeRuleObj | UnversionedReferenceObj | VersionedReferenceObj |
 *   ReferenceToIdObj | VersionMapObj
 * } OneUnversionedObjectTypes
 */
export type OneUnversionedObjectTypes = PlanObj | PlanEndObj | RecipeRuleObj |
    UnversionedReferenceObj | VersionedReferenceObj | ReferenceToIdObj | AppUnversionedObjectTypes;

/**
 * A list of all string constants for all *versioned* ONE object types.
 * The "type" property strings, not the Flow types.
 * NOTE: ALSO ADJUST the switch/case statement in chum-client-http.js (implemented that awkwardly
 * because Flow only understands string literal comparisons for disjoint union types)
 * @global
 * @typedef {
 *     "Access" | "AccessMutable" | "Chum" | "Group" | "Instance" | "Module" | "Person" | "Recipe"
 * } OneVersionedObjectTypeNames
 */
export type OneVersionedObjectTypeNames = 'Access' | 'AccessMutable' | 'Chum' | 'Group' |
    'IdAccess' | 'Instance' | 'Module' | 'Person' | 'Recipe' | AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *     AccessObj | ChumObj | GroupObj | IdAccessObj | InstanceObj | ModuleObj | PersonObj |
 *     RecipeObj
 * } OneVersionedObjectTypes
 */
export type OneVersionedObjectTypes = AccessObj | ChumObj | GroupObj | IdAccessObj | InstanceObj |
    ModuleObj | PersonObj | RecipeObj | AppVersionedObjectTypes;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *   AccessIdObj | ChumIdObj | GroupIdObj | InstanceIdObj | ModuleIdObj | PersonIdObj | RecipeIdObj
 * } OneVersionedIdObjectTypes
 */
export type OneVersionedIdObjectTypes = AccessIdObj | ChumIdObj | GroupIdObj | InstanceIdObj |
    ModuleIdObj | PersonIdObj | RecipeIdObj | AppVersionedIdObjectTypes;

/**
 * @global
 * @typedef {
 *   OneUnversionedObjectTypeNames | OneVersionedObjectTypeNames |
 *   AppUnversionedObjectTypeNames | AppVersionedObjectTypeNames
 * } OneObjectTypeNames
 */
export type OneObjectTypeNames = OneUnversionedObjectTypeNames | OneVersionedObjectTypeNames |
    AppUnversionedObjectTypeNames | AppVersionedObjectTypeNames;

/**
 * Static strings: One of {@link OneObjectTypeNames} or "`BINARY`" for binary (BLOB) files that
 * are not ONE objects (which are UTF-8 too). The storage function `getFileType` uses this type,
 * while Chums use {@OneObjectTypeNamesAndBinaryAndUTF8} because they don't check the filesystem
 * but get their type information from object recipes, which have a different marker for BLOBS
 * and (UTF8) CLOBs.
 * @global
 * @typedef {(OneObjectTypeNames|'BINARY')} OneObjectTypeNamesAndBinary
 */
export type OneObjectTypeNamesAndBinary = OneObjectTypeNames | 'BINARY';

/**
 * Static strings: One of {@link OneObjectTypeNames} or "`BINARY`" or "`UTF8`" for binary (BLOB)
 * or UTF-8 (CLOB) files that are not ONE objects (which are UTF-8 too). "UTF8" is used by chum
 * exporter and importer respectively for hash links marked as `clobLink` in object recipes. The
 * storage function `getFileType` only recognizes ONE objects and "BINARY", it does not check if a
 * binary file is "UTF8".
 * @global
 * @typedef {(OneObjectTypeNames|'BINARY'|'UTF8')} OneObjectTypeNamesAndBinaryAndUTF8
 */
export type OneObjectTypeNamesAndBinaryAndUTF8 = OneObjectTypeNames | 'BINARY' | 'UTF8';

/**
 * @global
 * @typedef {
 *   OneUnversionedObjectTypes | OneVersionedObjectTypes |
 *   AppUnversionedObjectTypes | AppVersionedObjectTypes
 * } OneObjectTypes
 */
export type OneObjectTypes = OneUnversionedObjectTypes | OneVersionedObjectTypes |
    OneVersionedIdObjectTypes | OneVersionedIdObjectTypes | AppUnversionedObjectTypes |
    AppVersionedObjectTypes;

/**
 * ONE microdata object properties can store one of these types:
 *
 * - string  (default)
 * - boolean
 * - number
 * - object (includes arrays; option to specify a parser function for JSON.parse)
 * - function (Javascript code)
 *
 * Conversion from and to the types is performed upon writing and reading ONE microdata objects:
 *
 * When reading microdata and creating a Javascript object representation of the ONE object
 * the strings will be converted to these types if the respective rule for the item has type
 * information. By default everything remains a string.
 *
 * @global
 * @typedef {("string"|"boolean"|"number"|"object"|"function")} ValueTypeStrings
 */
export type ValueTypeStrings = 'string' | 'boolean' | 'number' | 'object' | 'function';

/**
 * There are two Access objects that are identical in structure and purpose except for in name:
 * 'Access' points to immutable graphs, 'AccessMutable' points to mutable graphs that contain at
 * least one ID object link.
 *
 * Since ID object links point to *all* versions of an object instead of a concrete one it is
 * possible to add new versions even after the access was granted.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Access',
 *     object: {
 *         type: 'Reference',
 *         hash: hash,
 *         id: idHash
 *     },
 *     grant: [
 *         {
 *             type: 'Reference',
 *             hash: grantHash
 *         },
 *         {
 *             type: 'Reference',
 *             hash: grantHash
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="item" itemscope itemtype="http://gecko.io/Access">
 *   <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *     <span itemprop="id">${idHash}</span>
 *   </span>
 *   <span itemprop="grant" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${grantHash}">${grantHash}</a>
 *   </span>
 *   <span itemprop="grant" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${grantHash}">${grantHash}</a>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} AccessObj
 * @property {('Access'|'AccessMutable')} type Fixed string 'Access' or 'AccessMutable'
 * depending on if the directed graph of ONE objects it points to contains any ID object links.
 * @property {ReferenceObj} object A versioned or unversioned object link to a concrete
 * versioned or unversioned object that the access rights are being set for.
 * @property {Array.<ReferenceToIdObj>} [person] An array of ID references to Person  objects. The
 * right is granted to *all* versions of a referenced Person ID object.
 * @property {Array.<ReferenceToIdObj>} [group] An array of ID references to Group objects. *Only
 * the latest version* of a group is granted access!
 */
export type AccessObj = {|
    type: 'Access' | 'AccessMutable',
    object: ReferenceObj,
    person: Array<ReferenceToIdObj>,
    group: Array<ReferenceToIdObj>
|};

/**
 * The ID object for the {@link AccessObj|Access object} with only the ID properties
 * @typedef {Object} AccessIdObj
 * @property {('Access'|'AccessMutable')} type Fixed string 'Access' or 'AccessMutable'
 * depending on if the directed graph of ONE objects it points to contains any ID object links.
 * @property {ReferenceObj} object A versioned or unversioned reference object link to a
 * concrete versioned or unversioned object that the access rights are being set for.
 */
export type AccessIdObj = {|
    type: 'Access' | 'AccessMutable',
    object: ReferenceObj
|};

/**
 * Same as {@link AccessObj|Access object} but instead of a reference to a concrete object it
 * has a reference to an ID object of a versioned object and grants access to all current *and
 * future* versions of the object.
 * @global
 * @typedef {Object} IdAccessObj
 * @property {'IdAccess'} type Fixed string 'IdAccess' (which is mutable, since the ID reference
 * also points to any future versions of the object)
 * depending on if the directed graph of ONE objects it points to contains any ID object links.
 * @property {ReferenceToIdObj} id A reference to all versions of an ID object that the access
 * rights are being set for.
 * @property {Array.<ReferenceToIdObj>} [person] An array of ID references to Person  objects. The
 * right is granted to *all* versions of a referenced Person ID object.
 * @property {Array.<ReferenceToIdObj>} [group] An array of ID references to Group objects. *Only
 * the latest version* of a group is granted access!
 */
export type IdAccessObj = {|
    type: 'IdAccess',
    id: ReferenceToIdObj,
    person: Array<ReferenceToIdObj>,
    group: Array<ReferenceToIdObj>
|};

/**
 * The ID object for the {@link IdAccessObj|IdAccess object} with only the ID properties
 * @typedef {Object} IdAccessIdObj
 * @property {'IdAccess'} type Fixed string 'IdAccess'
 * depending on if the directed graph of ONE objects it points to contains any ID object links.
 * @property {ReferenceToIdObj} id A reference to all versions of an ID object that the access
 * rights are being set for.
 */
export type IdAccessIdObj = {|
    type: 'IdAccess',
    id: ReferenceToIdObj
|};

/**
 * An Chum object defines a filter for exchanging data with other instances.
 * Initially it only filters by persons.
 *
 * ### Example
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Chum">
 *   <span itemprop="name">ThisChumsName</span>
 *   <span itemprop="instance">${name1}</span>
 *   <span itemprop="instance">${name2}</span>
 *   <span itemprop="person">${hash1}</span>
 *   <span itemprop="person">${hash2}</span>
 *   <span itemprop="highestRemoteTimestamp">${timestamp1}</span>
 *   ...
 * </span>
 * ```
 * @global
 * @typedef {Object} ChumObj
 * @property {'Chum'} type Fixed string 'Chum'
 * @property {string} name
 * @property {string[]} instance A pair of instance names
 * @property {SHA256Hash[]} person A pair of Person ID hashes. The first one is the one the
 * local instance (owner of the Chum object) used for authentication to the remote instance, the
 * second one is the one the remote instance used to do the same for the local instance.
 * @property {number} highestRemoteTimestamp A numeric timestamp specifying a date-time on the
 * remote system. We can be sure to have all objects accessible to us created or made accessible
 * to us before that time. NOTE: If older objects are made accessible to us it will be through
 * an object created at a later time. Since this cutoff date-time specifies the root node of an
 * accessible directed graph, which by necessity (hash links!) has to be created after all
 * others, we get older objects linked from such a root node in any case. This timestamp is only
 * used to filter root nodes.
 * @property {Array.<UnversionedReferenceObj|VersionedReferenceObj>} AtoBObjects Record
 * of all transfers from A to B
 * @property {Array.<SHA256Hash>} AtoBOther Record of all transfers from A to B
 * @property {Array.<UnversionedReferenceObj|VersionedReferenceObj>} BtoAObjects Record
 * of all transfers from B to A
 * @property {Array.<SHA256Hash>} BtoAOther Record of all transfers from B to A
 * @property {Array.<Error>} errors Record of exceptions encountered while running
 * @property {Set.<SHA256Hash>} [unacknowledged] List of hashes of files sent for which we did not
 * receive an acknowledgement that it was successfully stored by the importer. **NOTE:**
 * These hashes don't cause any reverse map entries to be created - this field is somewhat
 * optional and "FYI". The main fields are the other transfers-recording fields.
 * @property {WebsocketStatistics} [statistics] Data about the exchange such as bytes sent/received
 */
export type ChumObj = {|
    type: 'Chum',
    name: string,
    instance: [string, string],
    person: [SHA256Hash, Void<SHA256Hash>],
    highestRemoteTimestamp: number,
    AtoBObjects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    BtoAObjects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    AtoBOther: Array<SHA256Hash>,
    BtoAOther: Array<SHA256Hash>,
    errors: Array<Error>,
    unacknowledged?: Set<SHA256Hash>,
    statistics?: WebsocketStatistics
|};

/**
 * The ID object for the {@link ChumObj|Chum object} with only the ID properties
 * @typedef {Object} ChumIdObj
 * @property {'Chum'} type Fixed string 'Chum'
 * @property {string} name
 * @property {string[]} instance A pair of instance names
 * @property {SHA256Hash[]} person A pair of Person ID hashes. The first one is the one the
 * local instance (owner of the Chum object) used for authentication to the remote instance, the
 * second one is the one the remote instance used to do the same for the local instance.
 */
export type ChumIdObj = {|
    type: 'Chum',
    name: string,
    instance: [string, string],
    person: [SHA256Hash, Void<SHA256Hash>]
|};

/**
 * {@link AccessObj|Access} objects link to `Group` objects to grant access rights.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Group',
 *     name: name,
 *     personId: [
 *         {
 *             type: 'ReferenceToId',
 *             id: Person1-idHash
 *         },
 *         {
 *             type: 'ReferenceToId',
 *             id: Person2-idHash
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="item" itemscope itemtype="http://gecko.io/Group">
 *   <span itemprop="name">${name}</span>
 *   <span itemprop="personId" itemscope itemtype="http://gecko.io/Reference">
 *     <span itemprop="id">${Person1-idHash}</span>
 *   </span>
 *   <span itemprop="personId" itemscope itemtype="http://gecko.io/Reference">
 *     <span itemprop="id">${Person2-idHash}</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} GroupObj
 * @property {'Group'} type Fixed string 'Group'
 * @property {string} name
 * @property {Array.<ReferenceToIdObj>} personId
 *
 */
export type GroupObj = {|
    type: 'Group',
    name: string,
    personId: Array<ReferenceToIdObj>
|};

/**
 * The ID object for the {@link GroupObj|Group object} with only the ID properties
 * @typedef {Object} GroupIdObj
 * @property {'Group'} type Fixed string 'Group'
 * @property {string} name
 */
export type GroupIdObj = {|
    type: 'Group',
    name: string
|};

/**
 * An Instance object describes one instance of the app. Multiple instances can co-exist on
 * one, and even in the same disk space. Both instances would share the same directory and
 * much of their respective data.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Instance',
 *     name: 'InstanceName',
 *     ownerId: {
 *         type: 'ReferenceToId',
 *         id: personIdHash
 *     },
 *     module: [
 *         {
 *             type: 'Reference',
 *             hash: moduleHash,
 *             id: moduleIdHash
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Instance">
 *   <span itemscope="name">InstanceName</span>
 *   <span itemprop="ownerId" itemscope itemtype="http://gecko.io/ReferenceToId">
 *     <span itemprop="id">${personIdHash}</span>
 *   </span>
 *   <span itemprop="module" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${moduleHash}">${module1-hash}</a>
 *     <span itemprop="id">${moduleIdHash}</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} InstanceObj
 * @property {'Instance'} type
 * @property {string} name The name of the instance chosen by the user
 * @property {ReferenceToIdObj} ownerId An ID reference to all versions of a Person object
 * @property {Array.<VersionedReferenceObj>} [recipe] A list of ONE object recipes
 * @property {Array.<VersionedReferenceObj>} [module] A list of code modules
 */
export type InstanceObj = {|
    type: 'Instance',
    name: string,
    ownerId: ReferenceToIdObj,
    recipe: Array<VersionedReferenceObj>,
    module: Array<VersionedReferenceObj>
|};

/**
 * The ID object for the {@link InstanceObj|Instance object} with only the ID properties
 * @typedef {Object} InstanceIdObj
 * @property {'Instance'} type Fixed string 'Instance'
 * @property {string} name The name of the instance chosen by the user
 * @property {VersionedReferenceObj} ownerId An ID reference to all versions of a Person object
 */
export type InstanceIdObj = {|
    type: 'Instance',
    name: string,
    ownerId: ReferenceToIdObj
|};

/**
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Module',
 *     name: '@module/imap-mailbox-handler',
 *     version: '1.0',
 *     requires: [
 *         '@module/imap-promisifier.js',
 *         'lib/message-bus.js',
 *         'lib/storage.js'
 *     ],
 *     code: clobHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Module">
 *   <span itemprop="name">@module/imap-mailbox-handler</span>
 *   <span itemprop="version">1.0</span>
 *   <span itemprop="requires">@module/imap-promisifier.js</span>
 *   <span itemprop="requires">lib/message-bus.js</span>
 *   <span itemprop="requires">lib/storage.js</span>
 *   <span itemprop="code">${CLOB-hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} ModuleObj
 * @property {'Module'} type
 * @property {string} name The name that will be used by other modules to request this module
 * @property {string[]} [provides]
 * @property {string[]} [requires] The modules called from this module, extracted from require()
 * or import calls from its code
 * @property {string} [version] An optional version string
 * @property {SHA256Hash} [code] Link to a UTF-8 CLOB with the Javascript code for this module
 */
export type ModuleObj = {|
    type: 'Module',
    name: string,
    provides?: Array<string>,
    requires?: Array<string>,
    version?: string,
    code?: SHA256Hash
|};

/**
 * The ID object for the {@link ModuleObj|Module object} with only the ID properties
 * @typedef {Object} ModuleIdObj
 * @property {'Module'} type Fixed string 'Module'
 * @property {string} name The name of the module
 */
export type ModuleIdObj = {|
    type: 'Module',
    name: string
|};

/**
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Person',
 *     email: 'members@gmx.net',
 *     name: 'GMX Member'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Person">
 *   <span itemprop="email">members@gmx.net</span>
 *   <span itemprop="name">GMX Member</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} PersonObj
 * @property {'Person'} type
 * @property {string} email ID property: All Person objects with the same email address are
 * versions of the same Person object
 * @property {string} [name]
 * @property {SHA256Hash} [secret] SHA-256 hash of a password
 */
export type PersonObj = {|
    type: 'Person',
    email: string,
    name?: string,
    secret?: SHA256Hash
|};

/**
 * The ID object for the {@link PersonObj|Person object} with only the ID properties
 * @typedef {Object} PersonIdObj
 * @property {'Person'} type Fixed string 'Person'
 * @property {string} email The email address of the person
 */
export type PersonIdObj = {|
    type: 'Person',
    email: string
|};

/**
 * Plan is an *unversioned* object.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Plan',
 *     parameters: ['214bc57....585644c949233e'],
 *     moduleName: '@module/email-blob-parser',
 *     moduleHash: {
 *         type: 'Reference',
 *         hash: hash,
 *         id: idHash
 *     },
 *     namedDependency: ['lib/system/storage-streams.js', 'mailparser'],
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Plan">
 *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
 *   <span itemprop="moduleName">@module/email-blob-parser</span>
 *   <span itemprop="moduleHash" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *     <span itemprop="id">${idHash}</span>
 *   </span>
 *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
 *   <span itemprop="namedDependency">mailparser</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} PlanObj
 * @property {'Plan'} type
 * @property {string} parameters The (deterministic) JSON-stringified parameters the Plan was
 * called with
 * @property {string} moduleName The name of the module the Plan was called to execute
 * @property {VersionedReferenceObj} [moduleHash] Points to the Module object representing the
 * code. This is only set if the requested module is a versioned ONE module loaded from ONE
 * storage.
 * @property {Array.<VersionedReferenceObj>} moduleDependency Module dependencies loaded
 * from {@link ModuleObj|Module} objects in ONE storage found by recursing into the modules
 * loaded by the Plan module
 * @property {string[]} namedDependency Module dependencies not loaded from ONE storage, such as
 * node.js or `npm` modules
 */
export type PlanObj = {|
    type: 'Plan',
    parameters: string,
    moduleName: string,
    moduleHash?: VersionedReferenceObj,
    moduleDependency?: Array<VersionedReferenceObj>,
    namedDependency?: Array<string>
|};

/**
 * For each Plan object marking the begin of a Plan (and transaction) there is a matching
 * PlanEnd object marking the end of the Plan (transaction). If there is a Plan but no
 * PlanEnd the Plan either is still being executed, or it did not finish. If there is a
 * PlanEnd it contains links to the objects previously created by the Plan.
 * PlanEnd objects, which are unversioned internal helper objects, are stored under a fixed
 * hash that only depends on the hash of the Plan object. This is so that we can find it
 * when we know the hash of the Plan object, but without knowing the data stored inside the
 * PlanEnd object. Since it marks the end of the Plan transaction we cannot link to it from
 * the Plan object - after all, for the transaction to work the Plan object must be written
 * before the transaction starts, and PlanEnd after the transaction is over.
 *
 * ### Example
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/PlanEnd">
 *   <span itemprop="plan">${hash}</span>
 *   <span itemprop="startTime">1498556726286</span>
 *   <span itemprop="endTime">1498556726932</span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     </span>
 *     <span itemprop="objType">OneTest$Email</span>
 *     <span itemprop="status">new</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="objHash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="objHash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="returns">${hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} PlanEndObj
 * @property {'PlanEnd'} type
 * @property {SHA256Hash} plan The hash of the Plan object this PlanEnd object belongs to
 * @property {number} startTime Timestamp in milliseconds taken when the Plan was started,
 * just before writing the Plan object
 * @property {number} endTime Timestamp in milliseconds taken when the Plan was finished,
 * just before writing the PlanEnd object
 * @property {SHA256Hash[]} child Array of hashes pointing to Plan objects of sub-Plans of
 * this Plan.
 * @property {VersionedReferenceObj[]} objectVersioned Array of Reference objects pointing to all
 * versioned objects created through this Plan. Only the sub-Plan itself is tracked but not
 * what it creates - its results will be available in its own `PlanEnd` object. **Note:**
 * The order may be randomly determined by the asynchronous object creation.
 * @property {SHA256Hash[]} [objectUnversioned] Array of hashes pointing to all unversioned
 * ONE objects created by this Plan. **Note:** The order may be randomly determined by the
 * asynchronous object creation.
 * @property {SHA256Hash[]} [clob] Array of hashes pointing to all CLOB (UTF-8) text files
 * created by this Plan. **Note:** The order may be randomly determined by the
 * asynchronous object creation.
 * @property {SHA256Hash[]} [blob] Array of hashes pointing to all BLOB files created by
 * this Plan. **Note:** The order may be randomly determined by the asynchronous object
 * creation.
 * @property {SHA256Hash} [returns] Array of hashes of those objects actually returned by the Plan
 * module's object creation function.
 * **Note:** If this array is ordered or random because of the asynchronous nature of object
 * creation (if nothing else is, at least the writes are) depends on the module's code. WE
 * ASSUME IT IS ORDERED (i.e. we will keep the order we get from the module).
 */
export type PlanEndObj = {|
    type: 'PlanEnd',
    plan: SHA256Hash,
    startTime: number,
    endTime: number,
    child: Array<UnversionedReferenceObj>,
    objectVersioned: Array<VersionedCreationResult>,
    objectUnversioned: Array<UnversionedCreationResult>,
    clob: Array<FileCreation>,
    blob: Array<FileCreation>,
    returns: Array<SHA256Hash>
|};

/**
 * The array of rules determines the properties of the ONE object and their order (in the
 * written microdata representation).
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Recipe',
 *     name: ONE-object-type-name,
 *     version: 1,
 *     rule: [
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property1-name
 *             isId: true
 *             valueType: 'number'
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property2-name
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property3-name
 *             valueType: 'object',
 *             parser: json => new Map(JSON.parse(json))
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property4-name
 *             referenceTo: new Set(['*'])
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Recipe">
 *   <span itemprop="name">${ONE-object-type-name}</span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property1-name}</span>
 *     <span itemprop="isId">true</span>
 *     <span itemprop="valueType">number</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property2-name}</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property3-name}</span>
 *     <span itemprop="valueType">Map</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property4-name}</span>
 *     <span itemprop="referenceTo">['*']</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} RecipeObj
 * @property {'Recipe'} type
 * @property {string} name The type-string constant identifying this ONE object type
 * @property {Array.<RecipeRuleObj>} rule Array of rules
 */
export type RecipeObj = {|
    type: 'Recipe',
    name: string,
    rule: Array<RecipeRuleObj>
|};

/**
 * The ID object for the {@link RecipeObj|Recipe object} with only the ID properties
 * @typedef {Object} RecipeIdObj
 * @property {'Recipe'} type Fixed string 'Recipe'
 * @property {string} name The type-name of the recipe
 */
export type RecipeIdObj = {|
    type: 'Recipe',
    name: string
|};

/**
 * NOTE: If this type is updated don't forget to also update function checkRecipeRuleObj() in
 * <PROJECT_HOME>/src/object-recipes.js
 * @global
 * @typedef {Object} RecipeRuleObj
 * @property {'RecipeRule'} type
 * @property {string} itemprop Create a microdata span tag with attribute "itemprop". Equivalent
 * to the "key" in a Javascript object literal. The equivalent of the "value" is, again similar
 * to a JS object, either another object (recursion: see "referenceTo" below) or an actual
 * value (string).
 * @property {boolean} [makeHref] If this is true, which it should be only for Reference links,
 * the microdata will show this property as HTML A link tag instead of as a span, pointing to
 * the value.
 * @property {Set.<OneObjectTypeNames>} [referenceTo] Include another recipe as a sub-item. Create
 * microdata span tag for complex data with attributes itemscope and
 * itemtype="http://gecko.io/{THIS TYPE}". The actual values are placed in inner span tags with
 * an itemprop attribute. This is a list of acceptable types to include. The "itemprop" either
 * is a "Reference" object, or in imploded microdata those objects themselves are included. If
 * the list includes the type string '*' the meaning is "any type".
 * @property {Set.<OneVersionedObjectTypeNames>} [idReferenceTo] Same as `referenceTo` but the
 * reference points to an ID hash.
 * @property {boolean} [isId=false] Whether this is an ID field for this type. If not
 * present "false" is assumed.
 * @property {('orderedByONE'|'orderedByApp')} [list] If missing the rule describes a single
 * value. If set the rule describes a list of items represented by an Array object in Javascript.
 * See {@link module:object-recipes.LIST_OPTIONS|LIST_OPTIONS} for details.
 * **NOTE:** Use the exported `LIST_OPTIONS` object from the `object-recipes` module and not
 * static strings, because the actual values could change!
 * @property {boolean} [hashLink] If true the value or values are SHA-256 hashes pointing to
 * a concrete ONE object in storage. **Only the built-in "Reference" object type is allowed to
 * have such a property.**
 * @property {boolean} [idLink] If true the value or values are SHA-256 ID(!) hashes pointing to
 * all versions of a versioned One object. **Only the built-in "Reference" object type is allowed
 * to have such a property.**
 * @property {boolean} [clobLink] If true this property is a hash that points to a UTF-8 CLOB file
 * @property {boolean} [blobLink] If true this property is a hash that points to a BLOB file
 * @property {ValueTypeStrings} [valueType] The Javascript type of this property:
 * After reading microdata everything is a "string", settings this to "boolean", "number",
 * "object" (for JSON), "Map" or "Set" lets the Microdata => (JS) Object converter know that it
 * has to convert the strings to these types. The default is "string", because everything
 * already is a string anyway when stored as HTML microdata.
 * @property {function(string):*} [parser] When `valueType` is set to `object` it is possible to
 * add a parser function that gets the JSON string and returns the desired revived result type
 * @property {boolean} [optional] If undefined `false` is assumed, if set to `true` the property
 * may be left out.
 * @property {Array.<RecipeRuleObj>} [rule] An array of {@link RecipeRuleObj|RecipeRule} rules
 * for a nested data property. It works just like including a full ONE object on a `referenceTo`
 * enabled property but without using an actual ONE object, only the data.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'RecipeRule',
 *     itemprop: propertyValue,
 *     isId: true,
 *     list: 'array',
 *     valueType: 'number'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/RecipeRule">
 *   <span itemprop="itemprop">${propertyValue}</span>
 *   <span itemprop="isId">true</span>
 *   <span itemprop="list">orderedByONE</span>
 *   <span itemprop="valueType">number</span>
 * </span>
 * ```
 */
export type RecipeRuleObj = {|
    type: 'RecipeRule',
    itemprop: string,
    makeHref?: boolean,
    referenceTo?: Set<OneObjectTypeNames | '*'>,  // Reference or included ("imploded") objects
    idReferenceTo?: Set<OneVersionedObjectTypeNames | '*'>,  // Reference to ID hash
    // objects
    isId?: boolean,
    list?: 'orderedByONE' | 'orderedByApp',
    hashLink?: boolean,  // ONE object link (plain hash - reserved for Reference objects)
    idLink?: boolean,    // ID object link (plain hash - reserved for Reference objects)
    clobLink?: boolean,  // CLOB file link (plain hash)
    blobLink?: boolean,  // BLOB file link (plain hash)
    valueType?: ValueTypeStrings,
    parser?: (json: string) => any,
    optional?: boolean,
    rule?: Array<RecipeRuleObj>  // Nested objects
|};

/**
 * This is the union of the two Flow types for the same ONE object of type "Reference" to a
 * concrete object. ID References to ID hashes for all versions of a versioned object are not
 * included.
 *
 * Make sure to choose the correct type of Reference (and provide the required parameters, just
 * the hash, hash + ID hash, or just the ID hash). If the wrong one is used reverse map entries
 * pointing back from the referenced object to the referencing one (enabling lookups "back up
 * the tree") will go astray (without error).
 *
 * ### Example
 *
 * Javascript representations:
 *
 * Reference to a versioned object:
 * ```javascript
 * const obj = {
 *     type: 'Reference',
 *     hash: hash,
 *     id: idHash
 * };
 * ```
 *
 * Reference to an unversioned object:
 * ```javascript
 * const obj = {
 *     type: 'Reference',
 *     hash: hash
 * };
 * ```
 *
 * HTML microdata representations:
 *
 * Reference to a versioned object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 *   <span itemprop="id">${idHash}</span>
 * </span>
 * ```
 *
 * Reference to an unversioned object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 * </span>
 * ```
 *
 * @global
 * @typedef {(UnversionedReferenceObj | VersionedReferenceObj)} ReferenceObj
 */
export type ReferenceObj = UnversionedReferenceObj | VersionedReferenceObj;

/**
 * This is one of three Flow types for the same ONE object of type "Reference".
 *
 * Make sure not to accidentally use this type of reference for a versioned object or
 * reverse map entries pointing back from the referenced object to the referencing one
 * (enabling lookups "back up the tree") will go astray (without an error).
 *
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the three
 * Flow types all representing this object for the three kinds of links).
 *
 * Applications should never store a hash in a normal string property. While it is of course
 * possible ONE cannot recognize that the respective property is holding a link.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Reference',
 *     hash: hash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to an unversioned object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 * </span>
 * ```
 * @global
 * @typedef {Object} UnversionedReferenceObj
 * @property {'Reference'} type
 * @property {SHA256Hash} hash The hash of the unversioned object being referenced
 */
export type UnversionedReferenceObj = {|
    type: 'Reference',
    hash: SHA256Hash
|};

/**
 * This is one of three Flow types for the same ONE object of type "Reference".
 *
 * Links to versioned objects always include both the hash for the concrete version being linked
 * to as well as the ID hash representing all versions of the object. If the ID hash is missing
 * the link will be interpreted as going to an unversioned object!
 *
 * This is why you should use the correct Flow type for the kind of reference that is intended,
 * so that such an error is caught. The ONE runtime will not catch when a reference to a
 * versioned or unversioned object uses the wrong Reference type because in order to do so it
 * would have to load the object pointed to by the given hash, which is expensive I/O that is
 * unnecessary if the code is correct.
 *
 * The ID hash is necessary to find the correct reverse map pointing back from the referenced
 * object to the referencing one (enabling lookups "back up the tree"). If the ID hash is
 * missing for a versioned object reference they will go astray (without an error).
 *
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the three
 * Flow types all representing this object for the three kinds of links).
 *
 * Applications should never store a hash in a normal string property. While it is of course
 * possible ONE cannot recognize that the respective property is holding a link.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'Reference',
 *     hash: hash,
 *     id: idHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to a versioned object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 *   <span itemprop="id">${idHash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} VersionedReferenceObj
 * @property {'Reference'} type
 * @property {SHA256Hash} hash The hash of the concrete version being referenced
 * @property {SHA256Hash} id The ID hash representing all versions of the referenced object. The
 * {@link VersionMap} is stored under this hash and {@link ReverseMap}s for all versions of this
 * object are stored under a hash dependent on the ID hash.
 */
export type VersionedReferenceObj = {|
    type: 'Reference',
    hash: SHA256Hash,
    id: SHA256Hash,
|};

/**
 * This is one of three Flow types for the same ONE object of type "Reference".
 *
 * An ID reference is a ONE Reference object that only has an "id" property pointing to the
 * version map (and thereby to all versions) of a versioned ONE object.
 *
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the three
 * Flow types all representing this object for the three kinds of links).
 *
 * Applications should never store a hash in a normal string property. While it is of course
 * possible ONE cannot recognize that the respective property is holding a link.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'ReferenceToId',
 *     id: idHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to an ID object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/ReferenceToId">
 *   <span itemprop="id">${idHash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} ReferenceToIdObj
 * @property {'ReferenceToId'} type
 * @property {SHA256Hash} id The ID hash representing all versions of the referenced object. The
 * {@link VersionMap} is stored under this hash and {@link ReverseMap}s for all versions of this
 * object are stored under a hash dependent on the ID hash.
 */
export type ReferenceToIdObj = {|
    type: 'ReferenceToId',
    id: SHA256Hash
|};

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
 * NOTE #1: THE EXAMPLES ARE **WITH** NEWLINES AND INDENTATION FOR READABILITY. The actual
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
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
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
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
                list: ORDERED_BY_ONE
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'IdAccess',
        rule: [
            {
                type: 'RecipeRule',
                // The ID object hash of the versioned object this access object grants access to.
                // <span itemprop="object" itemscope itemtype="http://gecko.io/ReferenceToId">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'id',
                idReferenceTo: new Set(['*']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'person',
                idReferenceTo: new Set(['Person']),
                list: ORDERED_BY_ONE
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</span>
                // </span>
                itemprop: 'group',
                idReferenceTo: new Set(['Group']),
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
                idReferenceTo: new Set(['Person']),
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
                // <span itemprop="ownerId" itemscope itemtype="http://gecko.io/ReferenceToId">
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'ownerId',
                idReferenceTo: new Set(['Person']),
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
                        // The ONE type name of the created object
                        // <span itemprop="objType">${objType}</span>
                        itemprop: 'objType'
                    },
                    {
                        type: 'RecipeRule',
                        // This property is used in PlanEnd's "object" array. In order to recreate
                        // the original Plan result completely "status" (exists, new) needs to be
                        // stored as well. <span itemprop="status">${"new"|"exists"}</span>
                        itemprop: 'status'
                    },
                    {
                        type: 'RecipeRule',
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
                        // The ONE type name of the created object
                        // <span itemprop="objType">${objType}</span>
                        itemprop: 'objType'
                    },
                    {
                        type: 'RecipeRule',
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
                        // The hash of a (UTF-8) CLOB object
                        // <span itemprop="objHash">${hash}</span>
                        itemprop: 'objHash',
                        clobLink: true
                    },
                    {
                        type: 'RecipeRule',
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
                        // The hash of a BLOB object
                        // <span itemprop="objHash">${hash}</span>
                        itemprop: 'objHash',
                        blobLink: true
                    },
                    {
                        type: 'RecipeRule',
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
                // <span itemprop="name">${name}</span>
                itemprop: 'name',
                isId: true
            },
            {
                type: 'RecipeRule',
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
                // type?: Set<OneVersionedObjectTypeNames | '*'>,
                // <span itemprop="referenceTo">${...}</span>
                itemprop: 'idReferenceTo',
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
                // <a itemprop="hash" href="${hash}">${hash}</a>
                itemprop: 'hash',
                hashLink: true,
                makeHref: true,
                optional: false
            },
            {
                type: 'RecipeRule',
                // VERSIONED object reference: MANDATORY
                // UNVERSIONED object reference: undefined
                // <span itemprop="id">${hash}</span>
                itemprop: 'id',
                idLink: true,
                optional: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'ReferenceToId',
        rule: [
            {
                type: 'RecipeRule',
                // The ID hash of all the objects the reference points to
                // <span itemprop="id">${hash}</span>
                itemprop: 'id',
                idLink: true
            }
        ]
    }

    // The .map() saves us from having to create the array of [string,recipe] needed to
    // initialize the Map - and we really want a Map not an array to make lookups just a tiny
    // bit easier than a full array search.
].map((recipe: RecipeObj) => [recipe.name, recipe]));

module.exports.RECIPES = RECIPES;
