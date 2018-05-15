// @flow
'use strict';

/**
 * These are the methods we expose to ONE object creating modules. The creation of objects is
 * only possible through a Plan, which will provide a local (per Plan) version of the storage
 * API object with the storage functions filled in. The Plan creation function is going to
 * observe what objects (including CLOBs/BLOBs and non-versioned objects, i.e. Map objects as
 * the only non-versioned type allowed to be created by apps) are created and include their
 * hashes in the PlanEnd object written at the end of a Plan. Apps or modules can use this API
 * to a) load objects, CLOBs and BLOBs, b) create Plans.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    IdReferenceObj,
    OneObjectTypeNames,
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    ReferenceObjUnion,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {SimpleWriteStream} from './storage-base-common';
import type {Void} from './type-checks';

// ===========================================================================================
// Files (UTF-8 text files in general, CLOBs, BLOBs)
// ===========================================================================================

/**
 * This defines the creation status string constants for files (CLOBs and BLOBs). This overlaps
 * with the status for unversioned ONE objects because those are simple text files for the
 * low-level storage API that does not deal with ONE objects but simple with "files" in the most
 * general sense.
 *
 * To check a status don't use the string constants directly (they could be changed!). Use
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW and
 * EXISTS.
 *
 * ## Usage
 *
 * Instead of using these strings directly please use the
 * {@link module:storage-base-common.CREATION_STATUS|StorageBaseCommon.CREATION_STATUS}
 * export of
 *
 * ```javascript
 * const StorageBaseCommon = require('storage-base-common.js');
 *
 * // StorageBaseCommon.CREATION_STATUS.NEW
 * // StorageBaseCommon.CREATION_STATUS.EXISTS
 * ```
 * @global
 * @typedef {("new"|"exists")} FileCreationStatus
 */
export type FileCreationStatus = 'new' | 'exists';

/**
 * @global
 * @typedef {Object} FileCreation
 * @property {SHA256Hash} objHash The SHA-256 hash of the contents of a versioned ONE object
 * @property {FileCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created.
 */
export type FileCreation = {|
    objHash: SHA256Hash,
    status: FileCreationStatus
|};

/**
 * This defines the creation status string constants for objects.
 *
 * THIS IS THE SAME AS {@link `FileCreationStatus`} because all ONE objects are files to the
 * low-level storage API. We introduce two types for programmers: Use
 * {@link `FileCreationStatus`} when you care about "files" and not what they contain (is it a
 * random text file, a binary file, or is it ONE object microdata?), and use `ObjectCreationStatus`
 * when the context is a ONE object.
 *
 * To check a status don't use the string constants directly (they could be changed). Use
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW and
 * EXISTS.
 *
 * ### Usage
 *
 * Instead of using these strings directly please use the
 * {@link module:storage-base-common.CREATION_STATUS|StorageBaseCommon.CREATION_STATUS}
 * export of
 *
 * ```javascript
 * const StorageBaseCommon = require('storage-base-common.js');
 *
 * // StorageBaseCommon.CREATION_STATUS.NEW
 * // StorageBaseCommon.CREATION_STATUS.EXISTS
 * ```
 * @global
 * @typedef {FileCreationStatus} ObjectCreationStatus
 */
export type ObjectCreationStatus = FileCreationStatus;


// ===========================================================================================
// Unversioned objects
// ===========================================================================================

/**
 * The type returned by SET operation(s) for ONE objects written without version history
 * mechanism. Exactly one file is created. This type is only used for write operations because
 * read operations of objects directly return the object.
 * @global
 * @typedef {Object} UnversionedObjectCreation
 * @property {OneObjectTypes} [obj] The ONE object that was stored. This is only set for ONE
 * objects representable as Javascript objects. It is undefined for CLOBs and BLOBs. This link
 * to the original object is included for easier chaining of promises when the next one in the
 * chain also needs access to the object and not just the result of storing it.
 * @property {SHA256Hash} objHash The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {ObjectCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created.
 */
export type UnversionedObjectCreation<+T: OneUnversionedObjectTypes> = {|
    +obj: T,
    objHash: SHA256Hash,
    status: ObjectCreationStatus
|};

/*
 * @typedef {Object} UnversionedCreationResult
 * @property {'UnversionedCreationResult'} type
 * @property {UnversionedReferenceObj} object Instead of the actual object as in
 * {@link VersionedObjectCreation} here we have a versioned object reference with the hash
 * @property {OneObjectTypeNames} objType The ONE type name of the created object
 * @property {ObjectCreationStatus} status The object is new or it already existed
 */
