/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * These are the methods we expose to ONE object creating modules. The creation of objects is
 * only possible through a Plan, which will provide a local (per Plan) version of the storage
 * API object with the storage functions filled in. The Plan creation function is going to
 * observe what objects (including CLOBs/BLOBs and non-versioned objects, i.e. Map objects as
 * the only non-versioned type allowed to be created by apps) are created and include their
 * hashes in the final Plan object written at the end of a Plan. Apps or modules can use this API
 * to a) load objects, CLOBs and BLOBs, b) create Plans.
 *
 * ## Writing to storage
 *
 * This module only provides *read access*. Write access is only provided to **Plan modules**,
 * i.e. to their `createObjects()` function. The function receives a {@link WriteStorageApi}
 * object as its first argument, which can be used to write to storage.
 *
 * To call a Plan you use one of the Plan functions provided by this module:
 *
 * - `createManyObjectsThroughPurePlan`
 * {@link storage.module:ts.createManyObjectsThroughPurePlan|(see below)}
 * - `createManyObjectsThroughImpurePlan`
 * {@link storage.module:ts.createManyObjectsThroughImpurePlan|(see below)}
 * - `createSingleObjectThroughPurePlan`
 * {@link storage.module:ts.createSingleObjectThroughPurePlan|(see below)}
 * - `createSingleObjectThroughImpurePlan`
 * {@link storage.module:ts.createSingleObjectThroughImpurePlan|(see below)}
 *
 * @module
 */

// ===========================================================================================
// Files (UTF-8 text files in general, CLOBs, BLOBs)
// ===========================================================================================

/**
 * This defines the creation status string constants for files such as ONE microdata files,
 * CLOBs and BLOBs). This overlaps with the status for unversioned ONE objects because those are
 * simple text files for the low-level storage API that does not deal with ONE objects but
 * simple with "files" in the most general sense.
 *
 * To check a status don't use the string constants directly (they could be changed!). Use
 * storage.js's exported CREATION_STATUS enum (static frozen object) with the properties NEW and
 * EXISTS.
 *
 * ### Usage
 *
 * Instead of using these strings directly please use the
 * {@link storage-base-common.module:ts.CREATION_STATUS|storage-base-common.CREATION_STATUS}
 * export of
 *
 * ```javascript
 * import {StorageBaseCommon} from 'storage-base-common');
 *
 * // StorageBaseCommon.CREATION_STATUS.NEW
 * // StorageBaseCommon.CREATION_STATUS.EXISTS
 * ```
 * @global
 * @typedef {("new"|"exists")} FileCreationStatus
 */
export type FileCreationStatus = typeof CREATION_STATUS[keyof typeof CREATION_STATUS];

/**
 * Return result object of creating CLOB and BLOB file objects.
 * @global
 * @typedef {object} FileCreation
 * @property {SHA256Hash} hash - The SHA-256 hash of the contents of a versioned ONE object
 * @property {FileCreationStatus} status - A string constant showing whether the file
 * already existed or if it had to be created.
 */
export interface FileCreation<T extends HashTypeNames = any> {
    hash: SHA256Hash<T>;
    status: FileCreationStatus;
}

// ===========================================================================================
// Unversioned objects
// ===========================================================================================

/**
 * The type returned by SET operation(s) for ONE objects written without version history
 * mechanism. Exactly one file is created. This type is only used for write operations because
 * read operations of objects directly return the object.
 * @global
 * @typedef {object} UnversionedObjectResult
 * @property {OneObjectTypes} [obj] - The ONE object that was stored. This is only set for ONE
 * objects representable as Javascript objects. It is undefined for CLOBs and BLOBs. This link
 * to the original object is included for easier chaining of promises when the next one in the
 * chain also needs access to the object and not just the result of storing it.
 * @property {SHA256Hash} hash - The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {FileCreationStatus} status - A string constant showing whether the file
 * already existed or if it had to be created.
 */
export interface UnversionedObjectResult<
    T extends OneUnversionedObjectTypes = OneUnversionedObjectTypes
> {
    readonly obj: T;
    hash: SHA256Hash<T['type']>;
    idHash?: void;
    status: FileCreationStatus;
    timestamp?: void;
}

// ===========================================================================================
// Versioned objects
// ===========================================================================================

