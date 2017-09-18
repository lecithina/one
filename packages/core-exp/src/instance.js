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
    PersonObj,
    RecipeObj,
    SHA256Hash,
    UnversionedReferenceObj
} from './object-recipes';
import type {UnversionedObjectCreationResult} from './storage';

const MessageBus = require('./message-bus.js').create('instance');
const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StoragePlan = require('./storage-plan.js');
const ObjectHelpers = require('./object-helpers.js');

// The Instance object representing the running instance. There can be only one.
let Instance: InstanceObj;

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
 * @property {string} [options.directory] For filesystem based storage (node.js) the directory
 * where this ONE instances can store and read its objects. On browsers the name of the IndexedDB
 * database, if this is not set a default of "OneDB" is used. This option is unused on mobile
 * (react-native).
 * @returns {Promise.<InstanceObj>} Returns the Instance object
 */
module.exports.init = async function (
    options: {
        email: string,
        instanceName: string,
        directory?: string
    }
): Promise<InstanceObj> {
    MessageBus.send('log', `Initializing ${options.instanceName}`);

    // Used as ID-object to find or reference an existing Person object - or, if none exists,
    // the same object is used to create a minimal Person object.
    const ownerObj: PersonObj = {
        type: 'Person',
        email: options.email
    };

    // The hash of the ID object for the given user is needed for the Instance ID object (see
    // object-recipes.js for what data is needed for a given ONE object).
    const ownerIdHash: SHA256Hash = ObjectHelpers.calculateIdHashOfObj(ownerObj);

    // Used as ID-object to find or reference an existing Instance object - or, if none exists,
    // the same object is used to create a minimal Instance object.
    const instanceObj: InstanceObj = {
        type: 'Instance',
        name: options.instanceName,
        ownerId: {
            type: 'Reference',
            id: ownerIdHash
        }
    };

    try {
        await StorageBase.init(options.directory);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    try {
        Instance = await StorageVersionedObjects.getObjectByIdObj(instanceObj);
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            // NOTE: If those objects already exist nothing will be written.
            [, {obj: Instance}] = await StoragePlan.createManyObjects(
                {
                    module: 'lib/identity',
                    versionMapPolicy: {'*': StorageBaseCommon.VERSION_UPDATES.NONE}
                },
                ownerObj,
                instanceObj
            );
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    // These array properties are undefined if there were no values stored, because the
    // microdata format of ONE objects simply leaves out empty properties. Set them to an empty
    // array so that we don't have to check each time we access the property, for example when
    // adding a recipe or a new module.

    if (!Array.isArray(Instance.recipe)) {
        Instance.recipe = [];
    }

    if (!Array.isArray(Instance.module)) {
        Instance.module = [];
    }

    // Load all registered recipes so that the instance from here on understands ONE objects of
    // those types
    await Promise.all(
        Instance.recipe.map(async (ref: UnversionedReferenceObj) =>
            ObjectRecipes.addRecipe(
                await StorageUnversionedObjects.getObjectWithType(ref.hash, 'Recipe')
            )
        )
    );

    MessageBus.send('storage-ready');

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
 * - includedType: Set<OneObjectTypeNames | '*'>  // '*' means any known ONE object type
 * - isId: boolean
 * - multiple: boolean
 * - hashLink: boolean -- object link (plain hash)
 * - idLink: boolean -- object ID link (plain hash)
 * - clobLink: boolean -- CLOB file link (plain hash)
 * - blobLink: boolean -- BLOB file link (plain hash)
 * - sequenceMatters: boolean
 * - jsType: JsTypeStrings ('string' | 'boolean' | 'number' | 'object')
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
 *             // A SHA-256 hash pointing to a IMAP-UID => Email-BLOB map object to remember the
 *             // IMAP server's UID for each email that we retrieved to avoid double-retrieval
 *             // on each sync with the IMAP server
 *             { itemprop: 'uidEmailBlobMap', includedType: new Set(['Reference','KeyValueMap']) },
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
 *   <span itemprop="uidEmailBlobMap">bc599098ea1c35189....760d66e699c1a664e4eab75c701a</span>
 * </span>
 * ```
 * @param {RecipeObj} recipe A {@link RecipeObj|ONE "Recipe" object} with rules
 * @returns {UnversionedObjectCreationResult} Returns nothing, but if a type with the given name
 * already exists it throws an error, also if the given recipe does not pass a few basic tests
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
module.exports.registerRecipe = async function (
    recipe: RecipeObj
): Promise<UnversionedObjectCreationResult<RecipeObj>> {
    if (!Instance || !Instance.recipe) {
        throw new Error('Initialize instance first');
    }

    // Flow: Needs const reference to the recipes array because it assumes the reference can
    // change, since an async function is called in between the variable check and variable use
    const recipes: Array<UnversionedReferenceObj> = Instance.recipe;

    // Adds it to the current runtime - AND also performs sanity checks that throw an error if
    // the given recipe has errors
    ObjectRecipes.addRecipe(recipe);

    const result: UnversionedObjectCreationResult<RecipeObj> = await StorageUnversionedObjects.storeUnversionedObject(
        recipe
    );

    recipes.push({
        type: 'Reference',
        hash: result.objHash
    });

    await StoragePlan.createSingleObject(
        {
            module: 'lib/identity',
            versionMapPolicy: {'*': StorageBaseCommon.VERSION_UPDATES.NONE}
        },
        Instance
    );

    MessageBus.send(
        'log', `Permanently registered recipe for "${recipe.name}" with instance ${Instance.name}`
    );

    return result;
};
