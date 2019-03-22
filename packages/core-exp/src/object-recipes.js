// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Provides Flow types for all core ONE object types. Also see
 * module {@link module:core-types|core-types}.
 *
 * Provides an API to
 *
 * - check if a type string has a recipe
 * - get a recipe for a type string
 * - add your own recipes
 * - check if a type string is a versioned object
 *
 * @module
 */

import type {
    OneObjectTypeNames,
    OneVersionedObjectTypeNames,
    RecipeObj,
    RecipeRule,
    Void
} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';

import {CORE_RECIPES} from './core-types.js';
import {createMessageBus} from './message-bus.js';
import {findAllLinkedRules} from './util/recipe-find-linked-rules.js';
import {ensureRecipeObj} from './util/type-checks.js';

const MessageBus: MessageBusObj = createMessageBus('object-recipes');

/**
 * In addition to ONE object type names declared in recipes we have one type with the meaning of
 * "everything binary". For example, it is used during Chum synchronization to inform a
 * remote instance about the type behind a hash to select the right method (binary websocket stream
 * transfer) to obtain the file. We define it as a string constant in one place to be sure there
 * is only one such string in the code and only one place to change it.
 * @static
 * @type {'BINARY'}
 */
export const BINARY = 'BINARY';

/**
 * In addition to ONE object type names declared in recipes we have one type with the meaning of
 * "everything UTF-8 but not a ONE object". For example, it is used during Chum synchronization to
 * inform a remote instance about the type behind a hash to select the right method (utf-8 based
 * websocket stream transfer) to obtain the file. We define it as a string constant in one place
 * to be sure there is only one such string in the code and only one place to change it.
 * @static
 * @type {'UTF8'}
 */
export const UTF8 = 'UTF8';

/**
 * The storage for all recipes known to the runtime.
 * Key: ONE object type name strings
 * Value: The ONE Recipe object with its array of rules
 * @private
 * @type {Map<string,RecipeObj>}
 */
const recipes: Map<string, RecipeObj> = new Map();

/**
 * This map is filled whenever new recipes are added to the runtime and is used to quickly
 * resolve rule inheritance. When a new recipe is added it is scanned for named rule links (only
 * possible within the same recipe). Any links are added to this map.
 * Key: Link-source RecipeRule object (pointer) with a "inheritFromNamedRule" property
 * Value: Link-target RecipeRule object  (pointer) of the target RecipeRule
 *
 * NOTE: Since keys are object pointers we can simply put in ALL rule objects regardless of
 * which recipe they belong to, since uniqueness is assured. That means we don't need to know
 * the recipe name (ONE object type) or the Recipe object.
 * THIS WORKS because any piece of ONE code that obtains a rule does so by querying only one
 * data structure, the "recipes" Map in this module. As long as no new object is created there
 * will be one unique RecipeRule Javascript object for every single rule.
 * @private
 * @type {Map<RecipeRule,RecipeRule>}
 */
const namedRulesMap: Map<RecipeRule, RecipeRule> = new Map();

/**
 * Make a note of which recipes belong to the core of ONE. Those are not allowed to be removed
 * from the runtime.
 * @private
 * @type {Set<string>}
 */
const coreTypes: Set<string> = new Set();

/**
 * This Set contains the "type" strings of all recipes that have at least one ID property, which
 * shows that it is a recipe for a versioned object.
 * @private
 * @type {Set<string>}
 */
const versioneObjects: Set<string> = new Set();

/**
 * Check if we have a recipe *in memory* for the given type string. The recipe must have been
 * registered with the instance and loaded into memory, the function does not check for
 * {@link RecipeObj|Recipe objects} in storage.
 * @static
 * @param {string} type - Any string
 * @returns {boolean} Returns true if the given string is the name of a type that we have a
 * recipe consisting of an array of rules for.
 */
export function hasRecipe (type: string): boolean {
    return recipes.has(type);
}

/**
 * Convenience function mostly for Flow: Turns a generic "string" into a "OneObjectTypeNames".
 * Check if we have a recipe *in memory* for the given type string. The recipe must have been
 * registered with the instance and loaded into memory, the function does not check for
 * {@link RecipeObj|Recipe objects} in storage. If we have the recipe the function returns the
 * string, but now tagged as "OneObjectTypeNames" instead of as generic "string".
 * @static
 * @param {string} type - Any string
 * @returns {OneObjectTypeNames} Returns the given type string if the given string is the name of a
 * type that we have a recipe consisting of an array of rules for.
 * @throws {Error} Throws an error if the given type string is not a recipe we know about
 */
