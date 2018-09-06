// @flow
'use strict';

/**
 * Provides Flow types for all core ONE object types
 *
 * Provides an API to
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

import type {
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    RecipeObj,
    RecipeRuleObj,
    ValueTypeStrings
} from './core-types.js';
import type {Void} from './type-checks.js';

const CoreTypes = require('./core-types.js');
const MessageBus = require('./message-bus.js').create('object-recipes');
const TypeChecks = require('./type-checks.js');

const RECIPES = CoreTypes.RECIPES;

/**
 * In addition to ONE object type names declared in recipes we have one type with the meaning of
 * "everything binary". For example, it is used during Chum synchronization to inform a
 * remote instance about the type behind a hash to select the right method (binary websocket stream
 * transfer) to obtain the file. We define it as a string constant in one place to be sure there
 * is only one such string in the code and only one place to change it.
 * @type {'BINARY'}
 */
module.exports.BINARY = 'BINARY';

/**
 * In addition to ONE object type names declared in recipes we have one type with the meaning of
 * "everything UTF-8 but not a ONE object". For example, it is used during Chum synchronization to
 * inform a remote instance about the type behind a hash to select the right method (utf-8 based
 * websocket stream transfer) to obtain the file. We define it as a string constant in one place
 * to be sure there is only one such string in the code and only one place to change it.
 * @type {'UTF8'}
 */
module.exports.UTF8 = 'UTF8';

/**
 * The allowed values for {@link RecipeRuleObj|RecipeRule's} property `list` for list properties
 * (i.e. more than one value for the given `itemprop`). Leave the property undefined if the
 * value is not a list but a single value.
 *
 * Background/reason: The same elements but a different order will produce a different SHA-256
 * hash of the content! Here is when you tell one that this is what is intended or not.
 *
 * - `ORDERED_BY_ONE`: When converting an array of values to microdata the result will be
 * alphabetically ordered to impose a reproducible order, in order to guarantee that the same
 * unordered "bag" of data produces the exact same microdata and the exact same SHA-256 hash.
 * This means that an array of the exact same elements in different order is going to lead to a
 * microdata representation that is always the same. IT also means that when reading the ONE
 * object back from storage the order will be whatever the alphabetical sorting of the microdata
 * elements produced, which may be different from the original order when the data was saved.
 *
 * - `ORDERED_BY_APP`: When converting the array of values the order is left as-is. This means
 * that an array of the exact same elements in different order is going to lead to a microdata
 * representation that is different, which leads to a different SHA-256 hash.
 *
 * @type {Object}
 * @property {'orderedByONE'} ORDERED_BY_ONE A string constant for arrays of values without a
 * guaranteed order which will be sorted by ONE when converting to the microdata representation.
 * Use this when the list is a **bag of values** and its order does not matter, so that the
 * exact same data in a different order still is the same data.
 * @property {'orderedByApp'} ORDERED_BY_APP A string constant for arrays of values with an
 * order controlled and guaranteed by the application. Use this when the list has is ordered in
 * a way that matters to the application, so that the exact same data but in a different order
 * is different data.
 */
module.exports.LIST_OPTIONS = {
    ORDERED_BY_ONE: CoreTypes.ORDERED_BY_ONE,
    ORDERED_BY_APP: CoreTypes.ORDERED_BY_APP
};

const LIST_OPTIONS_VALUES: Set<string> = new Set(
    ((Object.values(module.exports.LIST_OPTIONS): any): Array<string>)
);

module.exports.LIST_OPTIONS_VALUES = LIST_OPTIONS_VALUES;

// Make a note of which recipes belong to the core of ONE. Those are not allowed to be deleted.
const CORE_TYPES: Set<string> = new Set(RECIPES.keys());

// This Set object is created when this module is loaded and contains the "type" strings of all
// recipes that have at least one ID property, which shows that it is a recipe for a versioned
// object.
const VERSIONED_OBJECTS: Set<string> = new Set();

// Note: "isId:true" is only allowed in top level rules, so we can ignore nested rules
for (const [type, recipe]: [string, RecipeObj] of RECIPES.entries()) {
    if (recipe.rule.some((rule: RecipeRuleObj): boolean | void => rule.isId)) {
        VERSIONED_OBJECTS.add(type);
    }
}

// Create an extra variable with a Flow type annotation because if we simply put the Set
// directly on module.exports.JS_TYPE_STRINGS (below) Flow complains about a "missing annotation".
const JS_TYPE_STRINGS: Set<ValueTypeStrings> = new Set([
    'string', 'boolean', 'number', 'regexp', 'object', 'function'
]);

/**
 * The Javascript types supported in ONE object values. These type strings are used in ONE object
 * recipes to describe values. ONE automatically converts from and to these values when writing
 * or reading a ONE object microdata representation.
 * Set object containing the values "string" | "boolean" | "number" | "object" | "function"
 * @global
 * @type {Set.<ValueTypeStrings>}
 */
module.exports.JS_TYPE_STRINGS = JS_TYPE_STRINGS;

/**
 * Check if we have a recipe *in memory* for the given type string. The recipe must have been
 * registered with the instance and loaded into memory, the function does not check for
 * {@link RecipeObj|Recipe objects} in storage.
 * @param {string} type Any string
 * @returns {boolean} Returns true if the given string is the name of a type that we have a
 * recipe consisting of an array of rules for.
 */
module.exports.hasRecipe = function (type: string): boolean {
    return RECIPES.has(type);
};

