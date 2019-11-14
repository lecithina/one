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

/**
 * @global
 * @typedef {object} InstanceOptions
 * @property {string} email - The email address of the user owning this ONE application
 * instance
 * @property {string} secret - A secret used to authenticate the given email ID
 * @property {string} instanceName - A name given to the instance by the user
 * @property {boolean} [wipeStorage] - If `true` **all files in storage will be deleted** when
 * the instance is initialized. All files means *every single file*. Storage is wiped clean.
 * @property {string} [directory] - For filesystem based storage (node.js) the directory
 * where this ONE instances can store and read its objects. On browsers the name of the
 * IndexedDB database, if this is not set a default of "OneDB" is used. This option is
 * unused on mobile (react-native).
 * @property {number} [nHashCharsForSubDirs] - In "object" storage, the first `n` characters of o
 * files name - a hexadecimal SHA-256 hash string - are used to locate the file in a
 * subdirectory of that name. For example, if a file name (hash) starts with "0fe123...." and
 * n=2, then the file will be located not in directory `objects/` but in directory
 * `objects/0f/`. This hierarchical storage option is only offered on *some* platforms. When
 * this option has a number higher than 0 on a platform that does not support it an error is thrown.
 * @property {Recipe[]} [recipes] - An optional array of {@link Recipe} ONE objects
 * @property {Map<OneObjectTypeNames,null|Set<string>>} [enabledReverseMapTypes] - A Map
 * object with ONE object type names as keys and an array of "itemprop" properties from the
 * recipe for that particular ONE object type for which  reverse maps should be written. For all
 * other types and/or properties not mentioned in this Map reverse map entries are not created.
 */
export interface InstanceOptions {
    email: string;
    secret: string;
    instanceName: string;
    wipeStorage?: boolean;
    directory?: string;
    nHashCharsForSubDirs?: number;
    recipes?: ReadonlyArray<Recipe>;
    enabledReverseMapTypes?: Map<OneObjectTypeNames, null | Set<string>>;
}

import {Instance, OneObjectTypeNames, Person, PersonId, Recipe} from '@OneCoreTypes';
import {createError} from './errors';
import {createMessageBus} from './message-bus';
import {
    addRecipeToRuntime,
    getKnownTypes,
    hasRecipe,
    removeRecipeFromRuntime
} from './object-recipes';
import {createSingleObjectThroughPurePlan, PlanReturnTypeSingle} from './plan';
import {WriteStorageApi} from './storage';
import {VERSION_UPDATES} from './storage-base-common';
import {addEnabledRvMapType, clearRvMapTypes} from './storage-references-handler';
import {getObjectWithType} from './storage-unversioned-objects';
import {getObjectByIdHash} from './storage-versioned-objects';
import {initStorage} from './system/storage-base';
import {calculateIdHashOfObj} from './util/object';
import {isObject} from './util/type-checks';

const MessageBus = createMessageBus('instance');

// GLOBAL INSTANCE VARIABLES
// Remember these Instance object properties representing the running instance.
let INSTANCE: undefined | Instance;
let OWNER: undefined | Person | PersonId;

/**
 * @static
 * @returns {string|undefined} Returns the `name` property of the
 * {@link INSTANCE|INSTANCE object} of the currently active instance, or `undefined` if the
 * instance has not been initialized yet
 */
