// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module defines the core ONE object types. It has the Flow type definitions as well as
 * the recipes.
 *
 * **The module deliberately does not import any other module.** This ensures that there are no
 * cyclic imports (Flow type imports don't count, they don't exist any more at runtime).
 * @module
 */

import type {ObjectCreationStatus} from './storage.js';
import type {WebsocketStatistics} from './websocket-promisifier.js';

/**
 * Create an alias for "string" that nevertheless to human readers of the code better shows the
 * meaning: This variable or parameter isn't just any string, it's a crypto-hash.
 * @global
 * @typedef {string} SHA256Hash A SHA-256 hash in the form of 64 hexadecimal characters (lowercase)
 */
// "OUTSOURCED" to global definition in flow-typed/one.core.js because if we do it here it is not
// opaque within this file itself, which causes issues. So we would have to put it into an extra
// file in any case, so I decided to just make it global.
// export opaque type SHA256Hash: string = string;

/**
 * For Flow: The generic type "Function" was deprecated, but having a simple word is much more
 * readable than the complex Flow syntax that is supposed to be used instead. That is why we
 * create our own alias name.
 * @private
 * @typedef {Function} AnyFunction
 */
export type AnyFunction = (...args: any) => any;

/**
 * The same as {@link AnyFunction} but the function must return a promise.
 * @private
 * @typedef {Function} AnyAsyncFunction
 * @returns {Promise<*>} Returns a promise
 */
export type AnyAsyncFunction = (...args: any) => Promise<any>;

/**
 * For Flow: The generic type "Object" was deprecated, but having a simple word is much more
 * readable than the complex Flow syntax that is supposed to be used instead. That is why we
 * create our own alias name.
 * @private
 * @typedef {Object} AnyObject
 */
export type AnyObject = {[key: string]: any};

/**
 * This is a shortcut type so that instead of having to write the lengthy `void | T` one can
 * simply write `Void<T>`. This is better than writing `?T` because that would include `null`.
 * @private
 * @typedef {undefined|T} Void
 */
export type Void<T> = void | T;

/**
 * This is a shortcut type so that instead of having to write the lengthy `null | T` one can
 * simply write `Null<T>`. This is better than writing `?T` because that would include `undefined`.
 * @private
 * @typedef {null|T} Null
 */