export type UnversionedCreationResult = {|
    object: UnversionedReferenceObj,
    objType: OneObjectTypeNames,
    status: ObjectCreationStatus
|};


// ===========================================================================================
// Versioned objects
// ===========================================================================================

/**
 * The type returned by <i>write</i> operation(s) for <i>versioned</i> ONE objects. This is
 * similar to {@link UnversionedObjectCreation} - except that
 *
 * - There is an additional `idHash` property which identifies all versions of a versioned
 *   object.
 * - There are additional properties to return the results of <i>all</i> write operations
 *   performed when creating the versioned object, specifically version and reverse maps. These
 *   are then included in the PlanEnd object describing the object creation together with the
 *   Plan object. This way all write operations including the ones on the internal helper files
 *   are reproducible - and a Plan (for example one that throws an error and cannot be finished)
 *   can be rolled back.
 *
 * @global
 * @typedef {Object} VersionedObjectCreation
 * @property {OneVersionedObjectTypes} obj The versioned ONE object that was stored. This is only
 * set for ONE objects representable as Javascript objects.
 * @property {SHA256Hash} objHash The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {SHA256Hash} idHash The crypto hash of the ID-object of the ONE object.
 * @property {number=} timestamp Creation date-time of the version-map entry for the object.
 * This is not the creation date-time of the object! The timestamp is only provided if a version
 * map entry was made. Version map entries can be made repeatedly for already existing objects
 * to make an already existing object the most current version without creating it (since it
 * already exists...)
 * @property {ObjectCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created or if a new version was added.
 */
export type VersionedObjectCreation<+T: OneVersionedObjectTypes> = {|
    +obj: T,
    objHash: SHA256Hash,
    idHash: SHA256Hash,
    status: ObjectCreationStatus,
    timestamp: Void<number>
|};

/*
 * @typedef {Object} VersionedCreationResult
 * @property {'VersionedCreationResult'} type
 * @property {VersionedReferenceObj} object Instead of the actual object as in
 * {@link VersionedObjectCreation} here we have a versioned object reference with the hash
 * and the ID hash
 * @property {OneVersionedObjectTypeNames} objType Since we don't have the actual object as in
 * {@link VersionedObjectCreation} where the type is available on the `type` property the ONE
 * object type name of the created object is stored in this property
 * @property {ObjectCreationStatus} status The object is completely new (no previous
 * version either), a new version was created, or the exact same version already existed
 * @property {number} timestamp Timestamp of the version map entry
 */
export type VersionedCreationResult = {|
    object: VersionedReferenceObj,
    objType: OneVersionedObjectTypeNames,
    status: ObjectCreationStatus,
    timestamp: Void<number>
|};

/**
 * An object with a hash and an ID hash pointing to a versioned object.
 * @global
 * @typedef {Object} HashAndIdHash
 * @property {SHA256Hash} hash
 * @property {SHA256Hash} idHash
 */
export type HashAndIdHash = {|
    hash: SHA256Hash,
    idHash: SHA256Hash
|};

/**
 * Result of listing all versions of a versioned ONE object. The version map that describes all
 * versions of a ONE object contains the millisecond timestamp of when the version map was
 * updated, the hash of the Plan that created it and the hash of the actual object. Using the
 * position index you can then ask for a particular version of the versioned ONE object.
 *
 * <b>Note:</b> Plan hashes are not unique. Even complete pairs can be duplicated if the same
 * Plan creates the same object repeatedly and the version map update policy is to record all
 * those object creations even if the object already exists. Therefore, to select a version
 * either use the object hash itself or (for example with `getObjectByIdObj`) use the index
 * position in the version map with 0 denoting the very first object version.
 * @global
 * @typedef {Object} VersionMapEntry
 * @property {number} timestamp
 * @property {SHA256Hash} planHash
 * @property {SHA256Hash} objHash
 */
export type VersionMapEntry = {|
    timestamp: number,
    planHash: SHA256Hash,
    objHash: SHA256Hash
|};

/**
 * The union of versioned and unversioned creation result objects
 * @global
 * @typedef {(UnversionedObjectCreation|VersionedObjectCreation)} ObjectCreation
 */
export type ObjectCreation<+U: OneUnversionedObjectTypes, +V: OneVersionedObjectTypes> =
    UnversionedObjectCreation<U> |
    VersionedObjectCreation<V>;