/**
 * The type returned by *write* operation(s) for *versioned* ONE objects as well as by
 * {@link getObjectByIdHash} and {@link getObjectByIdObject}. This is similar to
 * {@link UnversionedObjectResult} except that it also includes the `idHash` property which
 * identifies all versions of a versioned object as well as the timestamp written into the
 * version map.
 *
 * @global
 * @typedef {object} VersionedObjectResult
 * @property {OneVersionedObjectTypes} obj - The versioned ONE object that was stored. This is only
 * set for ONE objects representable as Javascript objects.
 * @property {SHA256Hash} hash - The crypto hash of the microdata representation of the object
 * and also the filename.
 * @property {SHA256IdHash} idHash - The crypto hash of the ID-object of the ONE object.
 * @property {number} [timestamp] - Creation date-time of the version-map entry for the object.
 * This is not the creation date-time of the object! The timestamp is only provided if a version
 * map entry was made. Version map entries can be made repeatedly for already existing objects
 * to make an already existing object the most current version without creating it (since it
 * already exists...)
 * @property {FileCreationStatus} status - A string constant showing whether the file
 * already existed or if it had to be created or if a new version was added.
 */
export interface VersionedObjectResult<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
> {
    readonly obj: T;
    hash: SHA256Hash<T['type']>;
    idHash: SHA256IdHash<T['type']>;
    status: FileCreationStatus;
    timestamp: undefined | number;
}

/**
 * An object with a hash and an ID hash pointing to a versioned object. This object is used in
 * several places where functions return or require such data.
 * @global
 * @typedef {object} HashAndIdHash
 * @property {SHA256Hash} hash
 * @property {SHA256IdHash} idHash
 */
export interface HashAndIdHash<T extends OneVersionedObjectTypeNames = any> {
    hash: SHA256Hash<T>;
    idHash: SHA256IdHash<T>;
}

/**
 * Result of listing all versions of a versioned ONE object. The version map that describes all
 * versions of a ONE object contains the millisecond timestamp of when the version map was
 * updated, the hash of the Plan that created it and the hash of the actual object. Using the
 * position index you can then ask for a particular version of the versioned ONE object.
 *
 * **Note:** Plan hashes are not unique. Even complete pairs can be duplicated if the same
 * Plan creates the same object repeatedly and the version map update policy is to record all
 * those object creations even if the object already exists. Therefore, to select a version
 * either use the object hash itself or (for example with `getObjectByIdObj`) use the index
 * position in the version map with 0 denoting the very first object version.
 * @global
 * @typedef {object} VersionMapEntry
 * @property {number} timestamp
 * @property {SHA256Hash} planHash
 * @property {SHA256Hash} hash
 */
export interface VersionMapEntry<T extends OneVersionedObjectTypeNames = any> {
    timestamp: number;
    planHash: SHA256Hash<'Plan'>;
    hash: SHA256Hash<T>;
}

/**
 * A union type of versioned and unversioned object creation result objects, for any ONE object
 * type.
 * @global
 * @typedef {(UnversionedObjectResult|VersionedObjectResult)} AnyObjectCreation
 */
export type AnyObjectCreation = UnversionedObjectResult | VersionedObjectResult;

// ===========================================================================================
// Plans
// ===========================================================================================

/**
 * These are the internal values for the enum `VERSION_UPDATES` defined in and exported by
 * storage-base-common. **Never use the numeric values,** always use the symbols in
 * `VERSION_UPDATES` exported by module `storage-base-common` and re-exported by the public
 * storage API module `storage`.
 * @global
 * @see {@link VERSION_UPDATES}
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
 * Plan and listed in the current Plan's final {@link Plan|``} object's `child` array
 * property. This option is not applied to sub-Plans executed within this Plan. They get their
 * options from their own Plan invocations.
 *
 * ## Versions in Time or in Space
 *
 * The version map in ONE can be interpreted by an application in either of two ways (but not
 * both simultaneously):
 *
 * - **Versions in time** means there is exactly one "current" version and all others are
 *   just "historic record".
 *
 * - **Versions in space** means that all versions are equally valid (and current).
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
 *    This option looks at the *value* in the key/value pair entry in the version map. It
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
 *    This option looks at the *key* in the key/value pair entry in the version map.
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
 * update except for the most basic one *the costs in terms of I/O (and also CPU) will
 * increase* because we have to read the current version map and examine its contents.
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
 * import * as Storage from 'one.core/lib/storage');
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
 * // This Plan creates a variable number of "OneTest$Mailbox", "Email" and "Person" objects (the
 * // latter for each email address in From/To/Cc headers of the emails)
 * const planResults = Storage.createManyObjectsThroughImpurePlan(
 *     {
 *         module: '@module/imap-mailbox-handler',
 *         versionMapPolicy: {
 *             OneTest$Mailbox: Storage.VERSION_UPDATES.ALWAYS,
 *             Email: Storage.VERSION_UPDATES.NONE,
 *             Person: Storage.VERSION_UPDATES.NONE,
 *             '*': Storage.VERSION_UPDATES.NONE_IF_LATEST  // Fallback default
 *         }
 *     },
 *     {
 *         imapAccount,
 *         imapConfiguration,
 *         mailboxNames: boxNames
 *     }
 * );
 * ```
 * @global
 * @typedef {object<OneVersionedObjectTypeNames|'*',VersionUpdatePolicyValues>}
 *     VersionMapUpdatePolicy
 */
