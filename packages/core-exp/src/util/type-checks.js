// @flow
'use strict';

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

import type {
    AnyObject,
    RecipeObj,
    RecipeRule,
    ReferenceObj,
    ReferenceToBlobObj,
    ReferenceToClobObj,
    ReferenceToIdObj,
    ValueTypeStrings,
    Void
} from '../core-types.js';

/**
 * Type of values in a dynamically created Map of possible rule property names as keys and the
 * properties of those properties. This is used to check RecipeRule objects in Recipe objects if
 * they adhere to the rules for the respective object type. Creating checks dynamically based on
 * those rules is better than hard-coding everything, in case of changes.
 * @private
 * @typedef {Object}
 * @property {ValueTypeStrings} valueType
 * @property {boolean} optional Whether a rule property is optional
 */
type CachedRuleProperties = {|
    valueType: ValueTypeStrings,
    optional: boolean
|};

import {CORE_RECIPES, ORDERED_BY} from '../core-types.js';
import {findAllLinkedRules} from './recipe-find-linked-rules.js';
import {CREATION_STATUS} from '../storage-base-common.js';
// Used to create debug messages because JSON.stringify shows Set and Map objects as empty objects
import {stringify} from './sorted-stringify.js';

// THIS IS FOR FLOW to accept isHash() as type refinement function
//
// This is much more complicated than usual because... well, Flow. If we only checked for typeof
// "string" we could put the "%checks" Flow annotation into the function signature and be done.
// However, since we also have a RegExp check Flow does not recognize the function body as type
// refinement for "string" .
//
// The line is a comment in Flow-comment because the IDE does not understand that syntax.
// Purpose: FLow now accepts that the isHash() function is a type refinement for "string". There
// is no need to include that there also is a RegEx check of the string.
/*::
declare function isObject(x: mixed): boolean %checks(typeof x === 'object' && x !== null);
declare function isString(x: mixed): boolean %checks(typeof x === 'string');
declare function isNumber(x: mixed): boolean %checks(typeof x === 'number');
declare function isFunction(x: mixed): boolean %checks(typeof x === 'function');
declare function isHash(x: mixed): boolean %checks(typeof x === 'string');
declare function isReferenceObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'Reference' &&
    x.idHash === undefined && typeof x.hash === 'string'
);
declare function isReferenceToIdObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'ReferenceToId' &&
    x.hash === undefined && typeof x.idHash === 'string'
);
declare function isReferenceToBlobObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'ReferenceToBlob' &&
    x.idHash === undefined && typeof x.hash === 'string'
);
declare function isReferenceToClobObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'ReferenceToClob' &&
    x.idHash === undefined && typeof x.hash === 'string'
);
declare function isEventSourceConsumer(x: mixed): boolean %checks (
    isObject(x) &&
    isFunction(x.addListener) &&
    isFunction(x.removeListener)
);
declare function isEventSource(x: mixed): boolean %checks (
    isObject(x) && isEventSourceConsumer(x.consumer)
);
declare function isInteractivePlanApi(x: mixed): boolean %checks (
    isObject(x) &&
    !(x instanceof Promise) &&
    x.promise instanceof Promise
);
declare function isSimpleReadStream(x: mixed): boolean %checks (
    isObject(x) &&
    typeof x.pause === 'function' &&
    typeof x.resume === 'function' &&
    typeof x.cancel === 'function' &&
    x.promise instanceof Promise &&
    isEventSource(x.onData)
);
declare function isFileCreationResult(x: mixed): boolean %checks (
    typeof x === 'object' && x !== null &&
    typeof x === 'string' &&
    (x.status === 'exists' || x.status === 'new')
);
*/
//
// Flow also forces us to use a true function. Assignment to a variable, as we usually do, does
// not work.

/**
 * A regular expression that can be used to verify that a given string looks like a
 * cryptographic hash string used to represent ONE objects. For SHA-256 it tests if there
 * are 64 characters and that each one of them is between 0-9 or a-f.
 * @private
 * @type {RegExp}
 */
const CRYPTO_HASH_RE = /^[0-9a-f]{64}$/;