/**
 * SHORTCUT: When we want to allow any valid object creation Flow would have us type this whole
 * parent type plus the subtypes. This alias lets us save horizontal line width.
 * @global
 * @typedef {(UnversionedObjectCreation|VersionedObjectCreation)} AnyObjectCreation
 */
export type AnyObjectCreation = ObjectCreation<OneUnversionedObjectTypes, OneVersionedObjectTypes>;


// ===========================================================================================
// Plans
// ===========================================================================================

/**
 * These are the internal values for the enum `VERSION_UPDATES` defined in and exported by
 * storage-base-common.
 * @global
 * @typedef {(1|2|3|4|5)} VersionUpdatePolicyValues
 */
export type VersionUpdatePolicyValues = 1 | 2 | 3 | 4 | 5;

/**
 * ## What is a Version Map
 *
 * Version maps are used to make ONE objects that have properties marked with `isId: true` in
 * their recipe into versioned objects. They are stored under the ID hash of the object and contain
 * comma-separated key/value pairs with Plan hashes as keys and object hashes as values, showing
 * that the object was created by that Plan. The hash-pairs are separated by newline
 * characters. Here is an example with two versions (two key/value pairs each followed by a newline
 * character):
 *
 * ```
 * a148ced0074619317ef....4858ccc8643c8,f781146b1f71548b0....c14724ca726c53
 * 0bb8c123474cc9aaf7e1....123cfc086312,6e5b18cd65111db82...8654941a903a123
 * ```
 *
 * To find a particular version of an object one provides an ID object, from which an ID hash is
 * calculated which leads to the version map. The very last entry in the map is the most
 * recently created version of the object.
 *
 * ## Version Map Updates
 *
 * Version map updates are always performed if the object is new. There are two cases: 1) There
 * is no prior version of this object (create new version map), or 2) a prior version exists but
 * this version is new. In both cases version map update policy options are ignored. This means
 * that every version will have at least the version map entry for its original creation.
 *
 * There are three very different cases for which this option is used:
 *
 * 1. The same object is created independently by different Plans.
 * 2. The same Plan is called again.
 * 3. The same Plan creates the same object more than once.
 *
 * In all three cases the `versionMapPolicy` option setting is used to determine if an entry
 * should be appended to the version map or not. **The default setting is to always update the
 * version map.** This may lead to a large amount of unnecessary entries, which is why you may
 * want to restrict updates to when they are actually necessary. For example, if you were to
 * import emails from an IMAP server and create a Person object for each email address mentioned
 * in the email messages you may end up with thousands of entries for some often seen email
 * addresses that don't add any value at all.
 *
 * **Version map updates always consist of adding entries**, no previous entries are ever
 * changed, moved or even removed.
 *
 * ## Sub-Plans
 *
 * Plans started using the {@link WriteStorageApi} object's methods
 * `createSingleObjectThroughSubPlan` and `createManyObjectsThroughSubPlan` given to the
 * `createObjects` function of a module executed through a Plan are sub-Plans under the current
 * Plan and listed in the current Plan's {@link PlanEndObj|`PlanEnd`} object's `child` array
 * property. This option is not applied to sub-Plans executed within this Plan. They get their
 * options from their own Plan invocations.
 *
 * ## Versions in Time or in Space
 *
 * The version map in ONE can be interpreted by an application in either of two ways (but not
 * both simultaneously):
 *
 * - <b>Versions in time</b> means there is exactly one "current" version and all others are
 *   just "historic record".
 *
 * - <b>Versions in space</b> means that all versions are equally valid (and current).
 *
 * Applications have to decide which of those two meanings they want for any one versioned ONE
 * object. You cannot have an object with versions in both time and space unless the application
 * provides that interpretation itself using additional meta data (for example an additional
 * ONE object versioned (in time) with a list of versions (in space) that are considered
 * "current"). We cannot have a situation where the 4th and 6th version (by version map
 * position) are "current" and the other versions are "history".
 *
 * If the versions are in space the positions of the values inside the map don't matter, the set
 * of unique values (object hashes) are all equal even if the positions provide information about
 * the order in which the versions were created.
 *
 * If the versions are in time only the very last position describes the currently valid object,
 * all other positions describe previous versions that are no longer valid. In this case we
 * probably don't want the running of a Plan that would create an already existing object, but
 * one that is not "current", from skipping the version map update. We probably want that object
 * to become the current one. This means we have to append a new version map entry for the object,
 * but we can still skip it if the object already is the value in the last (current) position.
 *
 * ## Available options
 *
 * The implicit condition is that the object already exists or these options are not even
 * considered.
 *
 * The first option is the most simple one:
 *
 * 1. **Skip the version map update &mdash; no additional checks**
 *
 *    This option leads to only the very first creation of any object having an entry in the
 *    version map.
 *
 *    The object hash exists as a value in the version map regardless of position and key
 *    (Plan hash). We save an I/O operation because we do not even need to look at the
 *    version map because we know every object has at least its original creation entry.
 *
 *    This option may not be satisfactory for applications if the version map is used for versions
 *    in time and not versions in space because after creation of an object that can already be
 *    found on disk it is not made the "current" version unless its last version map entry (there
 *    is at least the one from when it was first created) already is at the very end of the version
 *    map file.
 *
 * The other options require that we read the existing version map and perform checks on it.
 * Both options are orthogonal, they serve completely different purposes, and you can use
 * each one alone or combine them.
 *
 * 2. **Skip version map update if the object already is the latest version**
 *
 *    This option is for versioned objects that are versions in time, where there is only one
 *    valid (current) version of the object, and its hash is always found at the very last
 *    position in the version map.
 *
 *    This option looks at the <i>value</i> in the key/value pair entry in the version map. It
 *    checks if the object hash exists as a value in the very last position in the version map,
 *    regardless of the key (Plan hash).
 *
 * 3. **Skip version map update if the object was created by this Plan**
 *
 *    This option is to ensure at least one record exists that this Plan created this object. We
 *    don't need to record if it happens again but we want at least one entry per Plan creating
 *    an object.
 *
 *    If we want every Plan object creation to be recorded we would not use any of these options
 *    (the default settings is that every single Plan execution leads to a new version map entry).
 *
 *    This option looks at the <i>key</i> in the key/value pair entry in the version map.
 *    It checks if there is at least one entry for the current Plan pointing to the object. If
 *    the current Plan is run for the first time this will not be the case, but another Plan may
 *    have created the same object at some point. There also is the possibility that a Plan may
 *    end up repeatedly creating the same object while it is running, or a Plan may be repeated,
 *    i.e. fulfilled from previous results, or it may actually be forced to execute its code again.
 *
 * 4. **Options (2) and (3) together**
 *
 *    This option ensures both that the very last entry in the map points to the object and that
 *    there is a key/value entry for the current Plan (key, hash) and object (value, hash) in
 *    the map. The latter can be any entry in the map, it is not necessary that the key of the
 *    last entry is the one for the current Plan.
 *
 * Since an object-creating module executed through a Plan can create any amount of ONE object
 * types the option is a Javascript object where the keys are ONE object type names or '*' for
 * "any ONE object type" and the value is a string describing the version map update policy
 * for the type. The '*' type is consulted last, i.e. if there is an entry for the concrete type
 * it is used and only if no entry for the type of an object can be found is the '*' entry used.
 *
 * ## Cost
 *
 * Version map updates without any options are performed by using an `append` operation on
 * systems where it is available (node.js and react-native), i.e. no reading of the version map
 * file is required for an unconditional update. If you add an option to skip the version map
 * update except for the most basic one <i>the costs in terms of I/O (and also CPU) will
 * increase</i> because we have to read the current version map and examine its contents.
 *
 * An even lower cost than an unconditional update is the first option though because we don't
 * need to look at the version map at all. We know if the object already exists after saving the
 * object (or trying to) and with the first option can stop right there. This will generate the
 * lowest cost in terms of CPU, I/O and also space because it requires the least processing,
 * file operations and also the least amount of space since it writes the least amount into
 * version map files.
 *
 * ## Syntax
 *
 * ```
 * const Storage = require('One/lib/storage.js');
 *
 * const myVersionPolicy = {
 *    // The policy is one of
 *    // Storage.VERSION_UPDATES.ALWAYS;
 *    // Storage.VERSION_UPDATES.NONE;
 *    // Storage.VERSION_UPDATES.NONE_IF_LATEST;
 *    // Storage.VERSION_UPDATES.NONE_IF_CREATED_BY_PLAN;
 *    // Storage.VERSION_UPDATES.NONE_IF_LATEST_AND_CREATED_BY_PLAN;
 *    "VersionedObjectTypeName": policy,
 *    "OtherVersionedObjectTypeName": other-policy,
 *    // fallback policy (if undefined "always update" will be assumed)
 *    "*": Storage.VERSION_UPDATES.NONE
 * };
 * ```
 *
 * ## Example
 *
 * ```javascript
 * const Storage = require('storage.js');
 *
 * ...
 *
 * // This Plan creates a variable number of "Mailbox", "Email" and "Person" objects (the latter
 * // for each email address in From/To/Cc headers of the emails)
 * const planResults = Storage.Plan.createManyObjects(
 *     {
 *         module: '@module/imap-mailbox-handler',
 *         versionMapPolicy: {
 *             Mailbox: Storage.VERSION_UPDATES.ALWAYS,
 *             Email: Storage.VERSION_UPDATES.NONE,
 *             Person: Storage.VERSION_UPDATES.NONE,
 *             '*': Storage.VERSION_UPDATES.NONE_IF_LATEST  // Fallback default
 *         }
 *     },
 *     {
 *         imapAccount,
 *         imapConfiguration,
 *         mailboxNames: boxNames,
 *         // DUMMY ARGUMENT: We don't know the state of the external mailbox. Since it depends
 *         // on time we can create an artificial time-dependence.
 *         timeDependencyParameter: Date.now()
 *     });
 * ```
 *
 * @global
 * @typedef {Object.<OneVersionedObjectTypeNames|'*',VersionUpdatePolicyValues>}
 *     VersionMapUpdatePolicy
 */
