// @flow
'use strict';

/**
 * This file contains the set of rules used to read and write ONE microdata. These rules
 * determine what is a valid ONE object.
 *
 * It also provides an API to
 *
 * - check if a type string has a recipe
 * - get a recipe for a type string
 * - add your own recipes
 * - check if a type string is a versioned object
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {FileCreationStatus, ObjectCreationStatus} from './storage';
import type {WebsocketStatistics} from './websocket-promisifier';

/**
 * Create an alias for "string" that nevertheless to human readers of the code better shows the
 * meaning: This variable or parameter isn't just any string, it's a crypto-hash.
 * @global
 * @typedef {string} SHA256Hash A SHA-256 hash in the form of 64 hexadecimal characters (lowercase)
 */
// export opaque type SHA256Hash: string = string;

/**
 * A list of all string constants for all ONE object types for which we have a recipe.
 * The "type" property strings, not the Flow types.
 * @global
 * @typedef {
 *   "BlobCreationResult" | "ClobCreationResult" | "Link" | "Plan" | "PlanEnd" |
 *   "UnversionedObjectCreation" | "VersionedObjectCreation" | "RecipeRule" | "Reference"
 * } OneUnversionedObjectTypeNames
 */
export type OneUnversionedObjectTypeNames = 'BlobCreationResult' | 'ClobCreationResult' |
    'Link' | 'Plan' | 'PlanEnd' | 'UnversionedCreationResult' |
    'VersionedCreationResult' | 'RecipeRule' | 'Reference' |
    AppUnversionedObjectTypeNames | AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {BlobCreationResultObj | ClobCreationResultObj | PlanObj | PlanEndObj |
 *   RecipeRuleObj | UnversionedReferenceObj | VersionedReferenceObj | IdReferenceObj |
 *   UnversionedCreationResultObj | VersionedCreationResultObj | VersionMapObj
 * } OneUnversionedObjectTypes
 */
export type OneUnversionedObjectTypes = BlobCreationResultObj | ClobCreationResultObj
    | PlanObj | PlanEndObj | UnversionedCreationResultObj | VersionedCreationResultObj
    | RecipeRuleObj | UnversionedReferenceObj | VersionedReferenceObj | IdReferenceObj
    | AppUnversionedObjectTypes;

/**
 * A list of all string constants for all <i>versioned</i> ONE object types.
 * The "type" property strings, not the Flow types.
 * NOTE: ALSO ADJUST the switch/case statement in chum-client-http.js (implemented that awkwardly
 * because Flow only understands string literal comparisons for disjoint union types)
 * @global
 * @typedef {
 *     "Access" | "Chum" | "Group" | "IdAccess" | "Instance" | "Module" | "Person" | "Recipe"
 * } OneVersionedObjectTypeNames
 */
export type OneVersionedObjectTypeNames = 'Access' | 'Chum' | 'Group' | 'IdAccess' | 'Instance' |
    'Module' | 'Person' | 'Recipe' | AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *     AccessObj | ChumObj | GroupObj | IdAccessj | InstanceObj | ModuleObj | PersonObj | RecipeObj
 * } OneVersionedObjectTypes
 */
export type OneVersionedObjectTypes = AccessObj | ChumObj | GroupObj | IdAccessObj | InstanceObj |
    ModuleObj | PersonObj | RecipeObj | AppVersionedObjectTypes;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *   AccessIdObj | ChumIdObj | GroupIdObj | IdAccessIdObj | InstanceIdObj | ModuleIdObj |
 *   PersonIdObj | RecipeIdObj
 * } OneVersionedIdObjectTypes
 */
export type OneVersionedIdObjectTypes = AccessIdObj | ChumIdObj | GroupIdObj | IdAccessIdObj |
    InstanceIdObj | ModuleIdObj | PersonIdObj | RecipeIdObj | AppVersionedIdObjectTypes;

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
 * @global
 * @typedef {OneObjectTypeNames | 'BINARY'} OneObjectTypeNamesAndBinary
 */
export type OneObjectTypeNamesAndBinary = OneObjectTypeNames | 'BINARY';

/**
 * @global
 * @typedef {
 *   OneUnversionedObjectTypes | OneVersionedObjectTypes |
 *   AppUnversionedObjectTypes | AppVersionedObjectTypes
 * } OneObjectTypes
 */
export type OneObjectTypes = OneUnversionedObjectTypes | OneVersionedObjectTypes |
    OneVersionedIdObjectTypes | AppUnversionedObjectTypes | AppVersionedObjectTypes;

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
 * @typedef {("string"|"boolean"|"number"|"object"|"function")} JsTypeStringsType
 */
export type JsTypeStringsType = 'string' | 'boolean' | 'number' | 'object' | 'function';

/**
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
 * @property {'Access'} type Fixed string 'Access'
 * @property {(UnversionedReferenceObj|VersionedReferenceObj)} object A versioned or unversioned
 * reference object link to a concrete versioned or unversioned object
 * access rights are being set for
 * @property {Array.<IdReferenceObj>} [person] An array of ID references to Person  objects. The
 * right is granted to <i>all</i> versions of a referenced Person ID object.
 * @property {Array.<IdReferenceObj>} [group] An array of ID references to Group objects. <i>Only
 * the latest version</i> of a group is granted access!
 */
export type AccessObj = {|
    type: 'Access',
    object: UnversionedReferenceObj | VersionedReferenceObj,
    person: Array<IdReferenceObj>,
    group: Array<IdReferenceObj>
|};

/**
 * The ID object for the {@link AccessObj|Access object} with only the ID properties
 * @typedef {Object} AccessIdObj
 * @property {'Access'} type Fixed string 'Access'
 * @property {ReferenceObjUnion} object A reference (versioned, unversioned or ID) to the object
 * access rights are being set for
 */