/**
 * Returns the {@link RecipeObj} object describing how a ONE object of the given type looks like.
 *
 * ### Example
 *
 * See {@link module:object-recipes.temporarilyAddRecipeToRuntime|temporarilyAddRecipeToRuntime}
 * for an example of a definition of a versioned ONE object. Using that example of a `Mailbox`
 * object the following code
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
 *             valueType: 'object'
 *         }
 *     ]
 * }
 * ```
 * @param {OneObjectTypeNames|string} type The name of a ONE object type for which we have a recipe
 * @returns {RecipeObj} returns a Recipe object describing the ONE object type
 * @throws {TypeError} If the given type is unknown
 */
module.exports.getRecipe = function getRecipe (type: string): RecipeObj {
    const recipe: Void<RecipeObj> = RECIPES.get(type);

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
 * Add a recipe to working memory. The "Recipe" object may or may not exist in storage.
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
 * - referenceTo: Set<OneObjectTypeNames | '*'>  // '*' means any known ONE object type
 * - isId: boolean
 * - list: undefined|'orderedByONE'|'orderedByApp'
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
 *             { itemprop: 'account', isId: true, referenceTo: new Set(['Account']) },
 *             { itemprop: 'name', isId: true },
 *             // This is an IMAP protocol feature to check if the IMAP-UIDs from last time are
 *             // still valid. This 32 bit integer can be fully represented by a Javascript number.
 *             { itemprop: 'uidValidity', valueType: 'number' },
 *             // A JSON-stringified UID => OneTest$Email-BLOB-hash map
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
 *   <span itemprop="uidEmailBlobMap">...[JSON]....</span>
 * </span>
 * ```
 * @param {RecipeObj} uncheckedRecipe (Hopefully) a {@link RecipeObj|ONE "Recipe" object}
 * @returns {undefined} Returns nothing, but if a type with the given name already exists it
 * throws an error, also if the given recipe does not pass a few basic tests
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
module.exports.temporarilyAddRecipeToRuntime = function (uncheckedRecipe: RecipeObj): void {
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
module.exports.removeRecipeFromWorkingMemory = function (type: string): boolean {
    if (CORE_TYPES.has(type)) {
        return false;
    }

    return RECIPES.delete(type);
};

/**
 * Any ONE object with a recipe where any one rule is for a property where `isId: true` is a
 * *versioned object* with an idHash common to all versions, a version map (stored using
 * the idHash) pointing to all versions.
 *
 * ### Example
 *
 * See {@link module:object-recipes.temporarilyAddRecipeToRuntime|temporarilyAddRecipeToRuntime}
 * for an example of a definition of a versioned ONE object. Using that example of a `Mailbox`
 * object the following call would return `true` and the output would be `"Mailbox" is a
 * versioned type`:
 * ```
 * if (ObjectRecipes.isVersionedObjectType('Mailbox')) {
 *     console.log('"Mailbox" is a versioned type');
 * }
 * ```
 *
 * @param {string} type A ONE object type string (or any string really)
 * @returns {boolean} True if the given type is the type name of a versioned ONE object, false
 * otherwise.
 * @throws {TypeError} If the given type is unknown
 */
module.exports.isVersionedObjectType = function (type: string): boolean {
    // First make sure the type is actually known at all.
    if (RECIPES.has(type)) {
        return VERSIONED_OBJECTS.has(type);
    }

    throw new TypeError(`Type "${type}" not found in recipes`);
};

/**
 * A dynamic type check which is also accepted by Flow to turn a `string` into a
 * {@link OneVersionedObjectTypeNames}.
 * @param {string} type A ONE object type string (or any string really)
 * @returns {OneVersionedObjectTypeNames} Returns the input string but now typed as
 * {@link OneVersionedObjectTypeNames}
 * @throws {TypeError} If the given type is unknown
 */
module.exports.ensureVersionedObjectTypeName = function (type: string): OneVersionedObjectTypeNames {
    if (VERSIONED_OBJECTS.has(type)) {
        return ((type: any): OneVersionedObjectTypeNames);
    }

    throw new TypeError(`Type "${type}" is not a versioned object type`);
};

/**
 * Get an array with all types known to the currently running instance. This checks memory, not
 * persistent storage, so only types actually loaded are found. Since all types registered with
 * an instance are automatically loaded this should match the registered types.
 * @returns {Array.<OneObjectTypeNames>} Returns an array of names of currently known (registered)
 * ONE object types.
 */
module.exports.getKnownTypes = function (): Array<OneObjectTypeNames> {
    // For Flow: In general we use "string" for the keys because otherwise things like asking if
    // some string we got from storage is a valid object type string would already leads to Flow
    // errors. However, here we want to be specific, so we apply a type-cast.
    return ((Array.from(RECIPES.keys()): any): Array<OneObjectTypeNames>);
};

const recipeRuleObj: Void<RecipeObj> = RECIPES.get('RecipeRule');

// This check is for Flow. We (humans) know we hard-coded that recipe in core-types.js
if (!recipeRuleObj) {
    throw new Error('No "RecipeRule" recipe');
}

// Flow issue https://github.com/facebook/flow/issues/6428
// Indirect assignment to exports via helper variable as workaround
const KNOWN_RULE_PROPERTIES: Set<string> = new Set([
    'type',
    ...recipeRuleObj.rule.map((o: RecipeRuleObj): string => o.itemprop)
]);

/**
 * Used in module type-checks to check correctness of {@link RecipeRuleObj|RecipeRule} objects
 * describing properties of ONE objects. This is a Set object with the names of all properties a
 * ONE object recipe rule can have.
 * @type {Set.<string>}
 */
module.exports.KNOWN_RULE_PROPERTIES = KNOWN_RULE_PROPERTIES;