export function ensureRecipe (type: string): OneObjectTypeNames {
    if (recipes.has(type)) {
        return ((type: any): OneObjectTypeNames);
    }

    throw new Error(`Type "${type}" not found in recipes`);
}

/**
 * Returns the {@link RecipeObj} object describing how a ONE object of the given type looks like.
 *
 * ### Example
 *
 * See {@link module:object-recipes.addRecipeToRuntime|addRecipeToRuntime}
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
 *            itemprop: 'account',
 *            isId: true
 *         },
 *         {
 *             itemprop: 'name',
 *             isId: true
 *         },
 *         {
 *             itemprop: 'uidEmailBlobMap',
 *             valueType: 'object'
 *         }
 *     ]
 * }
 * ```
 * @static
 * @param {OneObjectTypeNames|string} type - The name of a ONE object type for which we have a
 *     recipe
 * @returns {RecipeObj} returns a Recipe object describing the ONE object type
 * @throws {TypeError} If the given type is unknown
 */
export function getRecipe (type: string): RecipeObj {
    const recipe: Void<RecipeObj> = recipes.get(type);

    // If we have a recipe for such a type we accept it. We check the string against RECIPES as
    // a more complete test: The type string can be anything at this point given how we still
    // have to look for the two characters ">
    if (recipe) {
        return recipe;
    }

    throw new TypeError(`Type "${type}" not found in recipes`);
}

/**
 * Add a recipe to working memory. The "Recipe" object may or may not exist in storage.
 *
 * A recipe consists of an array of objects of type RecipeRule for the given type ("name")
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
 * ```javascript
 * const ObjectRecipes from 'one.core/lib/object-recipes.js');
 *
 * if (!ObjectRecipes.hasRecipe('Mailbox')) {
 *     ObjectRecipes.addRecipeToRuntime({
 *         type: 'Recipe',
 *         name: 'Mailbox',
 *         rule: [
 *             // SHA-256 hash pointing to OneTest$ImapAccount object that mailbox belongs to.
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
 * <span itemscope itemtype="http://refin.io/Mailbox">
 *   <span itemprop="account">8296cf598c1af767b5287....2bd96eae03448da3066aa</span>
 *   <span itemprop="name">INBOX</span>
 *   <span itemprop="uidValidity">1455785767</span>
 *   <span itemprop="uidEmailBlobMap">...[JSON]....</span>
 * </span>
 * ```
 * @static
 * @param {RecipeObj} uncheckedRecipe - (Hopefully) a {@link RecipeObj|ONE "Recipe" object}
 * @returns {undefined} Returns nothing, but if a type with the given name already exists it
 * throws an error, also if the given recipe does not pass a few basic tests
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
export function addRecipeToRuntime (uncheckedRecipe: $ReadOnly<RecipeObj>): void {
    // Throws a TypeError if it is not a valid Recipe object
    const recipe: RecipeObj = ensureRecipeObj(uncheckedRecipe);

    // We could ignore this because it has no immediate effect, but code that avoids it usually
    // is noticeable better - cleaner, more logical, easier to maintain.
    if (recipes.has(recipe.name)) {
        throw new Error(`A recipe for type "${recipe.name}" already exists`);
    }

    // "isId:true" is only allowed in top level rules, so we don't have to recurse into nested
    // object rules and only have to examine the top level in this loop.
    if (recipe.rule.some((rule: RecipeRule): boolean | void => rule.isId)) {
        versioneObjects.add(recipe.name);
    }

    const links: Map<RecipeRule, RecipeRule> = findAllLinkedRules(recipe.rule);

    for (const [target, source]: [RecipeRule, RecipeRule] of links) {
        namedRulesMap.set(
            target,
            Object.assign(
                (({}: any): RecipeRule),  // Will be this type after the assigment
                target,
                source,
                {inheritFromNamedRule: undefined}
            )
        );
    }

    recipes.set(recipe.name, recipe);

    MessageBus.send('log', `Added recipe for "${recipe.name}" to the runtime environment`);
}

/**
 * Remove a recipe from memory. ONE core types are not removable.
 * @static
 * @param {string} type - ONE object type name of the recipe
 * @returns {boolean} Returns true if the recipe existed and has been removed, or false if the
 * recipe does not exist or if it is a core type that must not be removed.
 */