export type AccessIdObj = {|
    type: 'Access',
    object: UnversionedReferenceObj | VersionedReferenceObj
|};

/**
 * This object is the same as the {@link Access object}, except that it has an ID reference to
 * all current *and future* versions of a versioned object, instead of pointing to a concrete
 * object. This means that after creation of the `IdAccess` object there can still be new objects
 * created that the ID reference points to, something not possible with an Access object that
 * points to a concrete object (with a concrete SHa-256 hash).
 * @global
 * @typedef {Object} IdAccessObj
 * @property {'IdAccess'} type Fixed string 'IdAccess'
 * @property {IdReferenceObj} object An ID reference to all (current and future) versions of the
 * object access rights are being set for
 * @property {Array.<IdReferenceObj>} [person] An array of ID references to Person  objects. The
 * right is granted to <i>all</i> versions of a referenced Person ID object.
 * @property {Array.<IdReferenceObj>} [group] An array of ID references to Group objects. <i>Only
 * the latest version</i> of a group is granted access!
 */
export type IdAccessObj = {|
    type: 'IdAccess',
    object: IdReferenceObj,
    person: Array<IdReferenceObj>,
    group: Array<IdReferenceObj>
|};

/**
 * The ID object for the {@link IdAccessObj|Access object} with only the ID property
 * @typedef {Object} IdAccessIdObj
 * @property {'IdAccess'} type Fixed string 'IdAccess'
 * @property {IdReferenceObj} object An ID reference to all (current and future) versions of the
 * object access rights are being set for
 */
export type IdAccessIdObj = {|
    type: 'IdAccess',
    object: IdReferenceObj
|};

/**
 * Mimic the {@link FileCreation} object returned by low-level file creation functions.
 *
 * Included in PlanEnd objects to store the FileCreation(s) of objects of all simple files
 * created by the Plan, such as CLOBs and BLOBs.
 *
 * There are different ONE object types for CLOBs, BLOBs and unversioned ONE objects even though
 * they have the same properties. The reason is that in the respective recipe the hash is marked
 * as linking to a CLOB, a BLOB or an unversioned object respectively. This matters because
 * different file types have to be treated differently, for example BLOBs require binary
 * transfers while all other file types are UTF-8 text.
 *
 * This object is included in PlanEnd objects.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'BlobCreationStatus',
 *     objHash: BLOB-hash,
 *     status: 'new'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/BlobCreationResult">
 *   <span itemprop="objHash">${BLOB-hash}</span>
 *   <span itemprop="status">new</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} BlobCreationResultObj
 * @property {SHA256Hash} objHash The SHA-256 of the contents of the BLOB
 * @property {FileCreationStatus} status The file is new or it already existed
 */