export type VersionMapUpdatePolicy = {
    [OneVersionedObjectTypeNames]: VersionUpdatePolicyValues,
    '*'?: VersionUpdatePolicyValues
};

/**
 * @global
 * @typedef {Object} PlanOptions
 * @property {string} module The module whose createObjects() function is to be called
 * @property {boolean} [force=false] If true the code for the Plan will be run even if a PlanEnd
 * object exists and a previous result is available. This option can be used if the Plan's code
 * as side-effects apart from creating ONE objects and you don't want the Plan to be fulfilled
 * using previous results. In this case the new results will be compared with the previous ones
 * and if there is a discrepancy an Error is thrown: If the objects the Plan creates are
 * different each time you should add a (dummy) parameter (such as a timestamp) so that a new
 * Plan is created each time instead of using `force=true`. ONE Plans should always create the
 * exact same objects if the parameters are the same.
 * @property {number} [timeout] If object creation takes longer than this many milliseconds the
 * promise is rejected with a timeout error. The function called to create the object cannot be
 * stopped by ONE though, the respective application has to implement that itself. That is not a
 * ONE issue, this is why cancelable promises were rejected for Javascript. Only the
 * application knows what kind of asynchronous operation it started and how to stop it - and
 * what to do when it has been canceled.
 * @property {VersionMapUpdatePolicy} [versionMapPolicy] These options can be used to influence
 * how or if the version map is updated <i>if the object already exists</i>. This option is
 * provided as a Javascript object where the keys are ONE object type names or '*' for "any ONE
 * object type" and the value is a string describing the version map update policy for the
 * type. Make sure you read and understand {@link VersionMapUpdatePolicy|the detailed
 * description and example}.
 */