/**
 * For easier and faster access for type checks, the values of core-types module's export
 * {@see ORDERED_BY}
 * @private
 * @type {Set<string>}
 */
const LIST_OPTIONS_VALUES: Set<$Values<typeof ORDERED_BY>> = new Set(
    // Flow's type definition is Array<mixed> so we need an override
    ((Object.values(ORDERED_BY): any): Array<$Values<typeof ORDERED_BY>>)
);

/**
 * The Javascript types supported in ONE object values. These type strings are used in ONE object
 * recipes to describe values. ONE automatically converts from and to these values when writing
 * or reading a ONE object microdata representation.
 * Set object containing the values "string"|"boolean"|"number"|"regexp"|"object"|"Map"|"Set
 * @private
 * @type {Set<ValueTypeStrings>}
 */
const JS_TYPE_STRINGS: Set<ValueTypeStrings> = new Set([
    'string', 'boolean', 'number', 'regexp', 'object', 'Map', 'Set'
]);

/**
 * Used to check request results. Values "new" and "exists".
 *
 * Notes:
 *
 * - The Flow type is `string` instead of the actually correct `FileCreationStatus` because the
 * purpose of the Set is to check `mixed` (unknown) type values against the Set.
 * - The values are hard-coded instead of using storage-base-common's CREATION_STATUS export to
 * avoid the module import
 * @private
 * @type {Set<string>}
 */
const FILE_CREATION_STATUS_VALUES: Set<string> = new Set(
    // Flow uses "Array<mixed>" as return value even for objects of known type
    (Object.values(CREATION_STATUS): any)
);

/**
 * An alternative to `Object.keys(o).length` that is more efficient. Running a test loop
 * comparing the two showed less than half the time for the for-loop option. Also, Object.keys
 * creates a temporary array.
 * @private
 * @param {Object} o
 * @returns {number}
 */
function countProperties (o: AnyObject): number {
    let count: number = 0;

    for (const prop in o) {
        if (o.hasOwnProperty(prop)) {
            count += 1;
        }
    }

    return count;
}

/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isObject (thing: mixed): boolean %checks {
    return typeof thing === 'object' && thing !== null;
}

/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isString (thing: mixed): boolean %checks {
    return typeof thing === 'string';
}

/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isSymbol (thing: mixed): boolean %checks {
    return typeof thing === 'symbol';
}

/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isNumber (thing: mixed): boolean %checks {
    return typeof thing === 'number';
}

/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isFunction (thing: mixed): boolean %checks {
    return typeof thing === 'function';
}

/**
 * ONE uses SHA-256 hashes in hexadecimal lowercase format to represent the contents of files.
 * This functions tests a given "thing" of any type if it is such a string.
 *
 * For the curious: Why a function?
 *
 * While one might simply test against a regular expression using myRegEx.test(thing) this
 * method has one more or less theoretical problem: If the thing is an object with a toString()
 * method that returns a matching string the test will return "true" even though the thing is an
 * object and not a string. For example,
 * ```javascript
 * /^s+$/.test( {toString: () => 'sss'} );
 * ```
 * will return true.
 *
 * Since for our purposes we want "thing" to be an actual string we first make a "typeof" check
 * to establish that "thing" indeed is a string. This also makes Flow happy, which otherwise
 * complains.
 *
 * ## Flow static type refinements
 *
 * If you use Flow static types (recommended) you cannot use call syntax like
 * `ObjectUtils.isHash(thing)`. You have to include
 *
 * ```javascript
 * const isHash = ObjectUtils.isHash;
 * ```
 *
 * With this in place Flow accepts the function as a type refinement for "string"
 * @static
 * @param {*} thing - An argument that can be of any type
 * @returns {boolean} True if the argument is a SHA-256 lowercase hexadecimal string, false if not
 */
export function isHash (thing: mixed): boolean %checks {
    return isString(thing) && CRYPTO_HASH_RE.test(thing);
}

/**
 * The function returns the given value after making sure it is a SHA-256 hexadecimal string. It
 * throws a TypeError if this is not the case.
 * @static
 * @param {*} thing
 * @returns {SHA256Hash}
 * @throws {TypeError}
 */
