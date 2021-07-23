/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * A module with functions that perform runtime type checks. There are very simple checks such
 * as `isString()`, there also are complex checks.
 * @module
 */

/**
 * Type of values in a dynamically created Map of possible rule property names as keys and the
 * properties of those properties. This is used to check RecipeRule objects in Recipe objects if
 * they adhere to the rules for the respective object type. Creating checks dynamically based on
 * those rules is better than hard-coding everything, in case of changes.
 * @private
 * @typedef {object} CachedRuleProperties
 * @property {ValueTypeStrings} valueType
 * @property {boolean} optional Whether a rule property is optional
 */
interface CachedRuleProperties {
    valueType: ValueTypeStrings;
    optional: boolean;
}

import {createError} from '../errors';
import type {Recipe, RecipeRule, RuleInheritanceWithOptions, ValueTypeStrings} from '../recipes';
import {CORE_RECIPES, ORDERED_BY} from '../recipes';
import {stringifyWithCircles} from './sorted-stringify';
import {getObjTypeName, isObject, isString} from './type-checks-basic';

/**
 * For easier and faster access for type checks, the values of core-types module's export
 * {@see ORDERED_BY}
 * @private
 * @type {Set<string>}
 */
const LIST_OPTIONS_VALUES = new Set(Object.values(ORDERED_BY));

/**
 * The Javascript types supported in ONE object values. These type strings are used in ONE object
 * recipes to describe values. ONE automatically converts from and to these values when writing
 * or reading a ONE object microdata representation.
 * Set object containing the values "string"|"boolean"|"number"|"regexp"|"object"|"Map"|"Set
 * @private
 * @type {Set<ValueTypeStrings>}
 */
const JS_TYPE_STRINGS: Set<ValueTypeStrings> = new Set([
    'string',
    'boolean',
    'number',
    'integer',
    'regexp',
    'object',
    'Map',
    'Set'
]);

/**
 * A Regular Expresion to check if the given string matches a reference map structure
 * or not
 * @private
 * @type {RegExp}
 */
const IS_REFERENCE_MAP = new RegExp(
    '^Map<SHA256Hash<?[-a-zA-Z0-9@$%_]+>,(\\s*)SHA256Hash<?[-a-zA-Z0-9@$%_]+>(\\[])*>$'
);

/**
 * When using nested objects the rule that has a "rule" array property with sub-rules for the
 * nested object (not "included object", that's a whole ONE object and only exists in imploded
 * objects). When a property contains a nested object instead of a value only those other rule
 * properties make sense:
 * @private
 * @type {Set<string>}
 */
const ALLOWED_WITH_NESTED_RULES = new Set(['itemprop', 'list', 'rule', 'optional']);

/**
 * A dual-use map of all property names that can be used in a RecipeRule object.
 * 1. Existence of the key is used to determine whether a given new RecipeRule only uses
 *    valid properties
 * 2. The two cached properties are used to determine if the RecipeRule definition for a new ONE
 *    object property has all required rule properties, and that they are of the expected type
 *
 * The only property every RecipeRule object *must* have is `itemprop`. Without anything else
 * this describes a string property. All other RecipeRule properties allow further customization
 * of the ONE object property they describe.
 *
 * @example
 *
 * Map {
 *   'itemprop' => { valueType: 'string', optional: false },
 *   'referenceToObj' => { valueType: 'Set', optional: true },
 *   'referenceToId' => { valueType: 'Set', optional: true },
 *   'referenceToClob' => { valueType: 'boolean', optional: true },
 *   'referenceToBlob' => { valueType: 'boolean', optional: true },
 *   'referenceToClob' => { valueType: 'boolean', optional: true },
 *   'isId' => { valueType: 'boolean', optional: true },
 *   'list' => { valueType: 'string', optional: true },
 *   'valueType' => { valueType: 'string', optional: true },
 *   'regexp' => { valueType: 'regexp', optional: true },
 *   'rule' => { valueType: 'string', optional: true },
 *   'optional' => { valueType: 'boolean', optional: true },
 *   'name' => { valueType: 'string', optional: true },
 *   'inheritFrom' => { valueType: 'string', optional: true }
 * }
 * @private
 * @type {Map<string,CachedRuleProperties>}
 */