export type Null<T> = null | T;

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * See
 * - {@link https://github.com/facebook/flow/issues/4672}
 * - {@link https://github.com/facebook/flow/issues/854}
 * @private
 * @typedef {Function} ExtractArguments
 */
type ExtractArguments =
    & (<V>((...args: V) => any) => (V & V))
    & (<A, V: []>((...args: V) => any) => ([]))
    & (<A, V: [A]>((...args: V) => any) => ([A]))
    & (<A, B, V: [A, B]>((...args: V) => any) => ([A, B]))
    & (<A, B, C, V: [A, B, C]>((...args: V) => any) => ([A, B, C]))
    & (<A, B, C, D, V: [A, B, C, D]>((...args: V) => any) => ([A, B, C, D]))
    & (<A, B, C, D, E, V: [A, B, C, D, E]>((...args: V) => any) => ([A, B, C, D, E]))
    & (<A, B, C, D, E, F, V: [A, B, C, D, E, F]>((...args: V) => any) => ([A, B, C, D, E, F]));

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * Uses the {@link ExtractArguments} Flow helper and Flow's `$Call` to extract arguments of a
 * function into an array (limited to max. 6 parameters).
 * @private
 * @typedef {Function} Arguments
 * @param {FlowFunctionType} F
 * @returns {Array<FlowTypes>} Returns the types of the function's parameters as an array
 */
export type Arguments<T> = $Call<ExtractArguments, T>;

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * Source: https://flow.org/en/docs/types/utilities/
 * Takes a function type, and returns its return type. This is useful if you want to get the
 * return type of some function without actually calling it at runtime.
 * @private
 * @typedef {Function} ExtractReturnType
 */
type ExtractReturnType = <T, U>((...args: Array<U>) => T) => T;

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * @private
 * @typedef {Function} ReturnType
 * @param {FlowFunctionType} F
 * @returns {FlowType} Returns the type of the return value of the function
 */
export type ReturnType<F> = $Call<ExtractReturnType, F>;

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * Source: https://flow.org/en/docs/types/utilities/
 * Takes a function type, and returns its return type. This is useful if you want to get the
 * return type of some function without actually calling it at runtime.
 * @private
 * @typedef {Function} ExtractPromiseReturnType
 */
type ExtractPromiseReturnType = <T, U>((...args: Array<U>) => Promise<T>) => T;

/**
 * FLOW ONLY HELPER - this type is used with Flow types, not for/with Javascript code
 * @private
 * @typedef {Function} PromiseReturnType
 * @param {FlowFunctionType} F
 * @returns {FlowType} Returns the type of the return value of the function, unwrapped from the
 * promise
 */
export type PromiseReturnType<F> = $Call<ExtractPromiseReturnType, F>;

/**
 * A list of all string constants for all ONE object types for which we have a recipe.
 * The "type" property strings, not the Flow types.
 * @global
 * @typedef {
 *   "Link" | "Plan" | "Reference" | "ReferenceToBlob" | "ReferenceToClob" | "ReferenceToId"
 * } OneUnversionedObjectTypeNames
 */
export type OneUnversionedObjectTypeNames = 'Link' | 'Plan' | 'Reference' | 'ReferenceToBlob' |
    'ReferenceToClob' | 'ReferenceToId' |
    AppUnversionedObjectTypeNames | AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *   PlanObj | ReferenceObj | ReferenceToIdObj | ReferenceToBlobObj | ReferenceToClobObj |
 *   VersionMapObj
 * } OneUnversionedObjectTypes
 */
export type OneUnversionedObjectTypes = PlanObj | ReferenceObj | ReferenceToIdObj |
    ReferenceToBlobObj | ReferenceToClobObj | AppUnversionedObjectTypes;

/**
 * A list of all string constants for all *versioned* ONE object types.
 * The "type" property strings, not the Flow types.
 * NOTE: ALSO ADJUST the switch/case statement in chum-client-http.js (implemented that awkwardly
 * because Flow only understands string literal comparisons for disjoint union types)
 * @global
 * @typedef {
 *     "Access" | "AccessMutable" | "Chum" | "Group" | "Instance" | "InstanceOptions" | "Module" |
 *     "Person" | "Recipe"
 * } OneVersionedObjectTypeNames
 */
export type OneVersionedObjectTypeNames = 'Access' | 'AccessMutable' | 'Chum' | 'Group' |
    'IdAccess' | 'Instance' | 'InstanceOptions' | 'Module' | 'Person' | 'Recipe' |
    AppVersionedObjectTypeNames;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *     AccessObj | ChumObj | GroupObj | IdAccessObj | InstanceObj | InstanceOptionsObj | ModuleObj |
 *     PersonObj | RecipeObj
 * } OneVersionedObjectTypes
 */
export type OneVersionedObjectTypes = AccessObj | ChumObj | GroupObj | IdAccessObj | InstanceObj |
    InstanceOptionsObj | ModuleObj | PersonObj | RecipeObj | AppVersionedObjectTypes;

/**
 * The list only includes core ONE object types since this documentation is only for ONE core.
 * Applications add their own additional types.
 * @global
 * @typedef {
 *   AccessIdObj | ChumIdObj | GroupIdObj | InstanceIdObj | InstanceOptionsIdObj | ModuleIdObj |
 *   PersonIdObj | RecipeIdObj
 * } OneVersionedIdObjectTypes
 */
export type OneVersionedIdObjectTypes = AccessIdObj | ChumIdObj | GroupIdObj | InstanceIdObj |
    InstanceOptionsIdObj | ModuleIdObj | PersonIdObj | RecipeIdObj | AppVersionedIdObjectTypes;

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
 * exporter and importer respectively for `clobReference` links. The storage function
 * `getFileType` only recognizes ONE objects and "BINARY", it does not check if a binary file is
 * "UTF8".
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
 * - regexp (A regular Expression object)
 * - object (includes arrays)
 * - Map (Javascript Map object)
 * - Set (Javascript Set object)
 *
 * Conversion from and to the types is performed upon writing and reading ONE microdata objects:
 *
 * When reading microdata and creating a Javascript object representation of the ONE object
 * the strings will be converted to these types if the respective rule for the item has type
 * information. By default everything remains a string.
 *
 * @global
 * @typedef {("string"|"boolean"|"number"|'regexp'|"object"|"Map"|"Set")} ValueTypeStrings
 */