export function ensureHash (thing: mixed): SHA256Hash {
    if (isHash(thing)) {
        return ((thing: any): SHA256Hash);
    }

    throw new TypeError(`Value "${stringify(thing)}" is not a SHA-256 hash`);
}

/**
 * @static
 * @param {*} thing - Any value
 * @returns {boolean} True if the given value is a ONE Reference object to another ONE object
 */
export function isReferenceObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'Reference' &&
        isHash(thing.hash);
}

/**
 * @static
 * @param {*} thing - Any value
 * @returns {boolean} True if the given value is a ONE ID Reference object
 */
export function isReferenceToIdObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'ReferenceToId' &&
        isHash(thing.idHash);
}

/**
 * @static
 * @param {*} thing - Any value
 * @returns {boolean} True if the given value is a ONE Reference object to a BLOB file
 */
export function isReferenceToBlobObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'ReferenceToBlob' &&
        isHash(thing.hash);
}

/**
 * @static
 * @param {*} thing - Any value
 * @returns {boolean} True if the given value is a ONE Reference object to a CLOB file
 */
export function isReferenceToClobObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'ReferenceToClob' &&
        isHash(thing.hash);
}

/**
 * The function returns the given value after making sure it is a ONE Reference object to a
 * concrete versioned or unversioned object. It throws a TypeError if this is not the case.
 * @static
 * @param {*} thing
 * @returns {ReferenceObj} Returns the ONE Reference object
 * @throws {TypeError}
 */
export function ensureReferenceObject (thing: mixed): ReferenceObj {
    if (isReferenceObject(thing)) {
        return ((thing: any): ReferenceObj);
    }

    throw new TypeError(`Value "${stringify(thing)}" is not a ONE Reference object`);
}

/**
 * The function returns the given value after making sure it is a ONE ID Reference object. It
 * throws a TypeError if this is not the case.
 * @static
 * @param {*} thing
 * @returns {ReferenceToIdObj} Returns the ONE ID Reference object
 * @throws {TypeError}
 */
export function ensureReferenceToIdObject (thing: mixed): ReferenceToIdObj {
    if (isReferenceToIdObject(thing)) {
        return ((thing: any): ReferenceToIdObj);
    }

    throw new TypeError(`Value "${stringify(thing)}" is not a ONE ReferenceToId object`);
}

/**
 * The function returns the given value after making sure it is a ONE ReferenceToBlobObj object to
 * a BLOB file. It throws a TypeError if this is not the case.
 * @static
 * @param {*} thing
 * @returns {ReferenceToBlobObj} Returns the ONE ReferenceToBlobObj object
 * @throws {TypeError}
 */
export function ensureReferenceToBlobObject (thing: mixed): ReferenceToBlobObj {
    if (isReferenceObject(thing)) {
        return ((thing: any): ReferenceToBlobObj);
    }

    throw new TypeError(`Value "${stringify(thing)}" is not a ONE ReferenceToBlob object`);
}

/**
 * The function returns the given value after making sure it is a ONE ReferenceToClobObj object to
 * a CLOB (UTF-8) file. It throws a TypeError if this is not the case.
 * @static
 * @param {*} thing
 * @returns {ReferenceToClobObj} Returns the ONE ReferenceToClobObj object
 * @throws {TypeError}
 */
export function ensureReferenceToClobObject (thing: mixed): ReferenceToClobObj {
    if (isReferenceObject(thing)) {
        return ((thing: any): ReferenceToClobObj);
    }

    throw new TypeError(`Value "${stringify(thing)}" is not a ONE ReferenceToClob object`);
}