const RECIPE_RULE_PROPERTIES: Map<string, CachedRuleProperties> = (() => {
    // Dynamic creation of runtime constants for the RecipeRule type-checker: Try to infer the
    // properties dynamically from the Recipe recipe instead of having to hard-code them into the
    // function's code.
    const recipeRecipeObj = CORE_RECIPES.find(r => r.name === 'Recipe');

    // For TS: We know we hard-coded that recipe in core-types.js - and if it is not there a
    // crash further down is okay anyway.
    if (recipeRecipeObj === undefined) {
        throw createError('URC-RRP1');
    }

    // "Meta": Recipes are themselves described in a "Recipe" object. It has a property called
    // "rule" that describes an array of nested objects - the RecipeRule rules at the heart of each
    // recipe.
    const recipeRulesRule = recipeRecipeObj.rule.find(rule => rule.itemprop === 'rule');

    if (recipeRulesRule === undefined || recipeRulesRule.rule === undefined) {
        throw createError('URC-RRP2');
    }

    return new Map(
        recipeRulesRule.rule.map(rule => [
            rule.itemprop,
            {
                valueType: rule.valueType ? rule.valueType : 'string',
                optional: rule.optional === true // Be explicit to convert undefined to true
            }
        ])
    );
})(); // IIFE

/**
 * @private
 * @static
 * @param {*} thing - An argument that can be of any type
 * @returns {boolean} True if the argument is a `RuleInheritanceWithOptions` object, false if not
 */
function isRuleInheritanceWithOptions(thing: unknown): thing is RuleInheritanceWithOptions {
    if (!isObject(thing)) {
        return false;
    }

    if (!isString(thing.rule)) {
        return false;
    }

    if (thing.rule.split('.').length < 2) {
        return false;
    }

    if (!Array.isArray(thing.exclude)) {
        return false;
    }

    // noinspection RedundantIfStatementJS
    if (!thing.exclude.every(item => isString(item))) {
        return false;
    }

    return true;
}

/**
 * @private
 * @param {string} objType - The type name of the Recipe the rule belongs to
 * @param {RecipeRule} thing - The particular rule to check
 * @param {number} [index=0] - The position in the array of rules that is the entire recipe, used
 * to produce more useful error messages
 * @param {Set<RecipeRule[]>} [seenRulesArrays=new Set()] - To detect infinite recursion if
 * nested object definitions form a circle
 * @param {boolean} [isNested]
 * @returns {RecipeRule} Returns the RecipeRule ONE object
 * @throws {Error} Throws an Error when there is an error in the recipe that our
 * (incomplete) tests detect
 */
