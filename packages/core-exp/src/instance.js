// @flow
'use strict';

/**
 * This module contains the function to initialize a ONE application instance.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    InstanceObj,
    OneObjectTypeNames,
    PersonObj,
    RecipeObj,
    VersionedReferenceObj
} from './core-types.js';
import type {ObjectCreation, VersionedObjectCreation, WriteStorageApi} from './storage.js';
import type {Null, Void} from './type-checks.js';

const MessageBus = require('./message-bus.js').create('instance');
const ObjectRecipes = require('./object-recipes.js');
const ObjectHelpers = require('./object-helpers.js');
const StorageBase = require('./system/storage-base.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StoragePlan = require('./storage-plan.js');

// GLOBAL INSTANCE VARIABLES
// The Instance object representing the running instance. There can be only one.
let Instance: Null<InstanceObj> = null;
let OwnerId: Null<PersonObj> = null;

/**
 * @returns {string} Returns the `name` property of the {@link InstanceObj|Instance object}
 */
module.exports.getInstanceName = () => Instance === null ? 'n/a' : Instance.name;

/**
 * Load the map files used by the app. If bootstrapping fails because the bootstrap objects
 * don't exist they are silently created.
 *
 * Required files - created if they don't exist, 8 in total:
 *
 * - Person object (instance owner) incl. Object map and Plan (4)
 * - Instance object, incl. Object map and Plan (4)
 *
 * @param {Object} options An object with options properties
 * @property {string} options.email The email address of the user owning this ONE application
 * instance
 * @property {string} options.instanceName A name given to the instance by the user
 * @property {boolean} [options.createIfMissing] If `true` and the instance does not yet exist
 * it is created, including all directories. If `false` and the instance does not exist the
 * promise is rejected with an error.
 * @property {string} [options.directory] For filesystem based storage (node.js) the directory
 * where this ONE instances can store and read its objects. On browsers the name of the IndexedDB
 * database, if this is not set a default of "OneDB" is used. This option is unused on mobile
 * (react-native).
 * @returns {Promise.<InstanceObj>} Returns the Instance object
 */