export type ValueTypeStrings =
    'string'
    | 'boolean'
    | 'number'
    | 'regexp'
    | 'object'
    | 'Map'
    | 'Set';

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
 *         hash: hash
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
 * <span itemprop="item" itemscope itemtype="http://refin.io/Access">
 *   <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *   </span>
 *   <span itemprop="grant" itemscope itemtype="http://refin.io/Reference">
 *     <a itemprop="hash" href="${grantHash}">${grantHash}</a>
 *   </span>
 *   <span itemprop="grant" itemscope itemtype="http://refin.io/Reference">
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
 * @property {Array<ReferenceToIdObj>} [person] An array of ID references to Person  objects. The
 * right is granted to *all* versions of a referenced Person ID object.
 * @property {Array<ReferenceToIdObj>} [group] An array of ID references to Group objects. *Only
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
 * @private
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
 * @property {Array<ReferenceToIdObj>} [person] An array of ID references to Person  objects. The
 * right is granted to *all* versions of a referenced Person ID object.
 * @property {Array<ReferenceToIdObj>} [group] An array of ID references to Group objects. *Only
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
 * @private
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
 * <span itemscope itemtype="http://refin.io/Chum">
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
 * @property {Array<string>} instance A pair of instance names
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
 * @property {Array<ReferenceObj>} AtoBObjects Record of all transfers from A to B
 * @property {Array<ReferenceToBlobObj|ReferenceToClobObj>} AtoBOther Record of all transfers from
 * A to B
 * @property {Array<ReferenceObj>} BtoAObjects Record of all transfers from B to A
 * @property {Array<ReferenceToBlobObj|ReferenceToClobObj>} BtoAOther Record of all transfers from
 * B to A
 * @property {Array<Error>} errors Record of exceptions encountered while running
 * @property {Set<SHA256Hash>} [unacknowledged] List of hashes of files sent for which we did not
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
    AtoBObjects: Array<ReferenceObj>,
    BtoAObjects: Array<ReferenceObj>,
    AtoBOther: Array<ReferenceToBlobObj>,
    BtoAOther: Array<ReferenceToBlobObj>,
    errors: Array<Error>,
    unacknowledged?: Set<SHA256Hash>,
    statistics?: WebsocketStatistics
|};

/**
 * The ID object for the {@link ChumObj|Chum object} with only the ID properties
 * @private
 * @typedef {Object} ChumIdObj
 * @property {'Chum'} type Fixed string 'Chum'
 * @property {string} name
 * @property {Array<string>} instance A pair of instance names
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
 *             idHash: Person1-idHash
 *         },
 *         {
 *             type: 'ReferenceToId',
 *             idHash: Person2-idHash
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemprop="item" itemscope itemtype="http://refin.io/Group">
 *   <span itemprop="name">${name}</span>
 *   <span itemprop="personId" itemscope itemtype="http://refin.io/ReferenceToId">
 *     <span itemprop="idHash">${Person1-idHash}</span>
 *   </span>
 *   <span itemprop="personId" itemscope itemtype="http://refin.io/ReferenceToId">
 *     <span itemprop="idHash">${Person2-idHash}</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} GroupObj
 * @property {'Group'} type Fixed string 'Group'
 * @property {string} name
 * @property {Array<ReferenceToIdObj>} personId
 *
 */
export type GroupObj = {|
    type: 'Group',
    name: string,
    personId: Array<ReferenceToIdObj>
|};

/**
 * The ID object for the {@link GroupObj|Group object} with only the ID properties
 * @private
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
 *         idHash: personIdHash
 *     },
 *     module: [
 *         {
 *             type: 'Reference',
 *             hash: moduleHash
 *         }
 *     ]
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/Instance">
 *   <span itemscope="name">InstanceName</span>
 *   <span itemprop="ownerId" itemscope itemtype="http://refin.io/ReferenceToId">
 *     <span itemprop="idHash">${personIdHash}</span>
 *   </span>
 *   <span itemprop="module" itemscope itemtype="http://refin.io/Reference">
 *     <a itemprop="hash" href="${moduleHash}">${module1-hash}</a>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} InstanceObj
 * @property {'Instance'} type
 * @property {string} name The name of the instance chosen by the user
 * @property {ReferenceToIdObj} ownerId An ID reference to all versions of a Person object
 * @property {Array<ReferenceObj>} [recipe] A list of ONE object recipes
 * @property {Array<ReferenceObj>} [module] A list of code modules
 */
export type InstanceObj = {|
    type: 'Instance',
    name: string,
    ownerId: ReferenceToIdObj,
    recipe: Array<ReferenceObj>,
    module: Array<ReferenceObj>
|};

/**
 * The ID object for the {@link InstanceObj|Instance object} with only the ID properties
 * @private
 * @typedef {Object} InstanceIdObj
 * @property {'Instance'} type Fixed string 'Instance'
 * @property {string} name The name of the instance chosen by the user
 * @property {ReferenceToIdObj} ownerId An ID reference to all versions of a Person object
 */
export type InstanceIdObj = {|
    type: 'Instance',
    name: string,
    ownerId: ReferenceToIdObj
|};