/**
 * Checks if a given object is a ONE.core {@link EventSourceConsumer} object by testing the
 * properties (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isEventSourceConsumer (thing: mixed): boolean %checks {
    return isObject(thing) &&
        isFunction(thing.addListener) &&
        isFunction(thing.removeListener);
}

/**
 * Checks if a given object is a ONE.core {@link EventSource} object by testing the properties
 * (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isEventSource (thing: mixed): boolean %checks {
    return isObject(thing) && isEventSourceConsumer(thing.consumer);
}

/**
 * Checks if a given object is {@link InteractivePlanApi|an API object of an interactive Plan}.
 * Such an object is returned by `createObjects` functions of modules called through Plan function
 * `createManyObjectsThroughInteractivePlan`. Such objects must not be a promise, which is what
 * `createObjects` functions of regular Plans return and which is why we check it to guard
 * against a mix-up. They must include a `promise` property that resolves with the result
 * of the object creation, like any other Plan module promise.
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isInteractivePlanApi (thing: mixed): boolean %checks {
    return isObject(thing) &&
        !(thing instanceof Promise) &&
        thing.promise instanceof Promise;
}

/**
 * Checks if a given object is a ONE.core {@link SimpleReadStream} object by testing the
 * properties (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isSimpleReadStream (thing: mixed): boolean %checks {
    return isObject(thing) &&
        isFunction(thing.pause) &&
        isFunction(thing.resume) &&
        isFunction(thing.cancel) &&
        thing.promise instanceof Promise &&
        (thing.encoding === undefined || thing.encoding === 'base64' || thing.encoding === 'utf8') &&
        isEventSourceConsumer(thing.onData);
}

/**
 * Checks for {@link FileCreation} objects. They are used to return the result of saving BLOBs
 * and CLOBs to storage.
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export function isFileCreationResult (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        isHash(thing.hash) &&
        isString(thing.status) &&
        FILE_CREATION_STATUS_VALUES.has(thing.status);
}

/**
 * When using nested objects the rule with have a "rule" array property with sub-rules for the
 * nested object (not "included object" - that's a whole ONE object). When a property contains a
 * nested object instead of a value only those other rule properties make sense:
 * @private
 * @type {Set<string>}
 */
const ALLOWED_WITH_NESTED_RULES: Set<string> = new Set([
    'isId', 'name', 'itemprop', 'list', 'rule', 'optional'
]);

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
 *   'makeHref' => { valueType: 'boolean', optional: true },
 *   'referenceTo' => { valueType: 'Set', optional: true },
 *   'idReferenceTo' => { valueType: 'Set', optional: true },
 *   'blobReference' => { valueType: 'boolean', optional: true },
 *   'clobReference' => { valueType: 'boolean', optional: true },
 *   'isId' => { valueType: 'boolean', optional: true },
 *   'list' => { valueType: 'string', optional: true },
 *   'hashLink' => { valueType: 'boolean', optional: true },
 *   'idLink' => { valueType: 'boolean', optional: true },
 *   'clobLink' => { valueType: 'boolean', optional: true },
 *   'blobLink' => { valueType: 'boolean', optional: true },
 *   'valueType' => { valueType: 'string', optional: true },
 *   'regexp' => { valueType: 'regexp', optional: true },
 *   'rule' => { valueType: 'string', optional: true },
 *   'optional' => { valueType: 'boolean', optional: true },
 *   'name' => { valueType: 'string', optional: true },
 *   'inheritFromNamedRule' => { valueType: 'string', optional: true }
 * }
 * @private
 * @type {Map<string,CachedRuleProperties>}
 */
const RECIPE_RULE_PROPERTIES: Map<string, CachedRuleProperties> = (() => {
    // Dynamic creation of runtime constants for the RecipeRule type-checker: Try to infer the
    // properties dynamically from the Recipe recipe instead of having to hard-code them into the
    // function's code.
    const recipeRecipeObj: Void<RecipeObj> = CORE_RECIPES.find(
        (r: RecipeObj): boolean => r.name === 'Recipe'
    );

    /*::
    // For Flow: We know we hard-coded that recipe in core-types.js - and if it is not there a
    // crash further down is okay anyway.
    if (recipeRecipeObj === undefined) {
        throw new Error('No "Recipe" recipe');
    }
    */

    // "Meta": Recipes are themselves described in a "Recipe" object. It has a property called
    // "rule" that describes an array of nested objects - the RecipeRule rules at the heart of each
    // recipe.
    const recipeRulesRule: Void<RecipeRule> = recipeRecipeObj.rule.find(
        (rule: RecipeRule) => rule.itemprop === 'rule'
    );

    if (recipeRulesRule === undefined || recipeRulesRule.rule === undefined) {
        throw new Error('Cannot find the nested RecipeRule objects array in Recipe recipe');
    }

    return new Map(
        recipeRulesRule.rule.map(
            (o: RecipeRule): [string, CachedRuleProperties] => [
                o.itemprop,
                {
                    valueType: o.valueType ? o.valueType : 'string',
                    optional: o.optional === true
                }
            ]
        )
    );
})();  // IIFE

