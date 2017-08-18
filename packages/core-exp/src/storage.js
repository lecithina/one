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
    OneObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    ReferenceObjUnion,
    SHA256Hash
} from './object-recipes';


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
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW,
 * EXISTS and APPENDED (the latter for versioned objects).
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
 * @typedef {("new"|"exists")} FileCreationStatus
 */
export type FileCreationStatus = 'new' | 'exists';

/**
 * @global
 * @typedef {Object} FileCreationResult
 * @property {SHA256Hash} objHash The SHA-256 hash of the contents of a versioned ONE object
 * @property {FileCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created.
 */
export type FileCreationResult = {|
    objHash: SHA256Hash,
    status: FileCreationStatus
|};


// ===========================================================================================
// Unversioned objects
// ===========================================================================================

/**
 * This defines the creation status string constants for unversioned ONE objects. Since they
 * are unversioned there is no status "appended".
 *
 * THIS IS THE SAME AS {@link `FileCreationStatus`} because all unversioned ONE objects are
 * files to the low-level storage API. We introduce two types for programmers: Use
 * {@link `FileCreationStatus`} when you care about "files" and not what they contain (is it a
 * random text file or is it ONE object microdata?), and use `UnversionedObjectCreationStatus`
 * when the context is an unversioned ONE object.
 *
 * To check a status don't use the string constants directly (they could be changed!). Use
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW,
 * EXISTS and APPENDED (the latter for versioned objects).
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
 * @typedef {("new"|"exists")} UnversionedObjectCreationStatus
 */
export type UnversionedObjectCreationStatus = FileCreationStatus;

/**
 * The type returned by SET operation(s) for ONE objects written without version history
 * mechanism. Exactly one file is created. This type is only used for write operations because
 * read operations of unversioned objects directly return the object, while read operations for
 * versioned objects return meta information too, see {@link VersionedObjectResult}.
 * @global
 * @typedef {Object} UnversionedObjectCreationResult
 * @property {OneObjectTypes} [obj] The ONE object that was stored. This is only set for ONE
 * objects representable as Javascript objects. It is undefined for CLOBs and BLOBs. This link
 * to the original object is included for easier chaining of promises when the next one in the
 * chain also needs access to the object and not just the result of storing it.
 * @property {SHA256Hash} objHash The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {UnversionedObjectCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created.
 * @property {Array.<ReverseMapUpdateResult>} reverseMapUpdates A list of ReverseMap write
 * operations performed as part of the creation of the versioned object
 */
export type UnversionedObjectCreationResult<T: OneObjectTypes> = {|
    obj: T,
    objHash: SHA256Hash,
    status: UnversionedObjectCreationStatus,
    reverseMapUpdates: Array<ReverseMapUpdateResult>
|};


// ===========================================================================================
// Versioned objects
// ===========================================================================================

/**
 * ONE objects are stored under the name of the crypto hash sum of their contents. Since it
 * rarely is an error condition when an object with the same hash already exists we return such
 * a status with the regular result and don't reject the promise (throw an error).
 * When the exact same object does not exist, but - based on the ID-object - another version of
 * the same object already exists, we add the new version and create a new entry in the object map.
 *
 * The status "appended" is for versioned object creation results only and is returned when a
 * new version is added to an already existing object (identified by its ID object hash).
 *
 * To check a status don't use the string constants directly (they could be changed!). Use
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW,
 * EXISTS and APPENDED.
 *
 * <b>Note:</b> The status 'appended' is also returned if the object itself already exists but
 * it was not the latest version. In this case while there was no new object created an entry in
 * the version map was made.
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
 * // StorageBaseCommon.CREATION_STATUS.APPENDED
 * ```
 * @global
 * @typedef {("new"|"exists"|"appended")} VersionedObjectCreationStatus
 */
export type VersionedObjectCreationStatus = UnversionedObjectCreationStatus | 'appended';