/**
 * An InstanceOptions object describes the parameters available to initialize a one instance.
 * This can be used to share and reconfigure instances.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
 *     type: 'InstanceOptions',
 *     email: 'example@refinio.net',
 *     instanceName: 'fireTablet',
 *     createIfMissing: true,
 *     directory: 'ONE'
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/InstanceOptions">
 *   <span itemprop="email">example@refinio.net</span>
 *   <span itemprop="instanceName">fireTablet</span>
 *   <span itemprop="createIfMissing">true</span>
 *   <span itemprop="directory">ONE</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} InstanceOptionsObj
 * @property {'InstanceOptions'} type
 * @property {string} email - The email address of the user owning this ONE application
 * instance
 * @property {string} instanceName - A name given to the instance by the user
 * @property {boolean} [createIfMissing] If `true` and the instance does not yet exist
 * it is created, including all directories. If `false` and the instance does not exist the
 * promise is rejected with an error.
 * @property {boolean} [wipeStorage] - If `true` **all files in storage will be deleted** when
 * the instance is initialized. All files means *every single file*. Storage is wiped clean.
 * @property {string} [directory] - For filesystem based storage (node.js) the directory
 * where this ONE instances can store and read its objects. On browsers the name of the IndexedDB
 * database, if this is not set a default of "OneDB" is used. This option is unused on mobile
 * (react-native).
 */
export type InstanceOptionsObj = {
    type: 'InstanceOptions',
    email: string,
    instanceName: string,
    createIfMissing?: boolean,
    wipeStorage?: boolean,
    directory?: string
};

/**
 * The ID object for the {@link InstanceOptionsObj|InstanceOptions object} with only the ID
 * properties
 * @private
 * @typedef {Object} InstanceOptionsIdObj
 * @property {'InstanceOptions'} type Fixed string 'InstanceOptions'
 * @property {string} The email of the instance owner chosen by the user
 * @property {string} The instance name chosen by the user
 */
export type InstanceOptionsIdObj = {|
    type: 'InstanceOptions',
    email: string,
    instanceName: string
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
 *         '@one/message-bus.js',
 *         '@one/storage.js'
 *     ],
 *     code: clobHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/Module">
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
 * @property {Array<string>} [provides]
 * @property {Array<string>} [requires] The modules called from this module, extracted from
 * require() or import calls from its code
 * @property {string} [version] An optional version string
 * @property {SHA256Hash} [code] Link to a UTF-8 CLOB with the Javascript code for this module
 */
export type ModuleObj = {|
    type: 'Module',
    name: string,
    provides?: Array<string>,
    requires?: Array<string>,
    version?: string,
    code?: ReferenceToClobObj
|};

