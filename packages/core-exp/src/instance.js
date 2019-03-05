// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module contains the function to initialize a ONE application instance.
 * @module
 */

import type {
    InstanceObj,
    InstanceOptionsObj,
    OneObjectTypeNames,
    PersonObj,
    RecipeObj,
    ReferenceObj,
    Void
} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';
import type {VersionedObjectResult, WriteStorageApi} from './storage.js';

import {createMessageBus} from './message-bus.js';
import {
    getKnownTypes,
    hasRecipe,
    removeRecipeFromWorkingMemory,
    temporarilyAddRecipeToRuntime
} from './object-recipes.js';
import {initStorage} from './system/storage-base.js';
import {getObjectWithType} from './storage-unversioned-objects.js';
import {getObjectByIdHash} from './storage-versioned-objects.js';
import {VERSION_UPDATES} from './storage-base-common.js';
import {createManyObjectsThroughPurePlan} from './plan.js';
import {calculateIdHashOfObj} from './util/object.js';
import {isObject} from './util/type-checks.js';

const MessageBus: MessageBusObj = createMessageBus('instance');

// GLOBAL INSTANCE VARIABLES
// Remember these Instance object properties representing the running instance.
let Instance: Void<InstanceObj>;
let OwnerId: Void<PersonObj>;

/**
 * @static
 * @returns {undefined|string} Returns the `name` property of the {@link InstanceObj|Instance
 * object} of the currently active instance, or `undefined` if the instance has not been
 * initialized yet
 */
function getInstanceName (): Void<string> {
    return Instance === undefined ? Instance : Instance.name;
}

/**
 * Load the map files used by the app. If bootstrapping fails because the bootstrap objects
 * don't exist they are silently created.
 *
 * Required files - created if they don't exist, 8 in total:
 *
 * - Person object (instance owner) incl. Object map and Plan (4)
 * - Instance object, incl. Object map and Plan (4)
 *
 * @static
 * @async
 * @param {InstanceOptionsObj} options - An object with options properties
 * @returns {Promise<InstanceObj>} Returns the Instance object
 */