/**
 * A pair in the form of an array with two elements:
 * <code>[{@link SHA256Hash}, {@link VersionedObjectCreationStatus}]</code>
 *
 * When a object is created several system maps are created and/or updated too. First of all
 * there is the version map with key/value pairs consisting of Plan hash and object hash (the
 * just created object and the Plan responsible for it). This map belongs to the new object.
 *
 * The other maps that are created or updated are the <b>reverse maps</b>, and they do not belong
 * to the object. Instead, they belong to (other) objects that the current object points to
 * through {@link `VersionedReferenceObj`|Reference objects}.
 *
 * Given a ONE object the reverse maps that exist for it allow you to find objects referencing
 * it (with a "Reference" object), provided you know the type of referencing objects.
 *
 * Each object creation returns a record of all reverse maps that were created or updated by the
 * object creation, and those records are described by this type. They are saved in the
 * "returns" property of {@link PlanEndObj|PlanEnd} objects written at the end of a Plan (and
 * belonging to that Plan).
 *
 * Not all map updates result in an actual update of the map. Reverse map entries are unnecessary
 * if there already is an entry for the same key and value.
 *
 * In order to not waste space unnecessarily we only save two pieces of information through which
 * all others can be easily obtained: The hash of the referenced object and the status (NEW,
 * EXISTS, APPENDED). To find the hash of the {@link ReverseMap} file we need the ID hash of the
 * object the map belongs to if it is a reference to a versioned object, and just the hash
 * (which we already have) for references to unversioned objects, and the ID hash for references
 * to ID objects (which in that case also already have because the reference is an ID hash). We also
 * need the ONE object type name of the kinds of objects the map is for (there is a different
 * reverse map for each ONE object type that references the object).
 *
 * To find the exact entry that was added we need the hash of the object which has the reference in
 * addition to the hash of the referenced object.The ID hash can, if needed, be obtained by
 * loading the object and calculating the ID hash. The type of the object that has the reference
 * is part of the respective ...CreationResult structure in the PlanEnd object.
 *
 * @global
 * @typedef {Array.<string>} ReverseMapUpdateResult
 */
export type ReverseMapUpdateResult = [SHA256Hash, VersionedObjectCreationStatus];

/**
 * The type returned by <i>read</i> operation(s) for <i>versioned</i> ONE objects.
 *
 * In addition to returning the requested object read operations for versioned objects also
 * return the ID hash and the hash of the object. Depending on how the object was requested
 * neither may be known to the application, for example if
 * {@link module:storage-versioned-objects.getObjectByIdObj|Storage.getObjectByIdObj} was used.
 *
 * @global
 * @typedef {Object} VersionedObjectResult
 * @property {OneVersionedObjectTypes} obj The versioned ONE object that was stored. This is only
 * set for ONE objects representable as Javascript objects.
 * @property {SHA256Hash} objHash The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {SHA256Hash} idHash The crypto hash of the ID-object of the ONE object.
 */
export type VersionedObjectResult<T: OneVersionedObjectTypes> = {|
    obj: T,
    objHash: SHA256Hash,
    idHash: SHA256Hash
|};

/**
 * The type returned by <i>write</i> operation(s) for <i>versioned</i> ONE objects. This is
 * similar to {@link UnversionedObjectCreationResult} - except that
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
 * @typedef {Object} VersionedObjectCreationResult
 * @property {OneVersionedObjectTypes} obj The versioned ONE object that was stored. This is only
 * set for ONE objects representable as Javascript objects.
 * @property {SHA256Hash} objHash The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {SHA256Hash} idHash The crypto hash of the ID-object of the ONE object.
 * @property {VersionedObjectCreationStatus} status A string constant showing whether the file
 * already existed or if it had to be created or if a new version was added.
 * @property {Array.<ReverseMapUpdateResult>} reverseMapUpdates A list of ReverseMap write
 * operations performed as part of the creation of the versioned object
 * @property {VersionedObjectCreationStatus} versionMapUpdate If the version map for the
 * ID-object of this object was created from scratch (NEW), updated (APPENDED) or if the
 * existing version map was left as it is (EXISTS)
 */
export type VersionedObjectCreationResult<T: OneVersionedObjectTypes> = {|
    obj: T,
    objHash: SHA256Hash,
    idHash: SHA256Hash,
    status: VersionedObjectCreationStatus,
    reverseMapUpdates: Array<ReverseMapUpdateResult>,
    versionMapUpdate: VersionedObjectCreationStatus
|};

/**
 * Result of listing all versions of a versioned ONE object. The version map that describes all
 * versions of a ONE object contains the hash of the Plan that created it and the hash of the
 * actual object. Using the position index you can then ask for a particular version of the
 * versioned ONE object. This type is an array of [SHA256Hash, SHA256Hash] pairs where the first
 * hash is the Plan hash and the second hash is the corresponding object hash.
 *
 * <b>Note:</b> Plan hashes are not unique. Even complete pairs can be duplicated if the same
 * Plan creates the same object repeatedly and the version map update policy is to record all
 * those object creations even if the object already exists. Therefore, to select a version
 * either use the object hash itself or (for example with `getObjectByIdObj`) use the index
 * position in the version map with 0 denoting the very first object version.
 * @global
 * @typedef {Array.<Array<SHA256Hash>>} ListVersionsResult
 */