export type PlanOptions = {|
    module: string,
    force?: boolean,
    timeout?: number,
    versionMapPolicy?: VersionMapUpdatePolicy
|};

/**
 * @global
 * @typedef {('replace'|'add')} SetAccessMode
 */
export type SetAccessMode = 'replace' | 'add';

/**
 * An array of `SetAccessParam` objects is expected by the {@link module:access|"Lib/access"} Plan
 * module. For an example see {@link module:access.createObjects|"Lib/access"}
 * @global
 * @typedef {Object} SetAccessParam
 * @property {ReferenceObjUnion} object A reference (unversioned, versioned or ID) to the object
 * for which access rights are set
 * @property {('replace'|'add')} mode If there already is an Access object, add to its list of
 * grant hashes or ignore its contents and let the new Access object exclusively use the data
 * from this new set-access request? The parameter is *mandatory* to force developers to add
 * this piece of information each time access is set. This is to prevent errors when the code
 * makes an assumption but during runtime the actual behavior depends on if there is a previous
 * Access object or not.
 * @property {Array.<IdReferenceObj>} person An array of references to Person ID objects to whom
 * access is granted. All versions of A reference Person ID object are granted access - versions
 * in space (Person) vs. versions in time (Group) access.
 * @property {Array.<IdReferenceObj>} group An array of references to  Group ID objects to whom
 * access is granted. Only the latest version (at the time of actual access attempt) is granted
 * access - versions in space (Person) vs. versions in time (Group) access.
 *
 * <b>Note</b> that an empty array is allowed! This creates an Access objects without any grants,
 * which revokes any grants set in the previous version of the Access object. While this
 * only seems to make sense when `mode` is "replace" there is no restriction on the `mode`
 * parameter in this case, maybe an application deliberately wants to create a new Access object
 * even when there is no change (`mode` is "add" and the `personOrGroup` array is empty).
 * Whether this writes anything to storage - it would only affect the version map - depends on
 * the {@link VersionMapUpdatePolicy} of the Plan through which the Access object is created (in
 * the Plan's options).
 */