/**
 * Returns the value of an object's Symbol.toStringTag
 * http://2ality.com/2015/09/well-known-symbols-es6.html#symboltostringtag-string
 * @param {Object} o - Any object
 * @returns {string}
 */
export function getObjTypeName (o: mixed): string {
    // "[object TypeName]" ==> "[object ".length === 8
    return Object.prototype.toString.call(o).slice(8, -1);
}

/**
 * @private
 * @param {string} objType - The type name of the Recipe the rule belongs to
 * @param {RecipeRule} thing - The particular rule to check
 * @param {number} [index=0] - The position in the array of rules that is the entire recipe, used
 * to produce more useful error messages
 * @param {boolean} [isNested]
 * @returns {RecipeRule} Returns the RecipeRule ONE object
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
function ensureRecipeRule (
    objType: string,
    thing: mixed,
    index: number,
    isNested?: boolean = false
): RecipeRule {
    if (!isObject(thing)) {
        throw new TypeError(`Not an object but "${typeof thing}"`);
    }

    // Not very flexible but since it complicates the parser, as long as this feature is not
    // urgently needed we place this restriction.
    if (isNested && thing.isId !== undefined) {
        throw new TypeError(`Rule #${index} "isId" is set but not allowed in a nested rule`);
    }

    // Make sure there are no additional properties that we don't know (and therefore would not
    // otherwise check)
    for (const prop: string of Object.keys(thing)) {
        if (!RECIPE_RULE_PROPERTIES.has(prop)) {
            throw new TypeError(`Rule #${index} has an unknown property ${prop}`);
        }
    }

    // Checks based on dynamically created meta information from the rules for RecipeRules
    for (const [prop, {valueType, optional}]: [string, CachedRuleProperties] of RECIPE_RULE_PROPERTIES) {
        if (thing[prop] === undefined) {
            if (optional) {
                continue;
            }

            // This only catches "itemprop", the only mandatory RecipeRule property (right now)
            throw new TypeError(
                `Rule #${index}: "${prop}" is missing but is not marked as optional`
            );
        }

        if (
            // The valueType does not apply to nested rules
            thing.rule === undefined &&
            // "regexp", "Map", "Set" cannot be tested using "typeof"
            valueType !== 'regexp' &&
            valueType !== 'Map' &&
            valueType !== 'Set' &&
            typeof thing[prop] !== valueType
        ) {
            throw new TypeError(
                `Rule #${index}: "${prop}" must be ${valueType} but is ${typeof thing[prop]}`
            );
        }

        if (valueType === 'Map' && getObjTypeName(thing[prop]) !== 'Map') {
            throw new TypeError(
                `Rule #${index}: "${prop}" must be a Map but is ${getObjTypeName(thing[prop])}`
            );
        }

        if (valueType === 'Set' && getObjTypeName(thing[prop]) !== 'Set') {
            throw new TypeError(
                `Rule #${index}: "${prop}" must be a Set but is ${getObjTypeName(thing[prop])}`
            );
        }
    }

    // The first condition is unnecessary because the dynamic check above should already take
    // care of it, but since that is information in the meta data and not in the code Flow
    // (rightly) insists on this check for existence.
    if (isString(thing.itemprop) && /[<>\s]+/.test(thing.itemprop)) {
        // Very basic check: We only guard against HTML-breaking characters "<", ">", and whitespace
        throw new TypeError(
            `Rule #${index}: mandatory "itemprop" must not contain <, > or whitespace`
        );
    }

    if (thing.list !== undefined && !LIST_OPTIONS_VALUES.has((thing.list: any))) {
        throw new TypeError(
            '"list" must be one of undefined, ' + String(Array.from(LIST_OPTIONS_VALUES)) +
            ' but is ' + stringify(thing.list)
        );
    }

    if (thing.isId === true && thing.optional === true) {
        throw new TypeError(
            '"isId" and "optional" cannot both be true since ID properties are mandatory'
        );
    }

    // Flow forces me to be very specific and not rely on "truthy" values for booleans
    if (
        (thing.hashLink === true && objType !== 'Reference') ||
        (thing.idLink === true && objType !== 'ReferenceToId')
    ) {
        throw new TypeError(
            '"hashLink" and/or "idLink" is used, but links to ONE objects - versioned or' +
            ' unversioned - must be done using the builtin "Reference" object type.\n' +
            'rule: ' + stringify(thing)
        );
    }

    // Checking against hashLink/idLink is unnecessary because they are disallowed above
    if (thing.clobLink === true && thing.blobLink === true) {
        throw new TypeError('Only one of "clobLink" or "blobLink" can be true');
    }

    if (thing.name !== undefined && thing.inheritFromNamedRule !== undefined) {
        throw new TypeError('Only one of "name" or "inheritFromNamedRule" can be used in one rule');
    }

    if (
        thing.referenceTo !== undefined &&
        (
            !(thing.referenceTo instanceof Set) ||
            // Should be <OneObjectTypeNames | '*'> but we only test "string" to enable "lazy
            // recipe registration", when a type is mentioned that is not yet registered
            !Array.from(thing.referenceTo).every(type => isString(type))
        )
    ) {
        throw new TypeError(
            `Rule #${index}: "referenceTo" must be a Set of ONE object type strings or "*",\n` +
            'but it is currently set to ' +
            `${String(thing.referenceTo)} (${getObjTypeName(thing.referenceTo)})`
        );
    }

    if (
        thing.idReferenceTo !== undefined &&
        (
            !(thing.idReferenceTo instanceof Set) ||
            // Should be <OneVersionedObjectTypes | '*'> but we only check for string
            !Array.from(thing.idReferenceTo).every(type => isString(type))
        )
    ) {
        throw new TypeError(
            `Rule #${index}: "idReferenceTo" must be a Set of ONE object type strings or "*",\n` +
            'but it is currently set to ' +
            `${String(thing.idReferenceTo)} (${getObjTypeName(thing.idReferenceTo)})`
        );
    }

    if (
        thing.blobReference !== undefined && typeof thing.blobReference !== 'boolean'
    ) {
        throw new TypeError(
            `Rule #${index}: "blobReference" must be boolean,\n` +
            'but it is currently set to ' +
            `${String(thing.blobReference)} (${getObjTypeName(thing.blobReference)})`
        );
    }

    if (
        thing.clobReference !== undefined && typeof thing.clobReference !== 'boolean'
    ) {
        throw new TypeError(
            `Rule #${index}: "clobReference" must be boolean,\n` +
            'but it is currently set to ' +
            `${String(thing.clobReference)} (${getObjTypeName(thing.clobReference)})`
        );
    }

    let refCount = 0;

    for (const refType of ['referenceTo', 'blobReference', 'clobReference', 'idReferenceTo']) {
        if (thing[refType] !== undefined) {
            refCount += 1;
        }
    }

    if (refCount > 1) {
        throw new TypeError(
            `Rule #${index}: Only one of "referenceTo", "blobReference", "clobReference", "idReferenceTo" can be used`
        );
    }

    if (thing.valueType !== undefined && !JS_TYPE_STRINGS.has((thing.valueType: any))) {
        throw new TypeError(
            `Rule #${index}: optional "valueType" must be one of ` +
            `${Array.from(JS_TYPE_STRINGS).join(',')} but is ${String(thing.valueType)}`
        );
    }

    if (thing.valueType === 'object' && thing.list !== undefined) {
        throw new TypeError(
            `Rule #${index}: when "valueType" is "object" (i.e. JSON) also setting "list" ` +
            'is useless: You get the entire array stored anyway, just as a single value (JSON); ' +
            stringify(thing)
        );
    }

    if (
        thing.regexp !== undefined &&
        thing.valueType !== undefined && thing.valueType !== 'string'
    ) {
        throw new TypeError(
            `Rule #${index}: "regexp" can only be used on properties with string values ` +
            stringify(thing)
        );
    }

    if (thing.regexp !== undefined && getObjTypeName(thing.regexp) !== 'RegExp') {
        throw new TypeError(
            `Rule #${index}: "regexp" is not a RegExp object` +
            stringify(thing)
        );
    }

    // RECURSION: Rules for a nested object or an array of nested objects, depending on thing.list
    if (
        thing.rule !== undefined &&
        !(
            Array.isArray(thing.rule) &&
            thing.rule.length > 0 &&
            thing.rule.every(
                ((rule: mixed): boolean => isObject(ensureRecipeRule(objType, rule, index, true)))
            )
        )
    ) {
        throw new TypeError(
            `Rule #${index}: optional "rule" must be non-empty array of RecipeRule objects;\n` +
            '  Property "rule": ' + stringify(thing.rule)
        );
    }

    // Still nested objects, but a different check to be able to give a more specific error
    // message compared to combining this with the other check
    if (
        Array.isArray(thing.rule) &&
        !Object.keys(thing).every((prop: string): boolean => ALLOWED_WITH_NESTED_RULES.has(prop))
    ) {
        throw new TypeError(
            `Rule #${index}: "rule" can only be combined with [${
                Array.from(ALLOWED_WITH_NESTED_RULES).join(', ')
                }]; All keys: [${Object.keys(thing).join(', ')}]`
        );
    }

    return ((thing: any): RecipeRule);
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
 * @param {Array<RecipeRule>} rules
 * @returns {undefined}
 */