export type VersionMapUpdatePolicy = {
    [type in OneVersionedObjectTypeNames | '*']?: VersionUpdatePolicyValues;
};

/**
 * Options object for the Plan-creating functions. They are used to execute modules stored in
 * ONE storage, provide them with a {@link WriteStorageApi} object, which they can use to create
 * objects in ONE storage. The Plan options specify which module is to be loaded and several
 * parameters for Plan execution and version map control, when versioned objects are created by
 * the module.
 * This is a type with a generic parameter for the module name used to set types for the
 * respective Plan module. See {@link PlanResultTypes} for a description. The "module" property
 * parameter is used as key into an interface type declared in the "@OneCoreTypes" namespace.
 * @global
 * @typedef {object} PlanOptions
 * @property {string} module - The module whose createObjects() function is to be called
 * @property {number} [timeout] - If object creation takes longer than this many milliseconds the
 * promise is rejected with a timeout error. The function called to create the object cannot be
 * stopped by ONE though, the respective application has to implement that itself. That is not a
 * ONE issue, this is why cancelable promises were rejected for Javascript. Only the
 * application knows what kind of asynchronous operation it started and how to stop it - and
 * what to do when it has been canceled. The default is to wait forever.
 * @property {VersionMapUpdatePolicy} [versionMapPolicy] - These options can be used to influence
 * how or if the version map is updated *if the object already exists*. This option is
 * provided as a Javascript object where the keys are ONE object type names or '*' for "any ONE
 * object type" and the value is a string describing the version map update policy for the
 * type. Make sure you read and understand {@link VersionMapUpdatePolicy|the detailed
 * description and example}.
 */
export interface PlanOptions<M extends string = string> {
    module: M;
    timeout?: number;
    versionMapPolicy?: VersionMapUpdatePolicy;
}

/**
 * An `enum` to be used when calling the {@link access.module:ts} `access` Plan module to set
 * access rights and create {@link IdAccess} or {@link Access|Access[Mutable]} ONE objects.
 * @global
 * @typedef {('replace'|'add')} SetAccessMode
 */
export type SetAccessMode = typeof SET_ACCESS_MODE[keyof typeof SET_ACCESS_MODE];

/**
 * An array of `SetAccessParam` objects is expected by the {@link access.module:ts|"Lib/access"}
 * Plan module.
 * @global
 * @typedef {object} SetAccessParam
 * @property {Reference} [object] - A reference to the unversioned or versioned object for which
 * access rights are set
 * @property {SHA256IdHash} [id] - An ID reference to the ID object of a versioned object for
 * which access rights are set *for all current and future versions*
 * @property {('replace'|'add')} mode - If there already is an Access object, add to its list of
 * grant hashes or ignore its contents and let the new Access object exclusively use the data
 * from this new set-access request? The parameter is *mandatory* to force developers to add
 * this piece of information each time access is set. This is to prevent errors when the code
 * makes an assumption but during runtime the actual behavior depends on if there is a previous
 * Access object or not.
 * @property {SHA256IdHash[]} person - An array of references to Person ID objects to whom
 * access is granted. All versions of A reference Person ID object are granted access - versions
 * in space (Person) vs. versions in time (Group) access.
 * @property {SHA256IdHash[]} group - An array of references to  Group ID objects to whom
 * access is granted. Only the latest version (at the time of actual access attempt) is granted
 * access - versions in space (Person) vs. versions in time (Group) access.
 *
 * **Note** that an empty array is allowed! This creates an Access objects without any grants,
 * which revokes any grants set in the previous version of the Access object. While this
 * only seems to make sense when `mode` is "replace" there is no restriction on the `mode`
 * parameter in this case, maybe an application deliberately wants to create a new Access object
 * even when there is no change (`mode` is "add" and the `personOrGroup` array is empty).
 * Whether this writes anything to storage - it would only affect the version map - depends on
 * the {@link VersionMapUpdatePolicy} of the Plan through which the Access object is created (in
 * the Plan's options).
 */
export interface SetAccessParam {
    object?: SHA256Hash;
    id?: SHA256IdHash;
    person: SHA256IdHash<'Person'>[];
    group: SHA256IdHash<'Group'>[];
    mode: SetAccessMode;
}

/**
 * Helper type to determine the specific return type of the {@link WriteStorageApi} function
 * `storeObject`. This function calls either `storeVersionedObject` or `storeUnversionedObject`
 * so it has two possible return types based on the given object. Using a generic parameter for
 * that object this helper returns the correct and specific return type, if it has a specific
 * ONE object to start from.
 * @private
 * @typedef {(VersionedObjectResult|UnversionedObjectResult)} StoreObjectReturnType
 */