export type SetAccessParam = {|
    object: ReferenceObjUnion,
    person: Array<IdReferenceObj>,
    group: Array<IdReferenceObj>,
    mode: SetAccessMode
|};

/**
 * This API object is given to createObjects() functions of modules called through Plans to get
 * write access through the Plan. The regular storage API only has read functions, and two
 * versions of the Plan creation function. Those functions are used to call modules that create
 * and store ONE objects, the actual storage functions are then available inside those modules only.
 * @global
 * @typedef {Object} WriteStorageApi
 * @property {Function} storeUTF8Clob `(str:string) => Promise<FileCreation>`
 * @property {Function} createFileWriteStream `(encoding?:'base64'|'utf8') => SimpleWriteStream`
 * @property {Function} storeNodeJSReadStream `(NodeJsReadStream) => Promise<FileCreation>`
 *   **AVAILABLE ONLY ON NODE.JS**
 * @property {Function} storeUnversionedObject
 *   `(obj:OneObjectTypes) => Promise<UnversionedObjectCreation>`
 * @property {Function} storeVersionedObject
 *   `(obj:OneVersionedObjectTypes) => Promise<VersionedObjectCreation>`
 * @property {Function} storeObject `(obj:OneObjectTypes) => Promise<ObjectCreation>` This
 * function automatically detects whether the object is versioned or unversioned and selects
 * either `storeUnversionedObject` or `storeVersionedObject`
 * @property {Function} createSingleObjectThroughSubPlan
 * `(planOptions:PlanOptions, ...args:Array) => Promise<VersionedObjectCreation>`
 * @property {Function} createManyObjectsThroughSubPlan
 * `(planOptions:PlanOptions, ...args:Array<*>) => Promise<Array<VersionedObjectCreation>>`
 */
export type WriteStorageApi = {
    storeUTF8Clob: (str: string) => Promise<FileCreation>,
    createFileWriteStream: (encoding?: 'base64' | 'utf8') => SimpleWriteStream,
    storeNodeJSReadStream?: (readStream: Object) => Promise<FileCreation>,
    storeUnversionedObject: <T: OneUnversionedObjectTypes> (obj: T) => Promise<UnversionedObjectCreation<T>>,
    storeVersionedObject: <T: OneVersionedObjectTypes> (obj: T) => Promise<VersionedObjectCreation<T>>,
    storeObject: <T: OneObjectTypes> (obj: T) => Promise<AnyObjectCreation>,
    createSingleObjectThroughSubPlan: (
        planOptions: PlanOptions,
        ...args: Array<any>
    ) => Promise<VersionedObjectCreation<any>>,
    createManyObjectsThroughSubPlan: (
        planOptions: PlanOptions,
        ...args: Array<any>
    ) => Promise<Array<VersionedObjectCreation<any>>>,
};

const ObjectHelpers = require('./object-helpers.js');

// Those two belong together, the platform-independent code was put into a separate file to
// avoid duplication. They import one another (circular dependency) which has no impact here.
const StorageBaseCommon = require('./storage-base-common.js');
const StorageBase = require('./system/storage-base.js');

// Stream and binary file methods
const StorageStreams = require('./system/storage-streams.js');

// Accessing individual ONE object files
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');

// Accessing versioned ONE object files which consist of a) multiple versions and b) internal
// helper files. The object-creating function in this module must not be used directly, only
// through the Plan module!
const StorageVersionedObjects = require('./storage-versioned-objects.js');

// This provides access to the version map of versioned objects
const VersionMapQuery = require('./version-map-query.js');

// Object creation is only allowed through Plans
const StoragePlan = require('./storage-plan.js');


// ===========================================================================================
// (Recommended) PUBLIC STORAGE API
// ===========================================================================================