async function initInstance ({
    type = 'InstanceOptions',  // eslint-disable-line no-unused-vars
    email,
    instanceName,
    createIfMissing,
    directory
}: InstanceOptionsObj): Promise<InstanceObj> {
    // Our architecture is setup so that one Javascript runtime environment can run one
    // instance. It is not possible to have two different ONE instances in the same Javascript
    // environment.
    if (Instance !== undefined) {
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
    const instanceIdHash: SHA256Hash = await calculateIdHashOfObj({
        type: 'Instance',
        name: instanceName,
        ownerId: {
            type: 'ReferenceToId',
            idHash: await calculateIdHashOfObj(OwnerId)
        }
    });

    try {
        // Throws an error if createIfMissing is falsy and the instance (and its directories)
        // does not exist
        await initStorage(instanceIdHash, createIfMissing, directory);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    try {
        // Attempt to load the *latest* version, ignore "file not found"
        ({obj: Instance} = await getObjectByIdHash(instanceIdHash, 'Instance'));
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    if (Instance === undefined) {
        // Destructuring assignment to "Instance". The Instance object is the first one in the
        // result array - that's how "instance-updater" behaves.
        [{obj: Instance}] = (
            (await createManyObjectsThroughPurePlan(
                {
                    module: '@one/instance-updater',
                    versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
                },
                instanceName,
                OwnerId
            ): any): [VersionedObjectResult<InstanceObj>, Void<VersionedObjectResult<PersonObj>>]
        );
    }

    // Load all registered recipes so that the instance from here on understands ONE objects of
    // those types
    await Promise.all(
        (Instance.recipe || []).map(async (ref: ReferenceObj): Promise<void> =>
            temporarilyAddRecipeToRuntime(
                await getObjectWithType(ref.hash, 'Recipe')
            )
        )
    );

    return Instance;
}

/**
 * Adds a recipe consisting of an array of objects of type RecipeRule for the given type
 * string. The recipe's rules are checked for the property names and the corresponding types but
 * no further: For example, if you forget "itemprop" (mandatory, a string) in a rule, or if you
 * have the wrong type of item on a rule property a TypeError is thrown. However, for "type" and
 * a rule's "itemprop" string property we only guard against HTML-breaking "<" and ">" and
 * against whitespace, and we don't check if any other recipes you refer to exist and a wide
 * range of conceivable problems.
 *
 * A recipe for a ONE object type consists of arrays of objects describing the data properties.
 * Allowed rule properties are explained in {@link RecipeRule}, short summary:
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
 * ```javascript
 * const ObjectRecipes from 'one.core/lib/object-recipes.js');
 *
 * if (!ObjectRecipes.hasRecipe('Mailbox')) {
 *     ObjectRecipes.temporarilyAddRecipeToRuntime({
 *         type: 'Recipe',
 *         name: 'Mailbox',
 *         rule: [
 *             // A SHA-256 hash pointing to an OneTest$ImapAccount object that this mailbox
 *             // belongs to. Both the account and the name are the ID attributes of this
 *             // VERSIONED object, meaning any Mailbox object with the same account and name
 *             // will be a version of the same object, varying only in the data properties not
 *             // marked as "isID:true".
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
 * <span itemscope itemtype="http://refin.io/Mailbox">
 *   <span itemprop="account">8296cf598c1af767b5287....2bd96eae03448da3066aa</span>
 *   <span itemprop="name">INBOX</span>
 *   <span itemprop="uidValidity">1455785767</span>
 *   <span itemprop="uidEmailBlobMap">...[JSON]...</span>
 * </span>
 * ```
 * @static
 * @async
 * @param {Array<RecipeObj>} recipes - Array of {@link RecipeObj|ONE "Recipe" objects} to add to
 * the currently active instance **permanently**
 * @param {WriteStorageApi} [WriteAPI] - Optional storage API object with write
 * functions, supplied when the calling code is executed from a Plan and wants the Instance
 * object update to appear in that Plan. If not present the function executes its own Plan
 * @returns {Array<ObjectCreation>} Returns the result of creating the new Instance object
 * and the new Recipe objects
 */
async function registerRecipes (
    recipes: $ReadOnlyArray<RecipeObj>,
    WriteAPI?: WriteStorageApi
): Promise<Array<VersionedObjectResult<InstanceObj | RecipeObj | PersonObj>>> {
    if (!Instance || !Instance.recipe) {
        throw new Error('Initialize instance first');
    }

    // Add the recipes (if any) to the runtime so that they are available in this runtime.
    // This will throw an error if there is a problem with a Recipe object.
    recipes
    .filter((recipe: RecipeObj) => !hasRecipe(recipe.name))
    .forEach(temporarilyAddRecipeToRuntime);

    // If we are given a storage write API object from a running Plan we will use its Plan
    // function instead of the global one, so that the Plan executed to update the instance
    // appears as sub-Plan in the results of the calling Plan.
    // NOTE: We have no way to detect if this is run from a Plan, this requires that the
    // programmer provides this parameter. We have to believe what we are told.
    const planFn = isObject(WriteAPI) ?
        WriteAPI.createManyObjectsThroughPureSubPlan :
        createManyObjectsThroughPurePlan;

    try {
        // The "await" enables the try/catch for this promise.
        return (
            // Flow type cast - createManyObjects() returns "any"
            await planFn(
                {
                    module: '@one/instance-updater',
                    versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
                },
                Instance.name,
                OwnerId,
                recipes
            ): Array<VersionedObjectResult<InstanceObj | RecipeObj | PersonObj>>
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * If initInstance() is to be called more than once close() must be called first. There can be
 * only one ONE instance in a runtime environment. This is used by mocha storage tests which do
 * the same storage-init followed by storage-deletion for each test file.
 * @static
 * @returns {undefined}
 */
function closeInstance (): void {
    // Core recipes that must not be deleted are skipped (removeRecipeFromWorkingMemory() returns
    // false), return values (boolean, indicating recipe removal/failure) are ignored
    getKnownTypes()
    .forEach(
        (type: OneObjectTypeNames): boolean => removeRecipeFromWorkingMemory(type)
    );

    Instance = undefined;
}

export {getInstanceName, initInstance, registerRecipes, closeInstance};