export type StoreObjectReturnType<T> = T extends OneVersionedObjectTypes
    ? VersionedObjectResult<T>
    : T extends OneUnversionedObjectTypes
    ? UnversionedObjectResult<T>
    : never;

/**
 * This API object is given to createObjects() functions of modules called through Plans to get
 * write access through the Plan. The regular storage API only has read functions, and two
 * versions of the Plan creation function. Those functions are used to call modules that create
 * and store ONE objects, the actual storage functions are then available inside those modules only.
 * @global
 * @typedef {object} WriteStorageApi
 * @property {Function} storeUTF8Clob - `(str:string) => Promise<FileCreation>`
 * @property {Function} storeArrayBufferAsBlob - `(aBuf:ArrayBuffer) => Promise<FileCreation>`
 * @property {Function} storeBase64AsBlob - `(base64Str: string) => Promise<FileCreation>`
 * @property {Function} createFileWriteStream - `(encoding?:'base64'|'utf8') => SimpleWriteStream`
 * @property {Function} storeNodeJSReadStream - `(NodeJsReadStream) => Promise<FileCreation>`
 *   **AVAILABLE ONLY ON NODE.JS**
 * @property {Function} storeUnversionedObject -
 *   `(obj:OneObjectTypes) => Promise<UnversionedObjectResult>`
 * @property {Function} storeVersionedObject -
 *   `(obj:OneVersionedObjectTypes) => Promise<VersionedObjectResult>`
 * @property {Function} storeObject - `(obj:OneObjectTypes) => Promise<ObjectCreation>` This
 * function automatically detects whether the object is versioned or unversioned and selects
 * either `storeUnversionedObject` or `storeVersionedObject`
 * @property {Function} createSingleObjectThroughPureSubPlan - Create a sub-Plan under the
 * current one: `(planOptions:PlanOptions, ...args:Array) => Promise<AnyObjectCreation>`
 * @property {Function} createManyObjectsThroughPureSubPlan - Create a sub-Plan under the
 * current one: `(planOptions:PlanOptions, ...args:Array<*>) => Promise<AnyObjectCreation[]>`
 * @property {Function} createSingleObjectThroughImpureSubPlan - Create a sub-Plan under the
 * current one: `(planOptions:PlanOptions, ...args:Array) => Promise<AnyObjectCreation>`
 * @property {Function} createManyObjectsThroughImpureSubPlan - Create a sub-Plan under the
 * current one: `(planOptions:PlanOptions, ...args:Array<*>) => Promise<AnyObjectCreation[]>`
 */
export interface WriteStorageApi {
    storeUTF8Clob: (str: string) => Promise<FileCreation>;
    storeArrayBufferAsBlob: (aBuf: ArrayBuffer) => Promise<FileCreation<'BLOB'>>;
    storeBase64StringAsBlob: (base64Str: string) => Promise<FileCreation>;
    createFileWriteStream: <E extends undefined | 'base64' | 'utf8' = undefined>(
        encoding?: E
    ) => SimpleWriteStream<E>;
    storeNodeJSReadStream?: (readStream: NodeJS.ReadStream) => Promise<FileCreation>;
    storeUnversionedObject: <T extends OneUnversionedObjectTypes>(
        obj: T
    ) => Promise<UnversionedObjectResult<T>>;
    storeVersionedObject: <T extends OneVersionedObjectTypes>(
        obj: T
    ) => Promise<VersionedObjectResult<T>>;
    storeObject: <T extends OneObjectTypes>(obj: T) => Promise<StoreObjectReturnType<T>>;
    createSingleObjectThroughPureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: ReadonlyArray<any>
    ) => Promise<PlanReturnTypeSingle<M>>;
    createManyObjectsThroughPureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: ReadonlyArray<any>
    ) => Promise<PlanReturnTypeMany<M>>;
    createSingleObjectThroughImpureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: ReadonlyArray<any>
    ) => Promise<PlanReturnTypeSingle<M>>;
    createManyObjectsThroughImpureSubPlan: <M extends string>(
        planOptions: PlanOptions<M>,
        ...args: ReadonlyArray<any>
    ) => Promise<PlanReturnTypeMany<M>>;
}