function ensureRecipeRule(
    objType: string,
    thing: unknown,
    index: number,
    seenRulesArrays: Set<RecipeRule[]> = new Set(),
    isNested: boolean = false
): RecipeRule {
    if (!isObject(thing)) {
        throw createError('URC-ERECI1', {type: thing === null ? 'null' : typeof thing});
    }

    // Only top level properties can be ID properties and they cannot be inherited either.
    // Not very flexible but since it complicates the parser, as long as this feature is not
    // urgently needed we place this restriction.
    if (isNested && thing.isId !== undefined) {
        throw createError('URC-ERECI2', {index});
    }

    // Make sure there are no additional properties that we don't know (and therefore would not
    // otherwise check)
    for (const prop of Object.keys(thing)) {
        if (!RECIPE_RULE_PROPERTIES.has(prop)) {
            throw createError('URC-ERECI3', {index, prop});
        }
    }

    // Checks based on dynamically created meta information from the rules for RecipeRules
    for (const [prop, {valueType, optional}] of RECIPE_RULE_PROPERTIES) {
        if (thing[prop] === undefined) {
            if (optional) {
                continue;
            }

            // This only catches "itemprop", the only mandatory RecipeRule property (right now)
            throw createError('URC-ERECI4', {index, prop});
        }

        if (
            // The valueType does not apply to nested rules
            thing.rule === undefined &&
            // "regexp", "Map", "Set" cannot be tested using "typeof"
            // "object" can be anything including the primitive types boolean, number, string
            valueType !== 'regexp' &&
            valueType !== 'Map' &&
            valueType !== 'Set' &&
            valueType !== 'object' &&
            typeof thing[prop] !== valueType
        ) {
            throw createError('URC-ERECI5', {index, prop, valueType, propType: typeof thing[prop]});
        }

        if (valueType === 'Map' && getObjTypeName(thing[prop]) !== 'Map') {
            throw createError('URC-ERECI6', {index, prop, oName: getObjTypeName(thing[prop])});
        }

        if (valueType === 'Set' && getObjTypeName(thing[prop]) !== 'Set') {
            throw createError('URC-ERECI7', {index, prop, oName: getObjTypeName(thing[prop])});
        }
    }

    // Very basic check: We only guard against HTML-breaking characters "<", ">", whitespace and
    // ".". The dot is used in some pieces of code to express a path to an itemprop through a
    // nested object, where it is used to separate the itemprops of each level.
    if (/[<>.\s]+/.test(thing.itemprop)) {
        throw createError('URC-ERECI8', {index});
    }

    if (thing.list !== undefined && !LIST_OPTIONS_VALUES.has(thing.list)) {
        throw createError('URC-ERECI9', {
            optVals: LIST_OPTIONS_VALUES,
            thingList: thing.list
        });
    }

    if (thing.isId && thing.optional) {
        throw createError('URC-ERECI10');
    }

    const referencePropCount = [
        'referenceToObj',
        'referenceToId',
        'referenceToBlob',
        'referenceToClob'
    ].reduce(
        (sum, prop) => (sum + thing[prop] === undefined ? 0 : 1),
        0 // Initial value
    );

    if (referencePropCount > 1) {
        throw createError('URC-ERECI12', {thing});
    }

    if (
        thing.referenceToObj !== undefined &&
        (!(thing.referenceToObj instanceof Set) ||
            // Should be <OneObjectTypeNames | '*'> but we only test "string" to enable "lazy
            // recipe registration", when a type is mentioned that is not yet registered
            !Array.from(thing.referenceToObj).every(type => isString(type)))
    ) {
        throw createError('URC-ERECI14', {
            index,
            ref: thing.referenceToObj,
            oName: getObjTypeName(thing.referenceToObj)
        });
    }

    if (
        thing.referenceToId !== undefined &&
        (!(thing.referenceToId instanceof Set) ||
            // Should be <OneVersionedObjectTypes | '*'> but we only check for string
            !Array.from(thing.referenceToId).every(type => isString(type)))
    ) {
        throw createError('URC-ERECI15', {
            index,
            ref: thing.referenceToId,
            refName: getObjTypeName(thing.referenceToId)
        });
    }

    if (thing.referenceToBlob !== undefined && typeof thing.referenceToBlob !== 'boolean') {
        throw createError('URC-ERECI16', {
            index,
            ref: thing.referenceToBlob,
            refName: getObjTypeName(thing.referenceToBlob)
        });
    }

    if (thing.referenceToClob !== undefined && typeof thing.referenceToClob !== 'boolean') {
        throw createError('URC-ERECI17', {
            index,
            ref: thing.referenceToClob,
            refName: getObjTypeName(thing.referenceToClob)
        });
    }

    let refCount = 0;

    for (const refType of [
        'referenceToObj',
        'referenceToBlob',
        'referenceToClob',
        'referenceToId'
    ]) {
        if (thing[refType] !== undefined) {
            refCount += 1;
        }
    }

    if (refCount > 1) {
        throw createError('URC-ERECI18', {index});
    }

    if (
        thing.valueType !== undefined &&
        !IS_REFERENCE_MAP.test(thing.valueType) &&
        !JS_TYPE_STRINGS.has(thing.valueType)
    ) {
        throw createError('URC-ERECI19', {
            index,
            jsTypeString: JS_TYPE_STRINGS,
            valueType: thing.valueType
        });
    }

    if (thing.valueType === 'object' && thing.list !== undefined) {
        throw createError('URC-ERECI20', {index, thing});
    }

    if (
        thing.regexp !== undefined &&
        thing.valueType !== undefined &&
        thing.valueType !== 'string'
    ) {
        throw createError('URC-ERECI21', {thing});
    }

    if (thing.regexp !== undefined && getObjTypeName(thing.regexp) !== 'RegExp') {
        throw createError('URC-ERECI22', {index, thing});
    }

    // While this could be intentional, since it could also be an error we make the choice to
    // FORBID intentionally setting this value to undefined. We had the problem in one.recipes
    // where every ONE object recipe is in its own module, and the CommonJS module node.js
    // version of the code ended up with "undefined" for imported rules due to circular imports
    // (an issue with the timing-dependent require() imports).
    if (Reflect.getOwnPropertyDescriptor(thing, 'rule') !== undefined && thing.rule === undefined) {
        throw createError('URC-ERECI25', {index, itemprop: thing.itemprop});
    }

    // INFINITE RECURSION
    if (Array.isArray(thing.rule) && seenRulesArrays.has(thing.rule)) {
        throw createError('URC-ERECI26', {index, rule: thing.rule});
    }

    // RECURSION: Rules for a nested object or an array of nested objects, depending on thing.list
    if (Array.isArray(thing.rule)) {
        seenRulesArrays.add(thing.rule);
        // Parameter "seenRulesArrays": Each item creates a different branch and therefore needs a
        // copy, otherwise the branches would detect objects in another branch which do not form a
        // circle.
        thing.rule.forEach(rule =>
            ensureRecipeRule(objType, rule, index, new Set(seenRulesArrays), true)
        );
    }

    if (thing.rule !== undefined && !(Array.isArray(thing.rule) && thing.rule.length > 0)) {
        throw createError('URC-ERECI23', {index, rule: thing.rule});
    }

    // Still nested objects, but a different check to be able to give a more specific error
    // message compared to combining this with the other check
    if (
        Array.isArray(thing.rule) &&
        !Object.keys(thing).every(prop => ALLOWED_WITH_NESTED_RULES.has(prop))
    ) {
        throw createError('URC-ERECI24', {
            index,
            allowed: ALLOWED_WITH_NESTED_RULES,
            thingKeys: Object.keys(thing)
        });
    }

    // This property defines a path starting with a recipe followed by a list of at least one
    // itemprop within that recipe, or multiple to find an itemprop on a deeper level of a
    // nested object. The path separator is "."
    // We don't check that the path leads to a recipe in memory _right now_, because it is okay
    // if the target is not there at this point. It just has to be there when this rule that
    // inherits from another rule, possibly in another recipe, is actually being used.
    // That's why we only perform a very rudimentary test to catch the most basic error(s).
    if (isString(thing.inheritFrom) && thing.inheritFrom.split('.').length < 2) {
        throw createError('URC-ERECI27', {index, inheritFrom: thing.inheritFrom});
    }

    // Similar to when it is a string, but it can also be an object that in addition to the
    // path-string
    if (isObject(thing.inheritFrom) && !isRuleInheritanceWithOptions(thing.inheritFrom)) {
        throw createError('URC-ERECI28', {index, inheritFrom: thing.inheritFrom});
    }

    return thing as unknown as RecipeRule;
}