/**
 * The ID object for the {@link ModuleObj|Module object} with only the ID properties
 * @private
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
 * <span itemscope itemtype="http://refin.io/Person">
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
 * @private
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
 * When a Plan starts it is written into temporary storage. When the Plan is finished the now
 * complete Plan object is written into regular object storage, using the hash of the initial
 * Plan object. This way Plan objects can be found only knowing the initial starting conditions
 * of a Plan, without having to know the outcome and results.
 *
 * ### Example
 *
 * Javascript representation of a temporary initial Plan object written to temporary storage
 * before a Plan is started:
 *
 * ```javascript
 * const obj = {
 *     type: 'Plan',
 *     parameters: ['214bc57....585644c949233e'],
 *     moduleName: '@module/email-blob-parser',
 *     moduleHash: {
 *         type: 'Reference',
 *         hash: hash
 *     },
 *     namedDependency: ['@one/system/storage-streams.js', 'mailparser'],
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/Plan">
 *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
 *   <span itemprop="moduleName">@module/email-blob-parser</span>
 *   <span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *   </span>
 *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
 *   <span itemprop="namedDependency">mailparser</span>
 * </span>
 * ```
 *
 * If there is a Plan in temporary storage the Plan either is still being executed, or it did
 * not finish. If there is a Plan object in regular object storage it contains links to the objects
 * previously created by the Plan.
 *
 * ### Example
 *
 * Example for a final Plan object in regular object storage, written after a Plan was completed:
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/Plan">
 *   <span itemprop="parameters">["214bc57....585644c949233e"]</span>
 *   <span itemprop="moduleName">@module/email-blob-parser</span>
 *   <span itemprop="moduleHash" itemscope itemtype="http://refin.io/Reference">
 *     <a itemprop="hash" href="${hash}">${hash}</a>
 *   </span>
 *   <span itemprop="namedDependency">lib/system/storage-streams.js</span>
 *   <span itemprop="namedDependency">mailparser</span>
 *   <span itemprop="startTime">1498556726286</span>
 *   <span itemprop="endTime">1498556726932</span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *     </span>
 *     <span itemprop="objType">OneTest$Email</span>
 *     <span itemprop="status">new</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *     <span itemprop="timestamp">1521709477991</span>
 *   </span>
 *   <span itemprop="objectVersioned">
 *     <span itemprop="object" itemscope itemtype="http://refin.io/Reference">
 *       <a itemprop="hash" href="${hash}">${hash}</a>
 *     <span itemprop="timestamp">1521709477991</span>
 *     </span>
 *     <span itemprop="objType">Person</span>
 *     <span itemprop="status">exists</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="hash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="clob">
 *     <span itemprop="hash">${hash}</span>
 *     <span itemprop="status">new</span>
 *   </span>
 *   <span itemprop="returns">${hash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} PlanObj
 * @property {'Plan'} type
 * @property {string} parameters The (deterministic) JSON-stringified parameters the Plan was
 * called with
 * @property {string} [impureParam] Functions run as *impure Plans* use external state that is only
 * available after the function has been started, because it is obtained from an external
 * source. Pure Plans on the other hand are idempotent and always create the exact same result
 * (i.e. objects) when called with the exact same parameters. Since we cannot represent the at
 * Plan object creation still unknown external state we add this *dummy property*, which
 * is a timestamp combined with a random number as string. The random part serves two purposes:
 * For one, the timestamp only has millisecond resolution and it is plausible that there could
 * be calls to the same Plan within the same millisecond. Second, timestamps may not be
 * completely accurate all the time. If time is adjusted it is possible to end up with the same
 * timestamp again. Inclusion of this property into the Plan object leads to the creation of
 * a different Plan object and subsequent execution of the Plan module's code for the exact same
 * Plan module and parameters. Pure Plans, where this parameter remains undefined, instead
 * return an already existing result if the same Plan is called again.
 * @property {string} moduleName The name of the module the Plan was called to execute
 * @property {ReferenceObj} [moduleHash] Points to the Module object representing the code. This
 * is only set if the requested module is a versioned ONE module loaded from ONE storage.
 * @property {Array<ReferenceObj>} moduleDependency Module dependencies loaded from
 * {@link ModuleObj|Module} objects in ONE storage found by recursing into the modules loaded by
 * the Plan module
 * @property {Array<string>} namedDependency Module dependencies not loaded from ONE storage,
 * such as node.js or `npm` modules. We only have their name but no hash.
 * @property {number} startTime - Timestamp in milliseconds taken when the Plan was started,
 * just before writing the Plan object
 *
 * @property {number} [endTime] - Timestamp in milliseconds taken when the Plan was finished,
 * just before writing the final Plan object (*Only present finished Plans*)
 * @property {Array<SHA256Hash>} [child] - Array of hashes pointing to Plan objects of sub-Plans of
 * this Plan. (*Only present finished Plans*)
 *
 * @property {Object} [object] - Array of objects pointing to all objects created by this Plan.
 * (*Only present finished Plans*)
 * @property {ReferenceObj} object.reference - Instead of the actual object as in
 * {@link VersionedObjectResult} here we have a versioned object reference with the hash
 * and the ID hash.
 * @property {OneObjectTypeNames} object.type - Since we don't have the actual object as in
 * {@link VersionedObjectResult} object where the type is available on the `type` property the ONE
 * object type name of the created object is stored in this property.
 * @property {ObjectCreationStatus} object.status - The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed.
 * @property {SHA256Hash} [object.idHash] - The ID hash if it is a versioned object.
 * @property {number} [object.timestamp] - Timestamp of the version map entry, if this is data for
 * a versioned object
 *
 * @property {Array<BlobCreationResult>} [blob] - Array of hashes pointing to all BLOB files
 * created by this Plan. **Note:** The order may be randomly determined by the asynchronous object
 * creation. (*Only present finished Plans*)
 * @property {Array<ClobCreationResult>} [clob] - Array of hashes pointing to all CLOB (UTF-8)
 * text files created by this Plan. **Note:** The order may be randomly determined by the
 * asynchronous object creation. (*Only present finished Plans*)
 * @property {Array<Error>} [errors] (*Only present finished Plans*)
 * @property {SHA256Hash} [returns] - Array of hashes of those objects actually returned by the Plan
 * module's object creation function. (*Only present finished Plans*)
 * **Note:** If this array is ordered or random because of the asynchronous nature of object
 * creation (if nothing else is, at least the writes are) depends on the module's code. WE
 * ASSUME IT IS ORDERED (i.e. we will keep the order we get from the module).
 */