export function getInstanceName(): void | string {
    return INSTANCE === undefined ? INSTANCE : INSTANCE.name;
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
 * @param {InstanceOptions} options - A mandatory object with options properties
 * @returns {Promise<INSTANCE>} Returns the Instance object
 */
export async function initInstance({
    email,
    secret,
    instanceName,
    wipeStorage = false,
    directory,
    nHashCharsForSubDirs = 0,
    recipes = [],
    enabledReverseMapTypes = new Map()
}: InstanceOptions): Promise<Instance> {
    // Our architecture is set up so that one Javascript runtime environment can run one
    // instance. It is not possible to have two different ONE instances in the same Javascript
    // environment. Each instance has its own storage space.
    if (INSTANCE !== undefined) {
        throw createError('IN-INIT1', {iName: INSTANCE.name});
    }

    MessageBus.send('log', `Initializing ${instanceName}`);

    // GLOBAL (in this module)
    OWNER = {
        type: 'Person',
        email
    } as const;

    // Catch-22: We need the Instance ID hash to initialize storage - but we cannot call the
    // Instance object creating instance-updater that would return that hash until after storage
    // has been initialized. To escape this contradiction we have to do the hash calculation
    // ourselves, even though the instance-updater will do the same later.
    // Trying to micro-optimize and to avoid doing the same work twice is not worth it though,
    // especially given that instance-updater doesn't do the calculation itself but it happens
    // implicitly further down the call stack when it tries to load already existing owner and
    // instance objects.
    const instanceIdHash = await calculateIdHashOfObj({
        type: 'Instance',
        name: instanceName,
        owner: await calculateIdHashOfObj(OWNER)
    });

    await initStorage(instanceIdHash, wipeStorage, directory, nHashCharsForSubDirs);

    try {
        ({obj: INSTANCE} = await getObjectByIdHash(instanceIdHash, 'Instance'));
    } catch (err) {
        if (err.name !== 'FileNotFoundError') {
            throw err;
        }

        // Destructuring assignment to "Instance". The VersionedObjectCreation<Instance> object
        // is the first one in the result array - that's how "instance-updater" behaves.
        ({obj: INSTANCE} = await createSingleObjectThroughPurePlan(
            {
                module: '@one/instance-updater',
                versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
            },
            instanceName,
            OWNER,
            recipes,
            [], // Modules left empty because we cannot create the code CLOBs yet
            enabledReverseMapTypes
        ));
    }

    INSTANCE.enabledReverseMapTypes.forEach((props, type) => addEnabledRvMapType(type, props));

    // Load all registered recipes so that the instance from here on understands ONE objects of
    // those types
    // Add the recipes (if any) to the runtime so that they are available in this runtime.
    // This will throw an error if there is a problem with a Recipe object.
    (await Promise.all((INSTANCE.recipe || []).map(hash => getObjectWithType(hash, 'Recipe'))))
        .filter(recipe => !hasRecipe(recipe.name))
        .map(recipe => addRecipeToRuntime(recipe));

    return INSTANCE;
}

/**
 * Adds a recipe consisting of an array of objects of type RecipeRule for the given type
 * string. The recipe's rules are checked for the property names and the corresponding types but
 * no further: For example, if you forget "itemprop" (mandatory, a string) in a rule, or if you
 * have the wrong type of item on a rule property a Error is thrown. However, for "type" and
 * a rule's "itemprop" string property we only guard against HTML-breaking "<" and ">" and
 * against whitespace, and we don't check if any other recipes you refer to exist and a wide
 * range of conceivable problems.
 *
 * A recipe for a ONE object type consists of arrays of objects describing the data properties.
 * Allowed rule properties are explained in {@link RecipeRule}:
 *
 * ### Example
 *
 * The following code adds a recipe for a ONE object type "Mailbox":
 *
 * ```javascript
 * import * as ObjectRecipes from 'one.core/lib/object-recipes';
 *
 * if (!ObjectRecipes.hasRecipe('Mailbox')) {
 *     ObjectRecipes.addRecipeToRuntime({
 *         type: 'Recipe',
 *         name: 'Mailbox',
 *         rule: [
 *             // A SHA-256 hash pointing to an OneTest$ImapAccount object that this mailbox
 *             // belongs to. Both the account and the name are the ID attributes of this
 *             // VERSIONED object, meaning any Mailbox object with the same account and name
 *             // will be a version of the same object, varying only in the data properties not
 *             // marked as "isID:true".
 *             { itemprop: 'account', isId: true, referenceToObj: new Set(['Reference','Account'])
 * },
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
 * @param {Recipe[]} recipes - Array of {@link Recipe|ONE "Recipe" objects} to add to
 * the currently active instance **permanently**
 * @param {WriteStorageApi} [WriteAPI] - Optional storage API object with write
 * functions, supplied when the calling code is executed from a Plan and wants the Instance
 * object update to appear in that Plan. If not present the function executes its own Plan
 * @returns {ObjectCreation[]} Returns the result of creating the new Instance object
 * and the new Recipe objects
 */
export async function registerRecipes(
    recipes: Recipe[],
    WriteAPI?: WriteStorageApi
): Promise<PlanReturnTypeSingle<'@one/instance-updater'>> {
    if (!INSTANCE || !INSTANCE.recipe) {
        throw createError('IN-RRCP1');
    }

    // Add the recipes (if any) to the runtime so that they are available in this runtime.
    // This will throw an error if there is a problem with a Recipe object.
    recipes.filter(recipe => !hasRecipe(recipe.name)).forEach(addRecipeToRuntime);

    // If we are given a storage write API object from a running Plan we will use its Plan
    // function instead of the global one, so that the Plan executed to update the instance
    // appears as sub-Plan in the results of the calling Plan.
    // NOTE: We have no way to detect if this is run from a Plan, this requires that the
    // programmer provides this parameter. We have to believe what we are told.
    const planFn = isObject(WriteAPI)
        ? WriteAPI.createManyObjectsThroughPureSubPlan
        : createSingleObjectThroughPurePlan;

    return await planFn(
        {
            module: '@one/instance-updater',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE_IF_LATEST}
        },
        INSTANCE.name,
        OWNER,
        recipes
    );
}

/**
 * If initInstance() is to be called more than once close() must be called first. There can be
 * only one ONE instance in a runtime environment. This is used by mocha storage tests which do
 * the same storage-init followed by storage-deletion for each test file.
 * @static
 * @returns {undefined}
 */
export function closeInstance(): void {
    // Core recipes that must not be deleted are skipped (removeRecipeFromRuntime() returns
    // false), return values (boolean, indicating recipe removal/failure) are ignored
    getKnownTypes().forEach(type => removeRecipeFromRuntime(type));
    INSTANCE = undefined;
    clearRvMapTypes();
}