/**
 * A regular expression that can be used to verify that a given string looks like a cryptographic
 * hash string used to represent ONE objects. For SHA-256 it tests if there are 64 characters
 * and that each one of them is between 0-9 or a-f.
 *
 * The RegExp definition is <code>^[0-9a-f]{64}$</code>
 *
 * @see {@link module:storage-base-common.CRYPTO_HASH_RE|storage-base-common.CRYPTO_HASH_RE}
 * @type {RegExp}
 */
module.exports.CRYPTO_HASH_RE = StorageBaseCommon.CRYPTO_HASH_RE;

/**
 * This structure provides meaningful names for a set of internal constants used to determine
 * the version map update policy when executing a Plan and creating versioned objects.
 * The meaning of these values {@link VersionMapUpdatePolicy|is explained under
 * `VersionMapUpdatePolicy`}. <b>Always use the names (keys) on this structure, never use the
 * values themselves!</b>
 * @global
 * @typedef {Object} VersionUpdatesEnum
 * @property {1} ALWAYS
 * @property {2} NONE
 * @property {3} NONE_IF_LATEST
 * @property {4} NONE_IF_CREATED_BY_PLAN
 * @property {5} NONE_IF_LATEST_AND_CREATED_BY_PLAN
 * @type {VersionUpdatesEnum}
 */
module.exports.VERSION_UPDATES = StorageBaseCommon.VERSION_UPDATES;

/**
 * These static strings describe object creation. If an object did not exist yet - for versioned
 * objects that includes any previous versions based on the ID-object - the status is "new". If
 * an object that is to be created already exists (which is recognized because the names of all
 * files are based on the SHA256 crypto hash of its contents) the status is "exists". For
 * versioned objects this means the exact object already exists, not just a previous version
 * (base don ID-object). The last state is used for versioned objects only. When a previous
 * version of the object exists, based on the ID-object, but the exact version of the object
 * does not, the object is created and added as a new version of the existing ID-object.
 * <i>Note:</i> This is defined here and not in storage-unversioned-objects.js because then we
 * would have to import that file here, but since we already do it the other way around it's
 * easier to avoid a cyclic reference for such a minor thing, even though it works. <b>Always
 * use the names (keys) on this structure, never use the values themselves!</b>
 * @global
 * @typedef {Object} ObjectCreationStatusEnum
 * @property {"new"} NEW There was not even a previous version of this object
 * @property {"exists"} EXISTS This exact object (identified by SHA-256) already exists
 */
module.exports.CREATION_STATUS = StorageBaseCommon.CREATION_STATUS;

// Custom storage Error classes

/**
 * This error extends `Error` and has a property `filename` with the name of the file that
 * caused the error.
 * @see {@link module:storage-base-common~FileNotFoundError|storage-base-common~FileNotFoundError}
 */
module.exports.FileNotFoundError = StorageBaseCommon.FileNotFoundError;

// Get an unversioned object

/**
 * Given a hash returns the text content of a file. If the hash points to a file that appears to
 * be ONE object microdata the function fails. Note that this is not a security feature - we
 * simply check if the file starts with `<span itemscope itemtype="http://gecko.io/` - but meant
 * with structuring code, to have a function that returns CLOBs specifically. This is the
 * opposite of function {@link module:storage.getObjectAsMicrodata|`getObjectAsMicrodata`} which
 * returns only ONE microdata but nothing else.
 * @param {SHA256Hash} hash Hash of a text file in storage
 * @returns {Promise.<string>} The content of the text file with the given hash
 */