export function removeRecipeFromRuntime (type: string): boolean {
    if (coreTypes.has(type)) {
        return false;
    }

    return recipes.delete(type);
}

/**
 * Any ONE object with a recipe where any one rule is for a property where `isId: true` is a
 * *versioned object* with an idHash common to all versions, a version map (stored using
 * the idHash) pointing to all versions.
 *
 * ### Example
 *
 * See {@link module:object-recipes.addRecipeToRuntime|addRecipeToRuntime}
 * for an example of a definition of a versioned ONE object. Using that example of a `Mailbox`
 * object the following call would return `true` and the output would be `"Mailbox" is a
 * versioned type`:
 * ```
 * if (ObjectRecipes.isVersionedObjectType('Mailbox')) {
 *     console.log('"Mailbox" is a versioned type');
 * }
 * ```
 * @static
 * @param {string} type - A ONE object type string (or any string really)
 * @returns {boolean} True if the given type is the type name of a versioned ONE object, false
 * otherwise.
 * @throws {TypeError} If the given type is unknown
 */
export function isVersionedObjectType (type: string): boolean {
    // ADDITIONAL CHECK: First make sure the type is actually known at all
    if (recipes.has(type)) {
        return versioneObjects.has(type);
    }

    throw new TypeError(`Type "${type}" not found in recipes`);
}

/**
 * A dynamic type check which is also accepted by Flow to turn a `string` into a
 * {@link OneVersionedObjectTypeNames}.
 * @static
 * @param {string} type - A ONE object type string (or any string really)
 * @returns {OneVersionedObjectTypeNames} Returns the input string but now typed as
 * {@link OneVersionedObjectTypeNames}
 * @throws {TypeError} If the given type is unknown
 */
export function ensureVersionedObjectTypeName (type: string): OneVersionedObjectTypeNames {
    if (versioneObjects.has(type)) {
        return ((type: any): OneVersionedObjectTypeNames);
    }

    throw new TypeError(`Type "${type}" is not a versioned object type`);
}

/**
 * Get an array with all types known to the currently running instance. This checks memory, not
 * persistent storage, so only types actually loaded are found. Since all types registered with
 * an instance are automatically loaded this should match the registered types.
 * @static
 * @returns {Array<OneObjectTypeNames>} Returns an array of names of currently known (registered)
 * ONE object types.
 */
export function getKnownTypes (): Array<OneObjectTypeNames> {
    // For Flow: In general we use "string" for the keys because otherwise things like asking if
    // some string we got from storage is a valid object type string would already leads to Flow
    // errors. However, here we want to be specific, so we apply a type-cast - we know all keys
    // in recipes are ONE object type names.
    return ((Array.from(recipes.keys()): any): Array<OneObjectTypeNames>);
}

/**
 * {@link RecipeRule} objects in {@link RecipeObj|Recipes} can link to other RecipeRule objects
 * in the same recipe by name. They inherit all properties of the linked rule, but any
 * properties defined in the linking rule override or add to what is inherited from the linked
 * rule.
 * @static
 * @param {RecipeRule} source - A rule that may or may not have an "`inheritFromNamedRule`"
 * property to inherit properties of the linked named rule
 * @returns {RecipeRule} Returns a new {@link RecipeRule} if the source rule links to a named
 * rule to inherit from, otherwise returns the source rule itself
 */
export function resolveRuleInheritance (source: RecipeRule): RecipeRule {
    const target: Void<RecipeRule> = namedRulesMap.get(source);

    if (target === undefined) {
        // The given rule does not inherit anything from another one
        return source;
    }

    return target;
}

// INITIALIZATION - Add the core ONE types to the runtime environment

for (const recipe: RecipeObj of CORE_RECIPES) {
    if (!recipes.has(recipe.name)) {
        addRecipeToRuntime(recipe);
        coreTypes.add(recipe.name);
    }
}