export type ListVersionsResult = [SHA256Hash, SHA256Hash];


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
 * ### What is a Version Map
 *
 * Version maps are used to make ONE objects that have properties marked with `isId: true` in
 * their recipe into versioned objects. They are stored under the ID hash of the object and contain
 * comma-separated key/value pairs with Plan hashes as keys and object hashes as values, showing
 * that the object was created by that Plan. The file has the usual opening span tag preamble for
 * ONE objects but it has no data span tags and no closing `</span>` tag either. The missing
 * closing span tag lets us append to the file much more easily. The hash-pairs are separated by
 * semicolons, which are only inserted in front of new entries so that the very last character
 * in the file is not a semicolon but the last character of the last object hash. Here an
 * example with two versions (two key/value pairs; the actual file will have no line breaks):
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/VersionMap">
 * a148ced0074619317ef....4858ccc8643c8,f781146b1f71548b0....c14724ca726c53;
 * 0bb8c123474cc9aaf7e1....123cfc086312,6e5b18cd65111db82...8654941a903a123
 * ```
 *
 * To find a particular version of an object one provides an ID object, from which an ID hash is
 * calculated which leads to the version map. The very last entry in the map is the most
 * recently created version of the object.
 *
 * ### Version Map Updates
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
 * should be appended to the version map or not. <b>The default setting is to always update the
 * version map.</b> This may lead to a large amount of unnecessary entries, which is why you may
 * want to restrict updates to when they are actually necessary. For example, if you were to
 * import emails from an IMAP server and create a Person object for each email address mentioned
 * in the email messages you may end up with thousands of entries for some often seen email
 * addresses that don't add any value at all.
 *
 * **Version map updates always consist of adding entries**, no previous entries are ever
 * changed, moved or even removed.
 *
 * ### Sub-Plans
 *
 * Plans started using the {@link WriteStorageApiObj} object's methods
 * `createSingleObjectThroughSubPlan` and `createManyObjectsThroughSubPlan` given to the
 * `createObjects` function of a module executed through a Plan are sub-Plans under the current
 * Plan and listed in the current Plan's {@link PlanEndObj|`PlanEnd`} object's `child` array
 * property. This option is not applied to sub-Plans executed within this Plan. They get their
 * options from their own Plan invocations.
 *
 * ### Versions in Time or in Space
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
 * ### Available options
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
 * ### Cost
 *
 * Version map updates without any options are performed by using an `append` operation on
 * systems where it is available (e.g. node.js), i.e. no reading of the version map file is
 * required for an unconditional update. If you add an option to skip the version map update except
 * for the most basic one <i>the costs in terms of I/O (and also CPU) will increase</i> because
 * we have to read the current version map and examine its contents.
 *
 * An even lower cost than an unconditional update is the first option though because we don't
 * need to look at the version map at all. We know if the object already exists after saving the
 * object (or trying to) and with the first option can stop right there. This will generate the
 * lowest cost in terms of CPU, I/O and also space because it requires the least processing,
 * file operations and also the least amount of space since it writes the least amount into
 * version map files.
 *
 * ### Syntax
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
 * ### Example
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
 * An array of `SetAccessParam` objects is expected by the {@link module:access|"Lib/access"} Plan
 * module. For an example see {@link module:access.createObjects|"Lib/access"}
 * @global
 * @typedef {Object} SetAccessParam
 * @property {ReferenceObjUnion} object A reference (unversioned, versioned or ID) to the object
 * for which access rights are set
 * @property {Array.<IdReferenceObj>} personOrGroup An array of references to Person or
 * Group ID objects to whom access is granted. All versions of A reference Person ID object are
 * granted access, for Group ID objects only the latest version (at the time of actual access
 * attempt) is granted - versions in space (Person) vs. versions in time (Group)
 * access
 */
export type SetAccessParam = {|
    object: ReferenceObjUnion,
    personOrGroup: Array<IdReferenceObj>
|};

/**
 * This API object is given to createObjects() functions of modules called through Plans to get
 * write access through the Plan. The regular storage API only has read functions, and two
 * versions of the Plan creation function. Those functions are used to call modules that create
 * and store ONE objects, the actual storage functions are then available inside those modules only.
 * @global
 * @typedef {Object} WriteStorageApiObj
 * @property {Function} storeUTF8Clob `(str:string) => Promise<FileCreationResult>`
 * @property {Function} storeReadStreamToFile `(
 *   stream:ReadStream
 * ) => Promise<FileCreationResult>`
 * @property {Function} storeUnversionedObject
 * `(obj:OneObjectTypes) => Promise<UnversionedObjectCreationResult>`
 * @property {Function} storeVersionedObject
 * `(
 *   obj:OneVersionedObjectTypes,options?:StoreVersionedObjectOptions
 * ) => Promise<VersionedObjectCreationResult>`
 * @property {Function} createSingleObjectThroughSubPlan
 * `(planOptions:PlanOptions, ...args:Array) => Promise<VersionedObjectCreationResult>`
 * @property {Function} createManyObjectsThroughSubPlan
 * `(planOptions:PlanOptions, ...args:Array<any>) => Promise<Array<VersionedObjectCreationResult>>`
 */
export type WriteStorageApiObj = {
    storeUTF8Clob: (str: string) => Promise<FileCreationResult>,
    storeReadStreamToFile: (stream: ReadStream) => Promise<FileCreationResult>,
    storeUnversionedObject: <T: OneObjectTypes> (
        obj: T
    ) => Promise<UnversionedObjectCreationResult<T>>,
    storeVersionedObject: <T: OneVersionedObjectTypes> (
        obj: T,
        options?: VersionUpdatePolicyValues
    ) => Promise<VersionedObjectCreationResult<T>>,
    createSingleObjectThroughSubPlan: (
        planOptions: PlanOptions,
        ...args: Array<any>
    ) => Promise<VersionedObjectCreationResult<any>>,
    createManyObjectsThroughSubPlan: (
        planOptions: PlanOptions,
        ...args: Array<any>
    ) => Promise<Array<VersionedObjectCreationResult<any>>>,
};

/**
 * `SystemReadStream` is a special kind of type representing a value whose details the application
 * is expected to remain ignorant about. You get this value returned by a system-dependent
 * storage function, and you can then take this value and use it as function argument where this
 * kind of type is expected, but the value itself remains a "black box".
 *
 * This type is used for <i>streams</i>, whose implementation differs between platforms, and
 * sometimes even between packages on the same platform. You get values of this type from
 * functions that create a stream and you can give it to functions expecting one. On the
 * specific platforms our system-dependent code (node.js, browser, react-native) knows how to
 * handle the specifics, but the platform-independent code should never attempt to access
 * properties or call methods of a stream.
 *
 * The value behind this type basically is the "native" system-dependent stream type. On
 * enode.js, for example, this might be a
 * {@link https://nodejs.org/dist/latest-v8.x/docs/api/fs.html#fs_class_fs_readstream|`fs.ReadStream`} object, while on React Native using the `react-native-fetch-blob` plugin it would be a
 * {@link https://github.com/wkh237/react-native-fetch-blob/wiki/Classes#user-content-rnfetchblobreadstream|`RNFetchBlobReadStream`} object.
 *
 * @global
 * @typedef {Object} SystemReadStream
 */
export type SystemReadStream = Object;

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
 * does not, the object is created and appended as new version for the existing ID-object.
 * <i>Note:</i> This is defined here and not in storage-unversioned-objects.js because then we
 * would have to import that file here, but since we already do it the other way around it's
 * easier to avoid a cyclic reference for such a minor thing, even though it works. <b>Always
 * use the names (keys) on this structure, never use the values themselves!</b>
 * @global
 * @typedef {Object} ObjectCreationStatusEnum
 * @property {"new"} NEW There was not even a previous version of this object
 * @property {"exists"} EXISTS This exact object (identified by SHA-256) already exists
 * @property {"appended"} APPENDED There is a previous version of this object, but this exact
 * object (identified by SHA-256) did not yet exist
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
        // A method to get a full stack trace from async. function calls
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
        // A method to get a full stack trace from async. function calls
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
 * @see {@link module:storage-unversioned-objects.getObjectAsObject|storage-unversioned-objects.getObjectAsObject}
 * @method
 */
module.exports.getObjectAsObject = StorageUnversionedObjects.getObjectAsObject;

/**
 * @see {@link module:storage-unversioned-objects.getObjectAsObjectWithType|storage-unversioned-objects.getObjectAsObjectWithType}
 * @method
 */
module.exports.getObjectAsObjectWithType = StorageUnversionedObjects.getObjectAsObjectWithType;

// Read a BLOB as stream

/**
 * @see {@link module:system/storage-raw-files.createReadStream|storage-raw-files.createReadStream}
 * @method
 */
module.exports.createReadStream = StorageStreams.createReadStream;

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
 * @see {@link module:storage-versioned-objects.getVersionedObjectByHash|storage-versioned-objects.getVersionedObjectByHash}
 * @method
 */
module.exports.getVersionedObjectByHash = StorageVersionedObjects.getVersionedObjectByHash;

// Versioned object list of versions

/**
 * @see {@link module:storage-versioned-objects.listVersionsByIdHash|storage-versioned-objects.listVersionsByIdHash}
 * @method
 */
module.exports.listVersionsByIdHash = StorageVersionedObjects.listVersionsByIdHash;

/**
 * @see {@link module:storage-versioned-objects.listVersionsByIdObj|storage-versioned-objects.listVersionsByIdObj}
 * @method
 */
module.exports.listVersionsByIdObj = StorageVersionedObjects.listVersionsByIdObj;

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