export type PlanObj = {|
    type: 'Plan',
    // The top-placed parameters are available before the Plan is started and are used to
    // calculate the hash of the Plan object
    parameters: string,
    impureParam?: string,
    moduleName: string,
    moduleHash?: ReferenceObj,
    moduleDependency?: Array<ReferenceObj>,
    namedDependency?: Array<string>,
    // This property is not used to compute the Plan hash
    startTime?: number,
    // From here on all properties are only present in finished Plans
    endTime?: number,
    child?: Array<ReferenceObj>,
    object?: Array<ObjectCreationResult>,
    blob?: Array<BlobCreationResult>,
    clob?: Array<ClobCreationResult>,
    errors?: Void<Array<Error>>,
    returns?: Array<SHA256Hash>
|};

/**
 * This is part of {@link PlanObj|Plan} objects. The objects are created individually and
 * only later added to a {@link PlanObj|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link PlanObj|Plan} type.
 * @private
 * @typedef {Object} ObjectCreationResult
 * @property {ReferenceObj} reference - Instead of the actual object as in
 * {@link VersionedObjectResult} here we have a versioned object reference with the hash
 * and the ID hash
 * @property {OneObjectTypeNames} type - Since we don't have the actual object as in
 * {@link VersionedObjectResult} where the type is available on the `type` property the ONE
 * object type name of the created object is stored in this property
 * @property {ObjectCreationStatus} status - The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed
 * @property {SHA256Hash} [idHash] - The ID hash if it is a versioned object
 * @property {number} [timestamp] - Timestamp of the version map entry, if this is data for a
 * versioned object
 */
export type ObjectCreationResult = {|
    reference: ReferenceObj,
    type: OneObjectTypeNames,
    status: ObjectCreationStatus,
    idHash?: Void<SHA256Hash>,
    timestamp?: Void<number>
|};

/**
 * This is part of {@link PlanObj|Plan} objects. The objects are created individually and
 * only later added to a {@link PlanObj|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link PlanObj|Plan} type.
 * @private
 * @typedef {Object} BlobCreationResult
 * @property {ReferenceToBlobObj} reference- Reference to the BLOB file
 * @property {ObjectCreationStatus} status - The file is new or it already existed
 */
export type BlobCreationResult = {|
    reference: ReferenceToBlobObj,
    status: ObjectCreationStatus
|};

/**
 * This is part of {@link PlanObj|Plan} objects. The objects are created individually and
 * only later added to a {@link PlanObj|Plan} object, which is why there is this separate
 * type instead of adding this object to the {@link PlanObj|Plan} type.
 * @private
 * @typedef {Object} ClobCreationResult
 * @property {ReferenceToClobObj} reference- Reference to the BLOB file
 * @property {ObjectCreationStatus} status - The file is new or it already existed
 */