module.exports.getTextFile = async function (hash: SHA256Hash): Promise<string> {
    let contents: string;

    try {
        contents = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (contents.startsWith('<span itemscope itemtype="http://gecko.io/')) {
        throw new TypeError(`File ${hash} seems to be ONE object microdata`);
    } else {
        return contents;
    }
};

/**
 * Given a hash returns the microdata representing a ONE object. If the hash points to a file
 * does not appear to be ONE object microdata the function fails. Note that this is not a
 * security feature - we simply check if the file starts with
 * `<span itemscope itemtype="http://gecko.io/` - but meant with structuring code, to have a
 * function that returns ONE object microdata specifically. This is the opposite of function
 * {@link module:storage.getCLOB|`getCLOB`} which returns all text files <i>but</i> ONE microdata.
 * @param {SHA256Hash} hash Hash of a ONE object in storage
 * @returns {Promise.<string>} The microdata of the ONE object with the given hash
 */
module.exports.getObjectAsMicrodata = async function (hash: SHA256Hash): Promise<string> {
    let contents: string;

    try {
        contents = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (contents.startsWith('<span itemscope itemtype="http://gecko.io/')) {
        return contents;
    } else {
        throw new TypeError(`File ${hash} is not ONE object microdata`);
    }
};

/**
 * @see {@link module:storage-unversioned-objects.getObject|storage-unversioned-objects.getObject}
 * @method
 */
module.exports.getObject = StorageUnversionedObjects.getObject;

/**
 * @see {@link module:storage-unversioned-objects.getObjectWithType|storage-unversioned-objects.getObjectWithType}
 * @method
 */
module.exports.getObjectWithType = StorageUnversionedObjects.getObjectWithType;

// Read a BLOB as stream

/**
 * @see {@link module:system/storage-raw-files.createFileReadStream|storage-raw-files.createFileReadStream}
 * @method
 */
module.exports.createFileReadStream = StorageStreams.createFileReadStream;

// Read versioned objects (storing only through a Plan!)

/**
 * @see {@link module:storage-versioned-objects.getObjectByIdHash|storage-versioned-objects.getObjectByIdHash}
 * @method
 */
module.exports.getObjectByIdHash = StorageVersionedObjects.getObjectByIdHash;

/**
 * @see {@link module:storage-versioned-objects.getObjectByIdObj|storage-versioned-objects.getObjectByIdObj}
 * @method
 */
module.exports.getObjectByIdObj = StorageVersionedObjects.getObjectByIdObj;

/**
 * @see {@link module:storage-versioned-objects.getHashAndIdHashByIdObj|storage-versioned-objects.getHashAndIdHashByIdObj}
 * @method
 */
module.exports.getHashAndIdHashByIdObj = StorageVersionedObjects.getHashAndIdHashByIdObj;

/**
 * @see {@link module:version-map-query.getNthObjHash|version-map-query.getNthObjHash}
 * @method
 */
module.exports.getHashByIdHash = VersionMapQuery.getNthHash;

/**
 * @see {@link module:storage-versioned-objects.getVersionedObjectByHash|storage-versioned-objects.getVersionedObjectByHash}
 * @method
 */
module.exports.getVersionedObjectByHash = StorageVersionedObjects.getVersionedObjectByHash;

// Versioned object list of versions

/**
 * @see {@link module:storage-versioned-objects.listVersionsByIdHash|storage-versioned-objects.listVersionsByIdHash}
 * @method
 */
module.exports.listVersionsByIdHash = VersionMapQuery.getAllEntries;

/**
 * Frontend for VersionMapQuery.allEntries() that accepts an ID object and calculates its crypto
 * hash before calling that function. This function allows to retrieve a list of available versions
 * for a given object ID. It returns an array of numbers (dates in milliseconds since 1/1/1970)
 * and object hashes which can then be used to retrieve a specific version.
 * @see {@link module:storage-versioned-objects~listVersionsByIdHash|listVersionsByIdHash}
 * @param {OneVersionedObjectTypes} obj A versioned ONE object which is used to create its ID
 * hash. Note that it does not have to be an ID object, i.e. it can have more properties than
 * just ID properties, they will be ignored.
 * @returns {Promise.<VersionMapEntry[]>} A list of objects with the hashes of the Plans that
 * created them and the hash of the specific version of the object represented by the ID hash.
 * The promise is rejected with StorageBaseCommon.FileNotFoundError if the object does not
 * exist.
 */
module.exports.listVersionsByIdObj = async function (
    obj: OneVersionedObjectTypes
): Promise<Array<VersionMapEntry>> {
    const idHash: SHA256Hash = await ObjectHelpers.calculateIdHashOfObj(obj);

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await VersionMapQuery.getAllEntries(idHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

// Create versioned objects with a Plan

/**
 * @see {@link module:storage-plan.createManyObjects|storage-plan.createManyObjects}
 * @method
 */
module.exports.createManyObjectsThroughPlan = StoragePlan.createManyObjects;

/**
 * @see {@link module:storage-plan.createSingleObject|storage-plan.createSingleObject}
 * @method
 */
module.exports.createSingleObjectThroughPlan = StoragePlan.createSingleObject;

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @type {{REPLACE: 'replace', ADD: 'add'}}
 */
module.exports.SET_ACCESS_MODE = StorageBaseCommon.SET_ACCESS_MODE;