module.exports.init = async function ({
    email,
    instanceName,
    createIfMissing,
    directory
}: {
    email: string,
    instanceName: string,
    createIfMissing?: boolean,
    directory?: string
}): Promise<InstanceObj> {
    // Our architecture is setup so that one Javascript runtime environment can run one
    // instance. It is not possible to have two different ONE instances in the same Javascript
    // environment.
    if (Instance !== null) {
        throw new Error(`Instance "${Instance.name}" is already active`);
    }

    MessageBus.send('log', `Initializing ${instanceName}`);

    // Used as ID-object to find or reference an existing Person object - or, if none exists,
    // the same object is used to create a minimal Person object.
    OwnerId = {
        type: 'Person',
        email: email
    };

    // Catch-22: We need the Instance ID hash to initialize storage - but we cannot call the
    // Instance object creating instance-updater that would return that hash until after storage
    // has been initialized. To escape this contradiction we have to do the hash calculation
    // ourselves, even though the instance-updater will do the same later.
    // Trying to micro-optimize and to avoid doing the same work twice is not worth it though,
    // especially given that instance-updater doesn't do the calculation itself but it happens
    // implicitly further down the call stack when it tries to load already existing owner and
    // instance objects.
    const instanceIdHash: SHA256Hash = await ObjectHelpers.calculateIdHashOfObj({
        type: 'Instance',
        name: instanceName,
        ownerId: {
            type: 'ReferenceToId',
            id: await ObjectHelpers.calculateIdHashOfObj(OwnerId)
        }
    });

    try {
        // Throws an error if createIfMissing is falsy and the instance (and its directories)
        // does not exist
        await StorageBase.init(instanceIdHash, createIfMissing, directory);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    try {
        // Attempt to load the *latest* version, ignore "file not found"
        Instance = await StorageVersionedObjects.getObjectByIdHash(instanceIdHash, 'Instance');
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    if (Instance === null) {
        // Destructuring assignment to "Instance". The Instance object is the first one in the
        // result array - that's how "instance-updater" behaves.
        [{obj: Instance}] = (
            (await StoragePlan.createManyObjects(
                {
                    module: 'lib/instance-updater',
                    versionMapPolicy: {'*': StorageBaseCommon.VERSION_UPDATES.NONE_IF_LATEST}
                },
                instanceName,
                OwnerId
            ): any): [VersionedObjectCreation<InstanceObj>, Void<VersionedObjectCreation<PersonObj>>]
        );
    }

    // Load all registered recipes so that the instance from here on understands ONE objects of
    // those types
    await Promise.all(
        (Instance.recipe || []).map(async (ref: VersionedReferenceObj): Promise<void> =>
            ObjectRecipes.temporarilyAddRecipeToRuntime(
                await StorageUnversionedObjects.getObjectWithType(ref.hash, 'Recipe')
            )
        )
    );

    return Instance;
};

/**
 * Adds a recipe consisting of an array of objects of type RecipeRuleObj for the given type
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
 * - referenceTo: Set<OneObjectTypeNames | '*'>  // '*' means any known ONE object type
 * - isId: boolean
 * - list: 'orderedByONE'|'orderedByApp'
 * - hashLink: boolean -- object link (plain hash)
 * - idLink: boolean -- object ID link (plain hash)
 * - clobLink: boolean -- CLOB file link (plain hash)
 * - blobLink: boolean -- BLOB file link (plain hash)
 * - valueType: ValueTypeStrings ('string' | 'boolean' | 'number' | 'object')
 *
 * ### Example
 *
 * The following code adds a recipe for a ONE object type "Mailbox":
 *
 * ```
 * const ObjectRecipes = require('One/lib/object-recipes.js');
 *
 * if (!ObjectRecipes.hasRecipe('Mailbox')) {
 *     ObjectRecipes.temporarilyAddRecipeToRuntime({
 *         type: 'Recipe',
 *         name: 'Mailbox',
 *         rule: [
 *             // A SHA-256 hash pointing to an OneTest$ImapAccount object that this mailbox belongs to.
 *             // Both the account and the name are the ID attributes of this VERSIONED object,
 *             // meaning any Mailbox object with the same account and name will be a version of
 *             // the same object, varying only in the data properties not marked as "isID:true".
 *             { itemprop: 'account', isId: true, referenceTo: new Set(['Reference','Account']) },
 *             { itemprop: 'name', isId: true },
 *             // This is an IMAP protocol feature to check if the IMAP-UIDs from last time are
 *             // still valid. This 32 bit integer can be fully represented by a Javascript number.
 *             { itemprop: 'uidValidity', valueType: 'number' },
 *             // A JSON-stringified UID => Email-BLOB-hash map
 *             { itemprop: 'uidEmailBlobMap', valueType: 'object' },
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
 *   <span itemprop="uidEmailBlobMap">...[JSON]...</span>
 * </span>
 * ```
 * @param {Array.<RecipeObj>} recipes Array of {@link RecipeObj|ONE "Recipe" objects} to add to the
 * currently active instance **permanently**
 * @param {WriteStorageApi} [WriteAPI] Optional storage API object with write
 * functions, supplied when the calling code is executed from a Plan and wants the Instance
 * object update to appear in that Plan. If not present the function executes its own Plan
 * @returns {Array.<ObjectCreation>} Returns the result of creating the new Instance object
 * and the new Recipe objects
 */
module.exports.registerRecipes = async function (
    recipes: $ReadOnlyArray<RecipeObj>,
    WriteAPI?: WriteStorageApi
): Promise<Array<ObjectCreation<empty, InstanceObj | RecipeObj | PersonObj>>> {
    if (!Instance || !Instance.recipe) {
        throw new Error('Initialize instance first');
    }

    // Add the recipes (if any) to the runtime so that they are available in this runtime.
    // This will throw an error if there is a problem with a Recipe object.
    recipes
    .filter((recipe: RecipeObj) => !ObjectRecipes.hasRecipe(recipe.name))
    .forEach(ObjectRecipes.temporarilyAddRecipeToRuntime);

    // If we are given a storage write API object from a running Plan we will use its Plan
    // function instead of the global one, so that the Plan executed to update the instance
    // appears as sub-Plan in the results of the calling Plan.
    // NOTE: We have no way to detect if this is run from a Plan, this requires that the
    // programmer provides this parameter. We have to believe what we are told.
    const planFn = typeof WriteAPI === 'object' ?
        WriteAPI.createManyObjectsThroughSubPlan :
        StoragePlan.createManyObjects;

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return (
            // Flow type cast - createManyObjects() returns "any"
            (await planFn(
                {
                    module: 'lib/instance-updater',
                    versionMapPolicy: {'*': StorageBaseCommon.VERSION_UPDATES.NONE_IF_LATEST}
                },
                Instance.name,
                OwnerId,
                recipes
            ): any): Array<ObjectCreation<empty, InstanceObj | RecipeObj | PersonObj>>
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * If init() is to be called more than once close() must be called first. There can be only one
 * ONE instance in a runtime environment. This is used by mocha storage tests which do the same
 * storage-init followed by storage-deletion for each test file.
 * @returns {undefined}
 */
module.exports.close = function (): void {
    // Core recipes that must not be deleted are skipped (removeRecipeFromWorkingMemory() returns false), return
    // values (boolean, indicating recipe removal/failure) are ignored
    ObjectRecipes.getKnownTypes()
    .forEach(
        (type: OneObjectTypeNames): boolean => ObjectRecipes.removeRecipeFromWorkingMemory(type)
    );

    Instance = null;
};