import {
    HashTypeNames,
    OneObjectTypeNames,
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypeNames,
    OneVersionedObjectTypes,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';
import {createError} from './errors';
import {
    createManyObjectsThroughImpurePlan,
    createManyObjectsThroughPurePlan,
    createSingleObjectThroughImpurePlan,
    createSingleObjectThroughPurePlan,
    PlanReturnTypeMany,
    PlanReturnTypeSingle
} from './plan';
import {
    CREATION_STATUS,
    SET_ACCESS_MODE,
    SimpleWriteStream,
    VERSION_UPDATES
} from './storage-base-common';
import {concatenateArrayBuffers, readBlobAsArrayBuffer, readBlobAsBase64} from './storage-blob';
import {getObject, getObjectWithType, onUnversionedObj} from './storage-unversioned-objects';
import {
    getObjectByIdHash,
    getObjectByIdObj,
    getVersionedObjectByHash,
    onVersionedObj
} from './storage-versioned-objects';
import {
    exists,
    getFileType,
    listAllIdHashes,
    listAllObjectHashes,
    readUTF8TextFile
} from './system/storage-base';
import {createFileReadStream} from './system/storage-streams';
import {calculateIdHashOfObj, MICRODATA_START} from './util/object';
import {
    getAllVersionMapEntries,
    getNthVersionMapHash as getHashByIdHash
} from './version-map-query';

// ===========================================================================================
// (Recommended) PUBLIC STORAGE API
// ===========================================================================================

/**
 * This structure provides meaningful names for a set of internal constants used to determine
 * the version map update policy when executing a Plan and creating versioned objects.
 * The meaning of these values is explained under
 * {@link VersionMapUpdatePolicy|`VersionMapUpdatePolicy`}.
 * **Always use the names (keys) on this structure, never use the values themselves!**
 *
 * Enum-symbols for internally used numbers that indicate the desired version map policy for
 * version map updates after object creation or Plan rerun.
 *
 * **Never use the numeric values,** always use the symbol, i.e. the key in `VERSION_UPDATES`
 * exported from here.
 *
 * ```
 * {
 *   ALWAYS: 1,
 *   NONE: 2,
 *   NONE_IF_LATEST: 3,
 *   NONE_IF_CREATED_BY_PLAN: 4,
 *   NONE_IF_LATEST_AND_CREATED_BY_PLAN: 5
 * }
 * ```
 * @see {@link VersionMapUpdatePolicy}
 * @static
 * @name VERSION_UPDATES
 * @type {object}
 * @property {1} ALWAYS
 * @property {2} NONE
 * @property {3} NONE_IF_LATEST
 * @property {4} NONE_IF_CREATED_BY_PLAN
 * @property {5} NONE_IF_LATEST_AND_CREATED_BY_PLAN
 */
export {VERSION_UPDATES};

/**
 * These static strings describe object creation. If an object did not exist yet - for versioned
 * objects that includes any previous versions based on the ID-object - the status is "new". If
 * an object that is to be created already exists (which is recognized because the names of all
 * files are based on the SHA256 crypto hash of its contents) the status is "exists". For
 * versioned objects this means the exact object already exists, not just a previous version
 * (base don ID-object). The last state is used for versioned objects only. When a previous
 * version of the object exists, based on the ID-object, but the exact version of the object
 * does not, the object is created and added as a new version of the existing ID-object.
 * *Note:* This is defined here and not in storage-unversioned-objects.js because then we
 * would have to import that file here, but since we already do it the other way around it's
 * easier to avoid a cyclic reference for such a minor thing, even though it works. **Always
 * use the names (keys) on this structure, never use the values themselves!**
 * @static
 * @name CREATION_STATUS
 * @type {object}
 * @property {"new"} NEW - There was not even a previous version of this object
 * @property {"exists"} EXISTS - This exact object (identified by SHA-256) already exists
 */
export {CREATION_STATUS};

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @static
 * @name SET_ACCESS_MODE
 * @type {object}
 * @property {'replace'} REPLACE
 * @property {'add'} ADD
 */
export {SET_ACCESS_MODE};

/**
 * Consumers of the "new unversioned object" event can subscribe and unsubscribe their event
 * handler functions using the methods available on this property.
 * @static
 * @name onUnversionedObj
 * @type {EventSourceConsumer<UnversionedObjectResult>}
 */
export {onUnversionedObj};

/**
 * Consumers of the "new versioned object" event can subscribe and unsubscribe their event
 * handler functions using the methods available on this property.
 * @static
 * @name onVersionedObj
 * @type {EventSourceConsumer<VersionedObjectResult>}
 */
export {onVersionedObj};

// Get an unversioned object

/**
 * Given a hash returns the text content of a file. If the hash points to a file that appears to
 * be ONE object microdata the function fails. Note that this is not a security feature &mdash; we
 * simply check if the file starts with `<span itemscope itemtype="http://refin.io/`. It is meant
 * to aid in structuring code, to have a function that returns CLOBs specifically. This is the
 * opposite of function
 * {@link storage.module:ts.getObjectAsMicrodata|`storage.getObjectAsMicrodata`}
 * which returns only ONE microdata but nothing else.
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash of a text file in storage
 * @returns {Promise<string>} The content of the text file with the given hash
 */
export async function getTextFile(hash: SHA256Hash<'CLOB'>): Promise<string> {
    const contents = await readUTF8TextFile(hash);

    if (contents.startsWith(MICRODATA_START)) {
        throw createError('ST-GTF1', {hash});
    }

    return contents;
}

/**
 * Given a hash returns the microdata representing a ONE object. If the hash points to a file
 * does not appear to be ONE object microdata the function fails. Note that this is not a
 * security feature &mdash; we simply check if the file starts with
 * `<span itemscope itemtype="http://refin.io/`. It is meant to aid in structuring code, to have a
 * function that returns ONE object microdata specifically. This is the opposite of function
 * {@link system/storage-base.module:ts.readUTF8TextFile|`system/storage-base.readUTF8TextFile`}
 * which returns all text files *but* ONE microdata.
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash of a ONE object in storage ( no BLOB or CLOB hash)
 * @returns {Promise<string>} The microdata of the ONE object with the given hash
 */
export async function getObjectAsMicrodata(hash: SHA256Hash<OneObjectTypeNames>): Promise<string> {
    const contents = await readUTF8TextFile(hash);

    if (contents.startsWith(MICRODATA_START)) {
        return contents;
    }

    throw createError('ST-GOAMD1', {hash});
}

/**
 * @static
 * @name exists
 * @async
 * @function
 * @param {string} filename - With full path
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws a `Error` if no filename is given
 */
export {exists};

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BLOB".
 * @static
 * @name getFileType
 * @async
 * @function
 * @param {SHA256Hash} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BLOB'>} The type string of the given microdata object, or 'BLOB' if
 * the given string does not look like ONE object microdata
 */
export {getFileType};

/**
 * @static
 * @name listAllIdHashes
 * @async
 * @function
 * @returns {Promise<SHA256IdHash[]>}
 */
export {listAllIdHashes};

/**
 * @static
 * @name listAllObjectHashes
 * @async
 * @function
 * @returns {Promise<SHA256Hash[]>}
 */
export {listAllObjectHashes};

/**
 * Read the given file as UTF-8 string.
 * @static
 * @name readUTF8TextFile
 * @async
 * @function
 * @param {string} filename
 * @returns {Promise<string>}
 * @throws {Error} Throws a `Error` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export {readUTF8TextFile};

/**
 * Reads the microdata string of a ONE object from storage and converts it to a Javascript
 * representation.
 * @static
 * @name getObject
 * @async
 * @function
 * @param {SHA256Hash} hash - A filename
 * @returns {Promise<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist.
 */
export {getObject};

/**
 * Same as {@link storage-unversioned-objects.module:ts.getObject|getObject}, but during loading
 * the microdata-to-object converter checks the type. This is especially useful when
 * programming with a type checker. Unlike not statically checking types or using type-casts and
 * assuming the loaded object has the correct type using this function provides both static
 * development-time type checks (if the type checker "TypeScript" is used) as well as runtime type
 * checks, which catches errors when the code is wrong about what kind of ONE object it expects
 * from a given hash.
 * @static
 * @async
 * @name getObjectWithType
 * @function
 * @param {SHA256Hash} hash - A filename
 * @param {(OneObjectTypeNames|OneObjectTypeNames[])} type - Any one of the type string
 * constant from ONE object recipes for any ONE object, or an array of those names.
 * @returns {Promise<OneObjectTypes>} Resolves with a ONE object created from the contents of the
 * file referenced by "hash" - if possible. The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a Error if it
 * is of the wrong type.
 */
export {getObjectWithType};

// Read a BLOB as stream

/**
 * The stream starts automatically as soon as the data event handler function has been added.
 * You can get the positive or negative (error) result from the stream promise at any later time.
 * @static
 * @async
 * @name createFileReadStream
 * @function
 * @param {SHA256Hash} hash - Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {('base64'|'utf8')} [encoding] - Use 'utf8' for streams of UTF-8 text files if you want
 * them streamed as UTF-8 (otherwise they are just treated as binary streams). Everything else is
 * treated as "binary" and can be streamed as pure binary stream (ArrayBuffer, leave this
 * parameter undefined), or as base64 encoded binary stream (the React Native platform does not
 * support getting binary data across the native-to-Javascript bridge and requires all binary
 * data to be base64 encoded).
 *
 * For BLOBSs:
 * - undefined: binary stream (ArrayBuffer) (not available on React Native)
 * - 'base64': base64 encoded binary stream
 *
 * For ONE objects and CLOBs:
 * - 'utf8': UTF-8 string stream of UTF-8 contents
 * @throws {Error} Throws a synchronous `Error` if no filename is given
 * @throws {Error} Rejects with an Error whose name property is set to `FileNotFoundError` if the
 * file cannot be found
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 */
export {createFileReadStream};

// Read versioned objects (storing only through a Plan!)

/**
 * Returns the latest version of the object specified by the ID hash or the version specified by
 * the optional planHash parameter, or a rejected promise if there is no such object.
 * @static
 * @async
 * @name getObjectByIdHash
 * @function
 * @param {SHA256IdHash} idHash - Hash of a ONE ID object
 * @param {OneVersionedObjectTypeNames|OneVersionedObjectTypeNames[]} [type='*'] - Any one of the
 * type string constant from ONE object recipes for a versioned object. If a type name or an
 * array of type names are provided the object must be of this type or a `Error` will be
 * thrown, if the parameter is left undefined or set to '*' (the default) no type check will be
 * performed.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a Error if it
 * is of the wrong type.
 */
export {getObjectByIdHash};

/**
 * Frontend for `getObjectByIdHash()` that accepts an ID object and calculates its crypto hash
 * before calling that function. Returns the latest version of the object specified by the
 * ID hash, or a rejected promise if there is no such object. A type string parameter like in
 * function {@link storage-versioned-objects.module:ts.getObjectByIdHash|getObjectByIdHash} is not
 * needed because we can use the `type` property of the given object.
 * @static
 * @async
 * @name getObjectByIdObj
 * @function
 * @param {(OneVersionedObjectTypes|OneIdObjectTypes)} obj - A versioned ONE object of type
 * `<T>` which is used to create its ID hash. Note that it does not have to be an ID object,
 * i.e. it can have more properties than just ID properties, they will be ignored.
 * @param {number} [index=-1] - An optional zero-based integer index (0, 1,...) in the version map
 * from which the object should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, -2 for the last but one, etc. If no index is provided the latest version will be returned,
 * equivalent to an index of -1.
 * @returns {Promise<VersionedObjectResult<T>>} The promise is rejected with an Error whose name
 * property is set to "FileNotFoundError" if the object does not exist, or with a Error if it
 * is of the wrong type.
 */
export {getObjectByIdObj};

/**
 * @async
 * @name getHashByIdHash
 * @function
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @param {number} [index=-1] - The zero-based integer index (0, 1,...) in the version map from
 * which the object hash should be returned. If the index is *negative* the count starts at
 * the end of the list of versions. For example, to get the latest entry you can use an index of
 * -1, or -2 for the last but one, etc. If no index is given the default is -1 for the latest
 * version.
 * @returns {Promise<SHA256Hash>} Returns a promise resolving with the SHA-256 object hash stored
 * for the given index
 */
export {getHashByIdHash};

/**
 * This is a frontend to {@link storage-unversioned-objects.module:ts.getObject|getObject} which
 * guarantees that the returned object is a *versioned* ONE object. This is useful when a
 * type system is used.
 *
 * **Note:** If you know the concrete type of the object use {@link getObjectWithType}
 * instead! The use case for `getVersionedObjectByHash` is when you expect a versioned object
 * type in general, but not any specific type.
 * @static
 * @async
 * @name getVersionedObjectByHash
 * @function
 * @param {SHA256Hash} hash - A versioned ONE object hash
 * @returns {Promise<OneVersionedObjectTypes>} Resolves with a *versioned* ONE object created
 * from the contents of the file referenced by "hash" - if possible. The promise is rejected with
 * an Error whose name property is set to "FileNotFoundError" if the object does not exist.
 */
export {getVersionedObjectByHash};

// Versioned object list of versions

/**
 * @static
 * @async
 * @name getAllVersionMapEntries
 * @function
 * @param {SHA256Hash} idHash - The filename of the map to be loaded, which is the ID hash of a
 * versioned object
 * @returns {Promise<VersionMapEntry[]>} Returns a promise resolving with an array
 * of {@link VersionMapEntry} objects
 */
export {getAllVersionMapEntries};

/**
 * Frontend for
 * {@link storage.module:ts.getAllVersionMapEntries|`getAllVersionMapEntries`} that accepts an ID
 * object and calculates its crypto hash before calling that function. This function allows to
 * retrieve a list of available versions for a given object ID. It returns an array of numbers
 * (dates in milliseconds since 1/1/1970) and object hashes which can then be used to retrieve a
 * specific version.
 * @static
 * @async
 * @param {OneVersionedObjectTypes} obj - A versioned ONE object which is used to create its ID
 * hash. Note that it does not have to be an ID object, i.e. it can have more properties than
 * just ID properties, they will be ignored.
 * @returns {Promise<VersionMapEntry[]>} A list of objects with the hashes of the Plans that
 * created them and the hash of the specific version of the object represented by the ID hash.
 * The promise is rejected with an Error object whose name is set to "FileNotFoundError" if the
 * object does not exist.
 */
export async function listVersionsByIdObj(
    obj: Readonly<OneVersionedObjectTypes>
): Promise<VersionMapEntry[]> {
    const idHash = await calculateIdHashOfObj(obj);
    return await getAllVersionMapEntries(idHash);
}

/**
 * Concatenate an array of `ArrayBuffer` into a single `ArrayBuffer`.
 * @static
 * @param {ArrayBuffer[]} buffers
 * @returns {ArrayBuffer} Returns an `ArrayBuffer`
 */
export {concatenateArrayBuffers};

/**
 * Reads a binary file in object storage in its entirety and returns it as `ArrayBuffer`.
 * @static
 * @name readBlobAsArrayBuffer
 * @async
 * @function
 * @param {SHA256Hash} hash
 * @returns {Promise<ArrayBuffer>} Returns an `ArrayBuffer`
 */
export {readBlobAsArrayBuffer};

/**
 * Reads a binary file in object storage in its entirety and returns it as Base64 encoded string.
 * @name readBlobAsBase64
 * @async
 * @function
 * @param {SHA256Hash} hash
 * @returns {Promise<string>} Returns a Base64 encoded string
 */
export {readBlobAsBase64};

/**
 * Plan does not exist:
 *   - Execute the code which saves objects using the Storage Write API provided by the Plan, and
 *     + Object does not exist: Create the object (which may be a completely new object or a new
 *       version of an existing one) and return the object
 *     + Object already exists: return the existing object.
 *
 * Plan (and the objects it created) already exist:
 *   - Return the existing objects
 *
 * Plan exists in temporary storage but not in object storage:
 *   - The Plan either is still being executed, in which case the promise for this currently
 *     running Plan is returned, or it was aborted before finishing, in which case we
 *     + Return a rejected promise with an Error.
 *
 * **Important:** If the code might create different objects even for the exact same arguments
 * because it is not a "pure function", meaning its return value depends on more than just its
 * arguments, additional "dummy" parameters must be added, even if they remain unused. This is
 * to ensure a different Plan object is created. For example, if the code and the arguments say
 * "retrieve all new messages from an IMAP server" one could include a timestamp dummy
 * parameter. Without it the exact same Plan object as the last time this was run is created -
 * which would lead ONE to deliver the result from last time and not even run the code. ONE does
 * not know about implicit dependencies that are not made visible in the interface (the
 * arguments to the object creation function).
 *
 * NOTE: The arguments are JSON.stringified, and the string identifies the Plan object. This has
 * two implications:
 * For one, only structures that can be stringified can be used in the parameter list, so the ES
 * 2016 types Map and Set are out, and so are objects with cycles. Second, since Javascript
 * iterates - and therefore stringifies - unordered objects like those of type Object in
 * insertion order, two actually equal objects' JSON representation may differ if the properties
 * where inserted in a different order, which would lead to the creation of a new Plan object
 * instead of finding a previous one. Another thing to keep in mind is that Plan creation
 * assumes "pure functions", meaning the same input always produces the same output (the same
 * ONE object). If the object created by the code depends on parameters not reflected in the
 * parameter list the same Plan object may be created when it should be different ones. This
 * leads to subsequent Plans not being run, because if a Plan already exists and has a result
 * that result is returned without running the code. If object creation depends on external
 * state include dummy parameters, a timestamp for example. Even if they are not used by the
 * code, since they are included in the Plan object they will lead to creation of a new Plan.
 * @static
 * @async
 * @name createManyObjectsThroughPurePlan
 * @function
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module
 * @returns {Promise<AnyObjectCreation[]>}
 */
export {createManyObjectsThroughPurePlan};

/**
 * Similar to
 * {@link storage.module:ts.createManyObjectsThroughPurePlan|`createManyObjectsThroughPurePlan`},
 * see there.
 * @static
 * @async
 * @name createSingleObjectThroughPurePlan
 * @function
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module
 * @returns {Promise<AnyObjectCreation>}
 */
export {createSingleObjectThroughPurePlan};

/**
 * Similar to
 * {@link storage.module:ts.createManyObjectsThroughPurePlan|`createManyObjectsThroughPurePlan`},
 * see there.
 * @static
 * @async
 * @name createManyObjectsThroughImpurePlan
 * @function
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module
 * @returns {Promise<AnyObjectCreation[]>}
 */
export {createManyObjectsThroughImpurePlan};

/**
 * Similar to
 * {@link storage.module:ts.createManyObjectsThroughPurePlan|`createManyObjectsThroughPurePlan`},
 * see there.
 * @static
 * @async
 * @name createSingleObjectThroughImpurePlan
 * @function
 * @param {PlanOptions} planOptions
 * @param {...*} args - Arguments for the createObjects() function of the module
 * @returns {Promise<AnyObjectCreation>}
 */
export {createSingleObjectThroughImpurePlan};