function checkItempropsForDuplicates (rules: $ReadOnlyArray<RecipeRule>): void {
    const seen: Set<string> = new Set();

    // No need to consider possible rule inheritance since this iterates over every single rule
    // anyway, and order does not matter
    for (const rule: RecipeRule of rules) {
        if (seen.has(rule.itemprop)) {
            throw new TypeError(
                `"${rule.itemprop}" found more than once in rules`
            );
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
 * @returns {RecipeObj} Returns the Recipe ONE object
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
export function ensureRecipeObj (thing: mixed): RecipeObj {
    if (!isObject(thing)) {
        throw new TypeError(`Not an object but "${typeof thing}"`);
    }

    if (thing.type !== 'Recipe') {
        throw new TypeError(`Not a "Recipe" object but "${String(thing.type)}"`);
    }

    // For Flow which assumes calling a function could mutate "thing"
    const recipeName: mixed = thing.name;

    if (!isString(recipeName) || recipeName === '' || /[<>\s]+/.test(recipeName)) {
        // Very basic check: We only guard against HTML-breaking characters "<", ">" and whitespace
        throw new TypeError(
            `Type "${String(recipeName)}" must not be empty or contain <, > or whitespace`
        );
    }

    if (!Array.isArray(thing.rule)) {
        throw new TypeError(`Recipe for "${recipeName}" must be array of RecipeRule`);
    }

    // Catch errors to add the whole recipe object to the error output. Otherwise the caller
    // will only see the specific rule that caused the error and may have to guess to which
    // recipe it belongs.
    try {
        const rules: Array<RecipeRule> = thing.rule.map(
            (rule: mixed, index: number) => ensureRecipeRule(recipeName, rule, index)
        );

        // AFTER all rules have been checked individually, perform these checks that require
        // looking at all rules together. Those functions presume that the rules are correct
        // individually (i.e. properties and their types are correct).
        checkItempropsForDuplicates(rules);
        findAllLinkedRules(rules);
    } catch (err) {
        err.message += ';\n  Recipe: ' + stringify(thing);
        throw err;
    }

    return ((thing: any): RecipeObj);
}

/**
 * @static
 * @param {*} thing - Data e.g. from a network connection expected to be of format Array<SHA256Hash>
 * @returns {Array<SHA256Hash>} Returns the data now confirmed to be of type Array of SHA256Hash
 * @throws {TypeError} Throws a TypeError when the given data is not an array of (only) SHA-256
 * hashes
 */
export function ensureArrayOfSHA256Hash (thing: mixed): Array<SHA256Hash> {
    if (Array.isArray(thing) && thing.every(item => isHash(item))) {
        return ((thing: any): Array<SHA256Hash>);
    }

    throw new TypeError('Expected Array<{hash,boolean}>, got ' + stringify(thing));
}