/**
 * This is a check of rules that cannot be done in ensureRecipeRule() because it requires
 * knowledge of all rules simultaneously.
 *
 * ONE object property names are stored in microdata attribute "itemprop" and set in the
 * {@link RecipeRule} property with the same name. On the same level there may be no duplication
 * of "itemprop" names, but duplication between different nested objects and different nesting
 * levels is allowed. An example is the itemprop "name", which is a top level property in
 * {@link Recipe} objects but {@RecipeRule} objects nested inside may have a "name" property
 * too (the top level name is for the recipe, the ones inside rule objects are for the rule they
 * are in).
 * @private
 * @param {RecipeRule[]} rules
 * @returns {undefined}
 */
function checkItempropsForDuplicates(rules: readonly RecipeRule[]): void {
    // Only within the same level, no recursion, because object property name duplication in
    // nested objects is not an issue
    const seen: Set<string> = new Set();

    for (const rule of rules) {
        if (seen.has(rule.itemprop)) {
            throw createError('URC-CIT1', {itemprop: rule.itemprop});
        }

        seen.add(rule.itemprop);

        if (Array.isArray(rule.rule)) {
            // Nested objects form independent namespaces
            checkItempropsForDuplicates(rule.rule);
        }
    }
}

/**
 * A test performed internally before adding new recipes for ONE objects.
 * @static
 * @param {*} thing
 * @returns {Recipe} Returns the Recipe ONE object
 * @throws {Error} Throws an Error when there is an error in the recipe that our
 * (incomplete) tests detect
 */
export function ensureRecipeObj(thing: unknown): Recipe {
    if (!isObject(thing)) {
        throw createError('URC-ERCP1', {type: thing === null ? 'null' : typeof thing});
    }

    if (thing.$type$ !== 'Recipe') {
        throw createError('URC-ERCP2', {type: thing.$type$});
    }

    const recipeName = thing.name;

    // Very basic check: We only guard against HTML-breaking characters "<", ">", whitespace and
    // ".". The dot is used in some pieces of code to express a path to an itemprop through a
    // nested object, where it is used to separate the itemprops of each level.
    if (!isString(recipeName) || recipeName === '' || /[<>.\s]+/.test(recipeName)) {
        throw createError('URC-ERCP3', {recipeName});
    }

    if (!Array.isArray(thing.rule)) {
        throw createError('URC-ERCP4', {recipeName});
    }

    // Catch errors to add the whole recipe object to the error output. Otherwise the caller
    // will only see the specific rule that caused the error and may have to guess to which
    // recipe it belongs.
    try {
        const rules = thing.rule.map((rule: unknown, index: number) =>
            ensureRecipeRule(recipeName, rule, index)
        );

        // AFTER all rules have been checked individually, perform these checks that require
        // looking at all rules together. Those functions presume that the rules are correct
        // individually (i.e. properties and their types are correct).
        checkItempropsForDuplicates(rules);
    } catch (err) {
        // No need to createError() here, this already is one and it has this function in its
        // stack trace too. But the message thus far only has the one offending rule.
        err.message += ';\n  Recipe: ' + stringifyWithCircles(thing);
        throw err;
    }

    return thing as unknown as Recipe;
}