export type BlobCreationResultObj = {|
    type: 'BlobCreationResult',
    objHash: SHA256Hash,
    status: FileCreationStatus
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
 * @property {Set.<SHA256Hash>} [unacknowledged] List of hashes of files sent for which we did not
 * receive an acknowledgement that it was successfully stored by the importer. <b>NOTE:</b>
 * These hashes don't cause any reverse map entries to be created - this field is somewhat
 * optional and "FYI". The main fields are the other transfers-recording fields.
 * @property {WebsocketStatistics} [statistics] Data about the exchange such as bytes sent/received
 * @property {Array.<Error>} errors Record of exceptions encountered while running
 */
export type ChumObj = {|
    type: 'Chum',
    name: string,
    instance: [string, string],
    person: [SHA256Hash, ?SHA256Hash],
    highestRemoteTimestamp: number,
    AtoBObjects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    BtoAObjects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    AtoBOther: Array<SHA256Hash>,
    BtoAOther: Array<SHA256Hash>,
    unacknowledged?: Set<SHA256Hash>,
    statistics?: WebsocketStatistics,
    errors: Array<Error>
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
    person: [SHA256Hash, ?SHA256Hash]
|};

/**
 * Mimic the {@link FileCreation} object returned by low-level file creation functions.
 *
 * Included in PlanEnd objects to store the FileCreation(s) of objects of all simple files
 * created by the Plan, such as CLOBs and BLOBs.
 *
 * There are different ONE object types for CLOBs, BLOBs and unversioned ONE objects even though
 * they have the same properties. The reason is that in the respective recipe the hash is marked
 * as linking to a CLOB, a BLOB or an unversioned object respectively. This matters because
 * different file types have to be treated differently, for example BLOBs require binary
 * transfers while all other file types are UTF-8 text.
 *
 * This object is included in PlanEnd objects.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'ClobCreationResult',
 *     objHash: CLOB-hash,
 *     status: 'new'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/ClobCreationResult">
 *   <span itemprop="objHash">${CLOB-hash}</span>
 *   <span itemprop="status">new</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} ClobCreationResultObj
 * @property {SHA256Hash} objHash The SHA-256 of the contents of the CLOB
 * @property {FileCreationStatus} status The file is new or it already existed
 */
export type ClobCreationResultObj = {|
    type: 'ClobCreationResult',
    objHash: SHA256Hash,
    status: FileCreationStatus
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
 *             type: 'Reference',
 *             id: Person1-idHash
 *         },
 *         {
 *             type: 'Reference',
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
 * @property {Array.<IdReferenceObj>} personId
 *
 */
export type GroupObj = {|
    type: 'Group',
    name: string,
    personId: Array<IdReferenceObj>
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
 *         type: 'Reference',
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
 *   <span itemprop="ownerId" itemscope itemtype="http://gecko.io/Reference">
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
 * @property {VersionedReferenceObj} ownerId An ID reference to all versions of a Person object
 * @property {Array.<VersionedReferenceObj>} [recipe] A list of ONE object recipes
 * @property {Array.<VersionedReferenceObj>} [module] A list of code modules
 */
export type InstanceObj = {|
    type: 'Instance',
    name: string,
    ownerId: IdReferenceObj,
    recipe?: Array<VersionedReferenceObj>,
    module?: Array<VersionedReferenceObj>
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
    ownerId: IdReferenceObj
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
 * Plan is an <i>unversioned</i> object.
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
 *   <span itemprop="objectVersioned" itemscope itemtype="http://gecko.io/VersionedCreationResult">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     </span>
 *     <span itemprop="objType">Email</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="objectVersioned" itemscope itemtype="http://gecko.io/VersionedCreationResult">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *   </span>
 *   <span itemprop="objectVersioned" itemscope itemtype="http://gecko.io/VersionedCreationResult">
 *     <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *       <span itemprop="id">${idHash}</span>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *   </span>
 *   <span itemprop="clob" itemscope itemtype="http://gecko.io/ClobCreationResult">
 *     <span itemprop="objHash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="clob" itemscope itemtype="http://gecko.io/ClobCreationResult">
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
 * what it creates - its results will be available in its own `PlanEnd` object. <b>Note:</b>
 * The order may be randomly determined by the asynchronous object creation.
 * @property {SHA256Hash[]} [objectUnversioned] Array of hashes pointing to all unversioned
 * ONE objects created by this Plan. <b>Note:</b> The order may be randomly determined by the
 * asynchronous object creation.
 * @property {SHA256Hash[]} [clob] Array of hashes pointing to all CLOB (UTF8) text files
 * created by this Plan. <b>Note:</b> The order may be randomly determined by the
 * asynchronous object creation.
 * @property {SHA256Hash[]} [blob] Array of hashes pointing to all BLOB files created by
 * this Plan. <b>Note:</b> The order may be randomly determined by the asynchronous object
 * creation.
 * @property {SHA256Hash} [returns] Array of hashes of those objects actually returned by the Plan
 * module's object creation function.
 * <b>Note:</b> If this array is ordered or random because of the asynchronous nature of object
 * creation (if nothing else is, at least the writes are) depends on the module's code. WE
 * ASSUME IT IS ORDERED (i.e. we will keep the order we get from the module).
 */
export type PlanEndObj = {|
    type: 'PlanEnd',
    plan: SHA256Hash,
    startTime: number,
    endTime: number,
    child: Array<UnversionedReferenceObj>,
    objectVersioned: Array<VersionedCreationResultObj>,
    objectUnversioned: Array<UnversionedCreationResultObj>,
    clob: Array<ClobCreationResultObj>,
    blob: Array<BlobCreationResultObj>,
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
 *             jsType: 'number'
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property2-name
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property3-name
 *             jsType: 'object',
 *             parser: json => new Map(JSON.parse(json))
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: property4-name
 *             includedType: new Set(['Reference','*'])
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
 *     <span itemprop="jsType">number</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property2-name}</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property3-name}</span>
 *     <span itemprop="jsType">Map</span>
 *   </span>
 *   <span itemscope itemtype="http://gecko.io/RecipeRule">
 *     <span itemprop="itemprop">${property4-name}</span>
 *     <span itemprop="includedType">['Reference','*']</span>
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
 * to a JS object, either another object (recursion: see "includedType" below) or an actual
 * value (string).
 * @property {boolean} [makeHref] If this is true, which it should be only for Reference links,
 * the microdata will show this property as HTML A link tag instead of as a span, pointing to
 * the value.
 * @property {Set.<string>} [includedType] Include another recipe as a sub-item. Create microdata
 * span tag for complex data with attributes itemscope and itemtype="http://gecko.io/{THIS TYPE}".
 * The actual values are placed in inner span tags with an itemprop attribute. This is a list of
 * acceptable types to include. If the list contains the type "Reference" then all other
 * type-strings are the kind of objects the reference may point to, or in imploded microdata,
 * those objects themselves can be there. If the list includes the type string '*' the meaning
 * is "any type".
 * @property {boolean} [isId=false] Whether this is an ID field for this type. If not
 * present "false" is assumed.
 * @property {boolean} [multiple=false] If true the value is an <b>unordered</b> collection, if
 * false the value is a simple string or number. To make it an <b>ordered</b> collection set
 * `sequenceMatters: true`. <b>NOTE:</b> Setting this to `true` is useless when `jsType` is set to
 * `object` (i.e. the incoming value is JSON-stringified - using our own Map/Set/Date aware and
 * deterministic version in module sorted-stringify)
 * @property {boolean} [sequenceMatters=false] By default sort the array of individual strings
 * after microdata creation if there is more than one item.
 *
 * Unless the order is guaranteed by the application this should be "false" to make sure the
 * same object creates the exact same microdata string or the crypto hashes will be different.
 *
 * For clarity it might be better to have Collection and Array objects in the Javascript
 * representation of ONE objects instead of Array objects that are treated differently
 * depending on an extra parameter. This may be unexpected and/or confusing, since arrays are by
 * default ordered. The problem is that there is no unordered collection" type of individual
 * values in Javascript apart from a
 * {@link https://developer.mozilla.org/en/docs/Web/JavaScript/Reference/Global_Objects/Set|`Set`},
 * and this particular type is too limiting.
 *
 * That means that in the end data would still have to be delivered in an array under the hood -
 * and the current solution of an additional option telling us if the array is supposed to be
 * interpreted as ordered or not is actually a valid conclusion.
 *
 * Given the very limited collection types in Javascript we don't feel we should go into the
 * business of providing those types, it is something other libraries already do. We don't want
 * to choose one of them either. It is easier for an application to have their own custom types
 * on top of the standard Javascript array type compared to having to convert between different
 * collection type 3rd party library types.
 * @property {boolean} [hashLink] If true the value or values are SHA-256 hashes pointing to
 * a concrete ONE object in storage. <b>Only the built-in "Reference" object type is allowed to
 * have such a property.</b>
 * @property {boolean} [idLink] If true the value or values are SHA-256 ID(!) hashes pointing to
 * all versions of a versioned One object. <b>Only the built-in "Reference" object type is allowed
 * to have such a property.</b>
 * @property {boolean} [clobLink] If true this property is a hash that points to a UTF-8 CLOB file
 * @property {boolean} [blobLink] If true this property is a hash that points to a BLOB file
 * @property {JsTypeStringsType} [jsType] The Javascript type of this property:
 * After reading microdata everything is a "string", settings this to "boolean", "number",
 * "object" (for JSON), "Map" or "Set" lets the Microdata => (JS) Object converter know that it
 * has to convert the strings to these types. The default is "string", because everything
 * already is a string anyway when stored as HTML microdata.
 * @property {function(string):*} [parser] When `jsType` is set to `object` it is possible to add
 * a parser function that gets the JSON string and returns the desired revived result type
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
 *     multiple: true,
 *     jsType: 'number'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/RecipeRule">
 *   <span itemprop="itemprop">${propertyValue}</span>
 *   <span itemprop="isId">true</span>
 *   <span itemprop="multiple">true</span>
 *   <span itemprop="jsType">number</span>
 * </span>
 * ```
 */
export type RecipeRuleObj = {|
    type: 'RecipeRule',
    itemprop: string,
    makeHref?: boolean,
    includedType?: Set<OneObjectTypeNames | '*'>,
    isId?: boolean,
    multiple?: boolean,
    hashLink?: boolean,  // ONE object link (plain hash)
    idLink?: boolean,    // ID object link (plain hash)
    clobLink?: boolean,  // CLOB file link (plain hash)
    blobLink?: boolean,  // BLOB file link (plain hash)
    sequenceMatters?: boolean,
    jsType?: JsTypeStringsType,
    parser?: (json: string) => any
|};

/**
 * This is the union of the three Flow types for the same ONE object of type "Reference".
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
 * Reference to an ID object:
 * ```javascript
 * const obj = {
 *     type: 'Reference',
 *     id: idHash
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
 * Reference to an ID object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <span itemprop="id">${idHash}</span>
 * </span>
 * ```
 *
 * @global
 * @typedef {(IdReferenceObj | UnversionedReferenceObj | VersionedReferenceObj)} ReferenceObjUnion
 */
export type ReferenceObjUnion = IdReferenceObj | UnversionedReferenceObj | VersionedReferenceObj;

/**
 * This is one of three Flow types for the same ONE object of type "Reference".
 *
 * Make sure not to accidentally use this type of reference for a versioned object or
 * reverse map entries pointing back from the referenced object to the referencing one
 * (enabling lookups "back up the tree") will go astray (without an error).
 *
 * <b>Note:</b>
 *
 * Links to objects <b>must</b> be done using the "Reference" object type (and one of the three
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
 * <b>Note:</b>
 *
 * Links to objects <b>must</b> be done using the "Reference" object type (and one of the three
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
 * <b>Note:</b>
 *
 * Links to objects <b>must</b> be done using the "Reference" object type (and one of the three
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
 *     id: idHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to an ID object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/Reference">
 *   <span itemprop="id">${idHash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} IdReferenceObj
 * @property {'Reference'} type
 * @property {SHA256Hash} id The ID hash representing all versions of the referenced object. The
 * {@link VersionMap} is stored under this hash and {@link ReverseMap}s for all versions of this
 * object are stored under a hash dependent on the ID hash.
 */
export type IdReferenceObj = {|
    type: 'Reference',
    id: SHA256Hash
|};

/**
 * Mimic the {@link UnversionedObjectCreation} object returned by the unversioned object
 * creation function.
 *
 * Included in PlanEnd objects to store the UnversionedObjectCreation(s) of objects of all
 * unversioned objects created by the Plan.
 *
 * There are different ONE object types for CLOBs, BLOBs and unversioned ONE objects even though
 * they have the same properties. The reason is that in the respective recipe the hash is marked
 * as linking to a CLOB, a BLOB or an unversioned object respectively. This matters because
 * different file types have to be treated differently, for example BLOBs require binary
 * transfers while all other file types are UTF-8 text.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'UnversionedCreationResult',
 *     object: {
 *         type: 'Reference',
 *         hash: hash
 *     },
 *     objType: 'CustomObjectType',
 *     status: 'exists'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="..." itemscope itemtype="http://gecko.io/UnversionedCreationResult">
 *   <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *   </span>
 *   <span itemprop="objType">CustomObjectType</span>
 *   <span itemprop="status">exists</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} UnversionedCreationResultObj
 * @property {'UnversionedCreationResult'} type
 * @property {UnversionedReferenceObj} object Instead of the actual object as in
 * {@link VersionedObjectCreation} here we have a versioned object reference with the hash
 * @property {OneObjectTypeNames} objType The ONE type name of the created object
 * @property {ObjectCreationStatus} status The object is new or it already existed
 */
export type UnversionedCreationResultObj = {|
    type: 'UnversionedCreationResult',
    object: UnversionedReferenceObj,
    objType: OneObjectTypeNames,
    status: ObjectCreationStatus
|};

/**
 * Mimic the {@link VersionedObjectCreation} object returned by the versioned object creation
 * function.
 *
 * Included in PlanEnd objects to store the VersionedObjectCreation(s) actually returned by the
 * Plan function which can be less than the actually created versioned objects, for example, a
 * Plan might return only parent objects after creating a hierarchy of objects.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'VersionedCreationResult',
 *     object: {
 *         type: 'Reference',
 *         hash: objectHash,
 *         idHash: idHash
 *     },
 *     objType: 'Mailbox',
 *     status: 'new'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="objectVersioned" itemscope itemtype="http://gecko.io/VersionedCreationResult">
 *   <span itemprop="object" itemscope itemtype="http://gecko.io/Reference">
 *     <a itemprop="hash" href="${objectHash}">${hash}</a>
 *     <span itemprop="id">${idHash}</span>
 *   </span>
 *   <span itemprop="objType">Mailbox</span>
 *   <span itemprop="status">'new'</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} VersionedCreationResultObj
 * @property {'VersionedCreationResult'} type
 * @property {VersionedReferenceObj} object Instead of the actual object as in
 * {@link VersionedObjectCreation} here we have a versioned object reference with the hash
 * and the ID hash
 * @property {OneVersionedObjectTypeNames} objType Since we don't have the actual object as in
 * {@link VersionedObjectCreation} where the type is available on the `type` property the ONE
 * object type name of the created object is stored in this property
 * @property {ObjectCreationStatus} status The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed
 */
export type VersionedCreationResultObj = {|
    type: 'VersionedCreationResult',
    object: VersionedReferenceObj,
    objType: OneVersionedObjectTypeNames,
    status: ObjectCreationStatus
|};

const MessageBus = require('./message-bus.js').create('object-recipes');
const TypeChecks = require('./type-checks.js');

/**
 * In addition to ONE object type names declared in recipes we have one type with the meaning of
 * "everything not a ONE object". For example, it is used during Chum synchronization to inform a
 * remote instance about the type behind a hash to select the right method (binary websocket stream
 * transfer) to obtain the file. We define it as a string constant in one place to be sure there
 * is only one such string in the code and only one place to change it.
 * @type {'BINARY'}
 */
module.exports.BINARY = 'BINARY';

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
                includedType: new Set(['Reference', '*']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to ID hashes of persons
                // <span itemprop="person" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'person',
                // ID reference
                includedType: new Set(['Reference', 'Person']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // References to ID hashes of groups
                // <span itemprop="group" itemscope itemtype="http://gecko.io/Reference">
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'group',
                // ID reference
                includedType: new Set(['Reference', 'Group']),
                multiple: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'BlobCreationResult',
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
                // This property is used in PlanEnd's "object" array. In order to recreate the
                // original Plan result completely "status" (new, exists) needs to be stored as
                // well.
                // <span itemprop="status">${"new"|"exists"}</span>
                itemprop: 'status'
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
                sequenceMatters: true,
                multiple: true  // always 2
            },
            {
                type: 'RecipeRule',
                // Person hash of the two persons who can exchange data via this Chum.
                // Also used to authenticate the remote user.
                // <span itemprop="person">personHash</span>
                itemprop: 'person',
                isId: true,
                sequenceMatters: true,
                multiple: true  // always 2
            },
            {
                type: 'RecipeRule',
                // Milliseconds-since 1/1/1970 timestamp
                // <span itemprop="highestRemoteTimestamp">timestamp</span>
                itemprop: 'highestRemoteTimestamp',
                jsType: 'number'
            },
            // The transfer lists cannot be saved as "array of two" (pairs) because they already
            // are arrays (multiple:true), and saving them as JSON-encoded strings is not
            // possible since that would prevent the reverse-map updates for the reference links
            // as well as any other hash-link based functionality.
            {
                type: 'RecipeRule',
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="AtoBObjects" itemscope itemtype="http://gecko.io/Reference">
                //     .... (id, versioned, unversioned reference)
                // </span>
                itemprop: 'AtoBObjects',
                includedType: new Set(['Reference', '*']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // References a ONE Object (versioned, unversioned or by ID)
                // <span itemprop="BtoAObjects" itemscope itemtype="http://gecko.io/Reference">
                //     .... (id, versioned, unversioned reference)
                // </span>
                itemprop: 'BtoAObjects',
                includedType: new Set(['Reference', '*']),
                multiple: true
            },
            // Transfers of CLOBs/BLOBs (non ONE objects) need to be plain hashes
            {
                type: 'RecipeRule',
                // Links to CLOBs or BLOBs
                // <span itemprop="AtoBOther">hash</span>
                itemprop: 'AtoBOther',
                hashLink: true,
                multiple: true
            },
            {
                type: 'RecipeRule',
                // Links to CLOBs or BLOBs
                // <span itemprop="BtoAOther">hash</span>
                itemprop: 'BtoAOther',
                hashLink: true,
                multiple: true
            },
            {
                type: 'RecipeRule',
                // For logging purposes: List of hashes of files sent for which we did not
                // receive an acknowledgement
                // <span itemprop="unacknowledged">["hash1","hash2"]</span>
                itemprop: 'unacknowledged',
                jsType: 'object',
                parser: json => new Set(JSON.parse(json))
            },
            {
                type: 'RecipeRule',
                // For logging purposes: statistical data
                // <span itemprop="statistics">{sent:...,received:...}</span>
                itemprop: 'statistics',
                jsType: 'object'
            },
            {
                type: 'RecipeRule',
                // For logging purposes: List of errors raised by importer or exporter
                // <span itemprop="errors">["..."]</span>
                itemprop: 'errors',
                jsType: 'object'
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'ClobCreationResult',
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
                // This property is used in PlanEnd's "object" array. In order to recreate the
                // original Plan result completely "status" (new, exists) needs to be stored as
                // well.
                // <span itemprop="status">${"new"|"exists"}</span>
                itemprop: 'status'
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
                includedType: new Set(['Reference', 'Person']),
                multiple: true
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
                includedType: new Set(['Reference', 'Person']),
                isId: true
            },
            {
                type: 'RecipeRule',
                // Reference to Recipe objects.
                // <span itemprop="recipe" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                // </span>
                itemprop: 'recipe',
                includedType: new Set(['Reference', 'Recipe']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // Reference to Module objects.
                // <span itemprop="module" itemscope itemtype="http://gecko.io/Reference">
                //   <a itemprop="hash" href="${hash}">${hash}</a>
                //   <span itemprop="id">${hash}</a>
                // </span>
                itemprop: 'module',
                includedType: new Set(['Reference', 'Module']),
                multiple: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'Link',
        rule: [
            {
                type: 'RecipeRule',
                // MANDATORY
                itemprop: 'object',
                includedType: new Set(['Reference', '*'])
            },
            {
                type: 'RecipeRule',
                // OPTIONAL
                // Link object for ONE objects included in the main object (that themselves can
                // have links - recursion).
                // <span itemprop="referenceLink" itemscope itemtype="http://gecko.io/Link">
                //     ...
                // </span>
                itemprop: 'referenceLink',
                includedType: new Set(['Link']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // OPTIONAL
                // See "referenceLink" property above, but this is for CLOB files
                // <a itemprop="clobLink" href="${hash}">${hash}</a>
                itemprop: 'clobLink',
                clobLink: true,
                multiple: true
            },
            {
                type: 'RecipeRule',
                // OPTIONAL
                // See "referenceLink" property above, but this is for BLOB files
                // <a itemprop="blobLink" href="${hash}">${hash}</a>
                itemprop: 'blobLink',
                blobLink: true,
                multiple: true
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
                itemprop: 'version'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="provides">types provided by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'provides',
                multiple: true
            },
            {
                type: 'RecipeRule',
                // <span itemprop="requires">types required by the Module</span>
                // list of type recipes (from this file or future alternatives)
                itemprop: 'requires',
                multiple: true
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
                itemprop: 'name'
            },
            {
                type: 'RecipeRule',
                // SHA-256 hash of a password
                // <span itemprop="secret">secret to authenticate</span>
                itemprop: 'secret'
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
                includedType: new Set(['Reference', 'Module'])
            },
            {
                type: 'RecipeRule',
                // Modules for which we have a Module object to point to. These are versioned code
                // modules stored in ONE storage itself.
                itemprop: 'moduleDependency',
                includedType: new Set(['Reference', 'Module']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // Modules for which we don't have a hash but only a name. These are 3rd party
                // modules e.g. npm packages but also core ONE library modules.
                // <span itemprop="namedDependency">${string}</span>
                itemprop: 'namedDependency',
                multiple: true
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
                jsType: 'number'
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
                jsType: 'number'
            },
            {
                type: 'RecipeRule',
                // The hash of Plan objects created by plan (above).
                itemprop: 'child',
                includedType: new Set(['Reference', 'Plan']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all versioned
                // objects created by that Plan.
                itemprop: 'objectVersioned',
                includedType: new Set(['VersionedCreationResult']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all unversioned
                // objects created by that Plan.
                itemprop: 'objectUnversioned',
                includedType: new Set(['UnversionedCreationResult']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all CLOBs created
                // by that Plan.
                itemprop: 'clob',
                includedType: new Set(['ClobCreationResult']),
                multiple: true
            },
            {
                type: 'RecipeRule',
                // The results of the Plan in the form of the creation results of all BLOBs created
                // by that Plan.
                itemprop: 'blob',
                includedType: new Set(['BlobCreationResult']),
                multiple: true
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
                sequenceMatters: true,
                multiple: true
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
                includedType: new Set(['RecipeRule']),
                multiple: true,
                sequenceMatters: true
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
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // type?: Set<OneObjectTypeNames | '*'>,
                // <span itemprop="includedType">${}</span>
                itemprop: 'includedType',
                jsType: 'object',
                parser: json => new Set(JSON.parse(json))
            },
            {
                type: 'RecipeRule',
                // <span itemprop="isId">${true}</span>
                itemprop: 'isId',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="multiple">${true}</span>
                itemprop: 'multiple',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="hashLink">${true}</span>
                itemprop: 'hashLink',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="idLink">${true}</span>
                itemprop: 'idLink',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="clobLink">${true}</span>
                itemprop: 'clobLink',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="blobLink">${true}</span>
                itemprop: 'blobLink',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // <span itemprop="sequenceMatters">${true}</span>
                itemprop: 'sequenceMatters',
                jsType: 'boolean'
            },
            {
                type: 'RecipeRule',
                // jsType?: JsTypeStringsType
                // <span itemprop="jsType">${'string'|'boolean'|'number'|'object'}</span>
                itemprop: 'jsType'
            },
            {
                type: 'RecipeRule',
                // If jsType is 'object' one can have a custom "parser" function that gets the
                // JSON string as argument
                // <span itemprop="parser">...Javascript parser function body code...</span>
                itemprop: 'parser',
                jsType: 'function'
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
                makeHref: true
            },
            {
                type: 'RecipeRule',
                // VERSIONED object reference: MANDATORY
                // UNVERSIONED object reference: undefined
                // ID object reference: MANDATORY
                // The ID hash of the object the reference points to (which is the concrete hash).
                // <span itemprop="id">${hash}</span>
                itemprop: 'id',
                idLink: true
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'UnversionedCreationResult',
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
                includedType: new Set(['Reference', '*'])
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
                // This property is used in PlanEnd's "object" array. In order to recreate the
                // original Plan result completely "status" (new, exists) needs to be stored as
                // well.
                // <span itemprop="status">${"new"|"exists"}</span>
                itemprop: 'status'
            }
        ]
    },

    {
        type: 'Recipe',
        name: 'VersionedCreationResult',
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
                includedType: new Set(['Reference', '*'])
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
                // This property is used in PlanEnd's "object" array. In order to recreate the
                // original Plan result completely "status" (exists, new) needs to be stored as
                // well.
                // <span itemprop="status">${"new"|"exists"}</span>
                itemprop: 'status'
            }
        ]
    }
    // The .map() saves us from having to create the array of [string,recipe] needed to
    // initialize the Map - and we really want a Map not an array to make lookups just a tiny
    // bit easier than a full array search.
].map((recipe: RecipeObj) => [recipe.name, recipe]));

// Make a note of which recipes belong to the core of ONE. Those are not allowed to be deleted.
const CORE_TYPES: Set<string> = new Set(RECIPES.keys());

// This Set object is created when this module is loaded and contains the "type" strings of all
// recipes that have at least one ID property, which shows that it is a recipe for a versioned
// object.
const VERSIONED_OBJECTS: Set<string> = new Set();

for (const [type, recipe]: [string, RecipeObj] of RECIPES.entries()) {
    if (recipe.rule.some((rule: RecipeRuleObj): boolean | void => rule.isId)) {
        VERSIONED_OBJECTS.add(type);
    }
}

// Create an extra variable with a Flow type annotation because if we simply put the Set
// directly on module.exports.JS_TYPE_STRINGS (below) Flow complains about a "missing annotation".
const JS_TYPE_STRINGS: Set<JsTypeStringsType> = new Set([
    'string', 'boolean', 'number', 'object'
]);

/**
 * The Javascript types supported in ONE object values. These type strings are used in ONE object
 * recipes to describe values. ONE automatically converts from and to these values when writing
 * or reading a ONE object microdata representation.
 * Set object containing the values "string" | "boolean" | "number" | "object" | "Map" | "Set"
 * @global
 * @type {Set.<JsTypeStringsType>}
 */
module.exports.JS_TYPE_STRINGS = JS_TYPE_STRINGS;

/**
 * A simple function to check if a string corresponds to a ONE object type name for which we
 * have a recipe.
 * @param {string} type Any string
 * @returns {boolean} Returns true if the given string is the name of a type that we have a
 * recipe consisting of an array of rules for.
 */
module.exports.hasType = function (type: string): boolean {
    return RECIPES.has(type);
};

/**
 * This function aids the type checker (Flow) because it "converts" a string to a
 * OneObjectTypeNames value.
 * @param {string} type Any string
 * @returns {OneObjectTypeNames} Returns the type string which now is guaranteed to be of type
 * OneObjectTypeNames
 * @throws {TypeError} Throw a TypeError if the given type string is not an identifier for a recipe
 */
module.exports.ensureValidType = function (type: string): OneObjectTypeNames {
    if (RECIPES.has(type)) {
        // Forced Flow type casting by going through "any"
        return ((type: any): OneObjectTypeNames);
    }

    throw new TypeError(`Detected type "${type}" is not in recipes`);
};

/**
 * Returns the {@link RecipeObj} object describing how a ONE object of the given type looks like.
 *
 * ### Example
 *
 * See {@link module:object-recipes.addRecipe|addRecipe} for an example of a definition of a
 * versioned ONE object. Using that example of a `Mailbox` object the following code
 * ```
 * console.log(
 *     ObjectRecipes.getRecipe('Mailbox')
 * );
 * ```
 *
 * might produce output that looks like this:
 * ```
 * {
 *     type: 'Recipe',
 *     name: 'Mailbox',
 *     rule: [
 *         {
 *            type: 'RecipeRule',
 *            itemprop: 'account',
 *            isId: true
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: 'name',
 *             isId: true
 *         },
 *         {
 *             type: 'RecipeRule',
 *             itemprop: 'uidEmailBlobMap',
 *             jsType: 'object'
 *         }
 *     ]
 * }
 * ```
 * @param {OneObjectTypeNames|string} type The name of a ONE object type for which we have a recipe
 * @returns {RecipeObj} returns a Recipe object describing the ONE object type
 * @throws {TypeError} If the given type is unknown
 */
module.exports.getRecipe = function (type: string): RecipeObj {
    const recipe: ?RecipeObj = RECIPES.get(type);

    // If we have a recipe for such a type we accept it. We check the string against RECIPES as
    // a more complete test: The type string can be anything at this point given how we still
    // have to look for the two characters ">
    if (recipe) {
        return recipe;
    } else {
        throw new TypeError(`Type "${type}" not found in recipes`);
    }
};

/**
 * Add a recipe from memory. The "Recipe" object may or may not exist in storage.
 *
 * A recipe consists of an array of objects of type RecipeRuleObj for the given type ("name")
 * string. The recipe's rules are checked for the property names and the corresponding types but
 * no further: For example, if you forget "itemprop" (mandatory, a string) in a rule, or if you
 * have the wrong type of item on a rule property a TypeError is thrown. However, for "type" and
 * a rule's "itemprop" string property we only guard against HTML-breaking "<" and ">" and
 * against whitespace, and we don't check if any other recipes you refer to exist and a wide
 * range of conceivable problems.
 *
 * A recipe for a ONE object type consists of arrays of objects describing the data properties.
 * Allowed rule properties are explained in {@link RecipeRuleObj}, short summary:
 *
 * Mandatory:
 *
 * - itemprop: string
 *
 * Optional:
 *
 * - makeHref: boolean
 * - includedType: Set<OneObjectTypeNames | '*'>  // '*' means any known ONE object type
 * - isId: boolean
 * - multiple: boolean
 * - hashLink: boolean -- object link (plain hash)
 * - idLink: boolean -- object ID link (plain hash)
 * - clobLink: boolean -- CLOB file link (plain hash)
 * - blobLink: boolean -- BLOB file link (plain hash)
 * - sequenceMatters: boolean
 * - jsType: JsTypeStringsType ('string' | 'boolean' | 'number' | 'object')
 *
 * ### Example
 *
 * The following code adds a recipe for a ONE object type "Mailbox":
 *
 * ```
 * const ObjectRecipes = require('One/lib/object-recipes.js');
 *
 * if (!ObjectRecipes.hasType('Mailbox')) {
 *     ObjectRecipes.addRecipe({
 *         type: 'Recipe',
 *         name: 'Mailbox',
 *         rule: [
 *             // A SHA-256 hash pointing to an ImapAccount object that this mailbox belongs to.
 *             // Both the account and the name are the ID attributes of this VERSIONED object,
 *             // meaning any Mailbox object with the same account and name will be a version of
 *             // the same object, varying only in the data properties not marked as "isID:true".
 *             { itemprop: 'account', isId: true, includedType: new Set(['Reference','Account']) },
 *             { itemprop: 'name', isId: true },
 *             // This is an IMAP protocol feature to check if the IMAP-UIDs from last time are
 *             // still valid. This 32 bit integer can be fully represented by a Javascript number.
 *             { itemprop: 'uidValidity', jsType: 'number' },
 *             // A JSON-stringified UID => Email-BLOB-hash map
 *             { itemprop: 'uidEmailBlobMap', jsType: 'object' },
 *         ]
 *     });
 * }
 * ```
 *
 * A ONE object created using this recipe would look like this (indentation and newlines added
 * fore readability, not present in the actual microdata):
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/Mailbox">
 *   <span itemprop="account">8296cf598c1af767b5287....2bd96eae03448da3066aa</span>
 *   <span itemprop="name">INBOX</span>
 *   <span itemprop="uidValidity">1455785767</span>
 *   <span itemprop="uidEmailBlobMap">...[JSON]....</span>
 * </span>
 * ```
 * @param {RecipeObj} uncheckedRecipe (Hopefully) a {@link RecipeObj|ONE "Recipe" object}
 * @returns {undefined} Returns nothing, but if a type with the given name already exists it
 * throws an error, also if the given recipe does not pass a few basic tests
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
module.exports.addRecipe = function (uncheckedRecipe: RecipeObj): void {
    // Throws a TypeError if it is not a valid Recipe object
    const recipe = TypeChecks.ensureRecipeObj(uncheckedRecipe);

    if (RECIPES.has(recipe.name)) {
        throw new Error(`A recipe for type "${recipe.name}" already exists`);
    }

    if (recipe.rule.some((rule: RecipeRuleObj): boolean | void => rule.isId)) {
        VERSIONED_OBJECTS.add(recipe.name);
    }

    RECIPES.set(recipe.name, recipe);

    MessageBus.send('log', `Added recipe for "${recipe.name}" to the runtime environment`);
};

/**
 * Remove a recipe from memory. ONE core types are not removable.
 * @param {string} type ONE object type name of the recipe
 * @returns {boolean} Returns true if the recipe existed and has been removed, or false if the
 * recipe does not exist or if it is a core type that must not be removed.
 */
module.exports.removeRecipe = function (type: string): boolean {
    if (CORE_TYPES.has(type)) {
        return false;
    }

    return RECIPES.delete(type);
};

/**
 * Any ONE object with a recipe where any one rule is for a property where `isId: true` is a
 * <i>versioned object</i> with an idHash common to all versions, a version map (stored using
 * the idHash) pointing to all versions.
 *
 * ### Example
 *
 * See {@link module:object-recipes.addRecipe|addRecipe} for an example of a definition of a
 * versioned ONE object. Using that example of a `Mailbox` object the following call would
 * return `true` and the output would be `"Mailbox" is a versioned type`:
 * ```
 * if (ObjectRecipes.isVersionedObjectType('Mailbox')) {
 *     console.log('"Mailbox" is a versioned type');
 * }
 * ```
 * @param {string} type A ONE object type string (or any string really)
 * @returns {boolean} True if the given type is the type name of a versioned ONE object, false
 * otherwise.
 * @throws {TypeError} If the given type is unknown
 */
module.exports.isVersionedObjectType = function (type: string): boolean {
    // First make sure the type is actually known at all.
    if (RECIPES.has(type)) {
        return VERSIONED_OBJECTS.has(type);
    } else {
        throw new TypeError(`Type "${type}" not found in recipes`);
    }
};

// const isVersionedObjectType = module.exports.isVersionedObjectType;

/**
 * Get an array with all known types.
 * @returns {Array.<OneObjectTypeNames>} Returns an array of names of currently known (registered)
 * ONE object types.
 */
module.exports.getKnownTypes = function (): Array<OneObjectTypeNames> {
    // For Flow: In general we use "string" for the keys because things like asking if some string
    // we got from storage is a valid object type string already leads to Flow errors.
    // However, here we want to be specific, so we apply a type-cast
    return ((Array.from(RECIPES.keys()): any): Array<OneObjectTypeNames>);
};

/**
 * TODO What about recursion (included types)
 * Get an array with all types whose rules allow Reference objects to the given type. References
 * can only be made from versioned to other versioned objects because only those objects have
 * ReverseMaps (i.e. they can be referenced) and only for those objects ReverseMaps are created and
 * updated (i.e. they can do the referencing).
 * @property {OneVersionedObjectTypeNames} type The name of a versioned object
 * @returns {Array.<OneObjectTypeNames>} Returns an array of names of currently known (registered)
 * ONE object types.
 */
/*
module.exports.getTypesReferencingType = function (
    type: OneVersionedObjectTypeNames
): Array<OneVersionedObjectTypeNames> {
    if (!isVersionedObjectType(type)) {
        throw TypeError(`"${type}" is not a versioned object type`);
    }

    const names: Array<OneVersionedObjectTypeNames> = [];

    // I created a "modern" version of this using .map, .filter, .reduce - but in this case the
    // for...of loop is much more readable.

    for (const [name, recipe] of RECIPES.entries()) {
        if (
            recipe.rule.some((rule: RecipeRuleObj) => {
                // Flow needs this because it is afraid the "has" function could mutate "rule" /s
                const includedType = rule.includedType;
                return includedType instanceof Set &&
                    includedType.has('Reference') &&
                    (includedType.has(type) || includedType.has('*'));
            })
        ) {
            names.push(
                // Flow type cast because RECIPE keys are "string" (can't use a more restrictive
                // type or an app cannot check a string )
                ((name: any): OneVersionedObjectTypeNames)
            );
        }
    }

    return names;
};
*/