export type ClobCreationResult = {|
    reference: ReferenceToClobObj,
    status: ObjectCreationStatus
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
 *             itemprop: property1-name
 *             isId: true
 *             valueType: 'number'
 *         },
 *         {
 *             itemprop: property2-name,
 *             regexp: /^[\w]*+$/
 *         },
 *         {
 *             itemprop: property3-name
 *             valueType: 'Map'
 *         },
 *         {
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
 * <span itemscope itemtype="http://refin.io/Recipe">
 *   <span itemprop="name">${ONE-object-type-name}</span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property1-name}</span>
 *     <span itemprop="isId">true</span>
 *     <span itemprop="valueType">number</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property2-name}</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property3-name}</span>
 *     <span itemprop="valueType">Map</span>
 *   </span>
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${property4-name}</span>
 *     <span itemprop="referenceTo">['*']</span>
 *   </span>
 * </span>
 * ```
 * @global
 * @typedef {Object} RecipeObj
 * @property {'Recipe'} type
 * @property {string} name The type-string constant identifying this ONE object type
 * @property {Array<RecipeRule>} rule Array of rules
 */
export type RecipeObj = {|
    type: 'Recipe',
    name: string,
    rule: Array<RecipeRule>
|};

/**
 * The ID object for the {@link RecipeObj|Recipe object} with only the ID properties
 * @private
 * @typedef {Object} RecipeIdObj
 * @property {'Recipe'} type Fixed string 'Recipe'
 * @property {string} name The type-name of the recipe
 */
export type RecipeIdObj = {|
    type: 'Recipe',
    name: string
|};

/**
 * This object is part of {@link Recipe} but has an extra type because the rule objects  appear
 * on their own in parts of the code, where those rules are given to functions to process parts
 * of ONE objects.
 *
 * NOTE: If this type is updated don't forget to also update function `ensureRecipeRule()` in
 * <PROJECT_HOME>/src/type-checks.js
 * @global
 * @typedef {Object} RecipeRule
 * @property {string} itemprop - Create a microdata span tag with attribute "itemprop". Equivalent
 * to the "key" in a Javascript object literal. The equivalent of the "value" is, again similar
 * to a JS object, either another object (recursion: see "referenceTo" below) or an actual
 * value (string).
 * @property {boolean} [makeHref] - If this is true, which it should be only for Reference links,
 * the microdata will show this property as HTML A link tag instead of as a span, pointing to
 * the value.
 * @property {Set<OneObjectTypeNames>} [referenceTo] - Include another recipe as a sub-item. Create
 * microdata span tag for complex data with attributes itemscope and
 * itemtype="http://refin.io/{THIS TYPE}". The actual values are placed in inner span tags with
 * an itemprop attribute. This is a list of acceptable types to include. The "itemprop" either
 * is a "Reference" object, or in imploded microdata those objects themselves are included. If
 * the list includes the type string '*' the meaning is "any type".
 * @property {Set<OneVersionedObjectTypeNames>} [idReferenceTo] - Same as `referenceTo` but the
 * reference points to an ID hash.
 * @property {boolean} [clobReference] - Same as `referenceTo` but the reference points to a
 * CLOB (UTF-8) hash. It also is just a boolean value.
 * @property {boolean} [blobReference] - Same as `referenceTo` but the reference points to a
 * BLOB hash. It also is just a boolean value.
 * @property {boolean} [isId=false] - Whether this is an ID field for this type. If not present
 * "false" is assumed.
 * @property {('orderedByONE'|'orderedByApp')} [list] - If missing the rule describes a single
 * value. If set the rule describes a list of items represented by an Array object in Javascript.
 * See {@link module:object-recipes.LIST_OPTIONS|LIST_OPTIONS} for details.
 * **NOTE:** Use the exported `LIST_OPTIONS` object from the `object-recipes` module and not
 * static strings, because the actual values could change!
 * @property {boolean} [hashLink] - If true the value or values are SHA-256 hashes pointing to
 * a concrete ONE object in storage. **Only the built-in "Reference[...]" object types are
 * allowed to have such a property.**
 * @property {boolean} [idLink] - If true the value or values are SHA-256 ID(!) hashes pointing to
 * all versions of a versioned One object. **Only the built-in "Reference" object type is allowed
 * to have such a property.**
 * @property {boolean} [blobLink] - If true this property is a hash that points to a BLOB file
 * @property {boolean} [clobLink] - If true this property is a hash that points to a UTF-8 CLOB file
 * @property {ValueTypeStrings} [valueType] - The Javascript type of this property: After
 * reading microdata everything is a "string". Setting this to "boolean", "number", "object"
 * (for JSON), "Map" or "Set" lets the Microdata => (JS) Object converter know that it has to
 * convert the strings to these types. The default is "string", because everything already is a
 * string anyway when stored as HTML microdata.
 * @property {RegExp} [regexp] - When the property type is `string` (default), this optional
 * parameter allows to specify a regular expression to check the string against. The check will
 * be performed when storing a ONE object in Javascript object format, specifically, when the
 * object is converted to microdata. This includes objects transferred via Chum exchanges with
 * other ONE instances, where each received object is converted and checked against its recipe.
 * @property {boolean} [optional] - If undefined `false` is assumed, if set to `true` the property
 * may be left out.
 * @property {Array<RecipeRule>} [rule] - An array of {@link RecipeRule} rules for a nested data
 * property. It works just like including a full ONE object on a `referenceTo` enabled property
 * but without using an actual ONE object, only the data.
 * @property {string} [name] Optional name for this rule. This can be used for recursion, by
 * linking to a named rule. This can be done by linking to a named parent rule from within a
 * nested object array of rules.
 * @property {string} [inheritFromNamedRule] - Optional link to a named rule. The current rule
 * *inherits* all properties of the linked rule and can override them or add to them with its
 * own properties.
 * **Note: It is only possible to link to rules in the same recipe.** Forward-links to rules at
 * higher positions in the rules array are allowed. Linked rules can be used to define recursive
 * nested structures. **Note:** We only support single inheritance (one level). It is not
 * possible to have both "`name`" and "`inheritFromNamedRule`" in the same rule because a rule
 * that inherits may not be inherited from by another rule.
 *
 * ### Example
 *
 * Javascript representation:
 *
 * ```javascript
 * const obj = {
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
 * // Part of a "Recipe" object: Array of RecipeRule in property "rule"
 * ...
 *   <span itemprop="rule">
 *     <span itemprop="itemprop">${propertyValue}</span>
 *     <span itemprop="isId">true</span>
 *     <span itemprop="list">orderedByONE</span>
 *     <span itemprop="valueType">number</span>
 *   </span>
 * ...
 * ```
 */
export type RecipeRule = {|
    itemprop: string,
    makeHref?: boolean,
    referenceTo?: Set<OneObjectTypeNames | '*'>,  // Reference or included ("imploded") objects
    idReferenceTo?: Set<OneVersionedObjectTypeNames | '*'>,  // Reference to (virtual) ID objects
    clobReference?: boolean,  // Reference to CLOB file
    blobReference?: boolean,  // Reference to BLOB file
    isId?: boolean,
    list?: 'orderedByONE' | 'orderedByApp',
    // The next four are used inside the four Reference types
    hashLink?: boolean,  // ONE object link (plain hash - reserved for Reference objects)
    idLink?: boolean,    // ID object link (plain hash - reserved for Reference objects)
    blobLink?: boolean,  // BLOB file link (plain hash)
    clobLink?: boolean,  // CLOB file link (plain hash)
    valueType?: ValueTypeStrings,
    regexp?: RegExp,
    optional?: boolean,
    // Nested objects
    rule?: Array<RecipeRule>,
    // Named rules (also) allow recursion (and reuse).
    name?: string,
    inheritFromNamedRule?: string
|};

/**
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the  Flow
 * types all representing this object for the different kinds of links).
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
 * Reference to an unversioned or a concrete version of a versioned object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://refin.io/Reference">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 * </span>
 * ```
 * @global
 * @typedef {Object} ReferenceObj
 * @property {'Reference'} type
 * @property {SHA256Hash} hash The hash of the unversioned object being referenced
 */
export type ReferenceObj = {|
    type: 'Reference',
    hash: SHA256Hash
|};

/**
 * This is one of three Flow types for the same ONE object of type "Reference".
 *
 * An ID reference is a ONE Reference object that only has an "idHash" property pointing to the
 * version map (and thereby to all versions) of a versioned ONE object.
 *
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the  Flow
 * types all representing this object for the different kinds of links).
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
 *     idHash: idHash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to an ID object:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToId">
 *   <a itemprop="idHash" href="${idHash}">${idHash}</span>
 * </span>
 * ```
 * @global
 * @typedef {Object} ReferenceToIdObj
 * @property {'ReferenceToId'} type
 * @property {SHA256Hash} idHash The ID hash representing all versions of the referenced object. The
 * {@link VersionMap} is stored under this hash and {@link ReverseMap}s for all versions of this
 * object are stored under a hash dependent on the ID hash.
 */
export type ReferenceToIdObj = {|
    type: 'ReferenceToId',
    idHash: SHA256Hash
|};

/**
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the  Flow
 * types all representing this object for the different kinds of links).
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
 *     type: 'ReferenceToBlob',
 *     hash: hash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to a binary BLOB file:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToBlob">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 * </span>
 * ```
 * @global
 * @typedef {Object} ReferenceToBlobObj
 * @property {'ReferenceToBlob'} type
 * @property {SHA256Hash} hash The hash of the BLOB file being referenced
 */
export type ReferenceToBlobObj = {|
    type: 'ReferenceToBlob',
    hash: SHA256Hash
|};

/**
 * **Note:**
 *
 * Links to objects **must** be done using the "Reference" object type (and one of the  Flow
 * types all representing this object for the different kinds of links).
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
 *     type: 'ReferenceToClob',
 *     hash: hash
 * };
 * ```
 *
 * HTML microdata representation:
 *
 * Reference to a UTF-8 encoded CLOB file:
 * ```html
 * <span itemprop="..." itemscope itemtype="http://refin.io/ReferenceToClob">
 *   <a itemprop="hash" href="${hash}">${hash}</a>
 * </span>
 * ```
 * @global
 * @typedef {Object} ReferenceToClobObj
 * @property {'ReferenceToClob'} type
 * @property {SHA256Hash} hash The hash of the UTF-8 CLOB file being referenced
 */
export type ReferenceToClobObj = {|
    type: 'ReferenceToClob',
    hash: SHA256Hash
|};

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
};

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
 * @static
 * @type {Array<RecipeObj>}
 */
export const CORE_RECIPES: Array<RecipeObj> = [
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

    // The .map() saves us from having to create the array of [string,recipe] needed to
    // initialize the Map - and we really want a Map not an array to make lookups just a tiny
    // bit easier than a full array search.
];

// Indirect export instead of assigning to the export right away so that a Flow type can be set
// on RECIPES, which is not possible when assigning to a property on "exports".
