// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    RecipeObj,
    RecipeRuleObj,
    ReferenceObj, ReferenceToIdObj
} from './core-types.js';

/**
 * This is a shortcut type so that instead of having to write the lengthy `void | T` one can
 * simply write `Void<T>`. This is better than writing `?T` because that would include `null`.
 * @typedef {undefined|*} Void
 */
export type Void<T> = void | T;

/**
 * This is a shortcut type so that instead of having to write the lengthy `null | T` one can
 * simply write `Null<T>`. This is better than writing `?T` because that would include `undefined`.
 * @typedef {null|*} Null
 */
export type Null<T> = null | T;

const CoreTypes = require('./core-types.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageBaseCommon = require('./storage-base-common.js');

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
declare function isObject(x: mixed): boolean %checks(typeof x === "object" && x !== null);
declare function isString(x: mixed): boolean %checks(typeof x === "string");
declare function isNumber(x: mixed): boolean %checks(typeof x === "number");
declare function isFunction(x: mixed): boolean %checks(typeof x === "function");
declare function isHash(x: mixed): boolean %checks(typeof x === "string");
declare function isReferenceObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'Reference' &&
    x.idHash === undefined && typeof x.hash === 'string'
);
declare function isReferenceToIdObj(x: mixed): boolean %checks(
    typeof x === 'object' && x !== null && x.type === 'ReferenceToId' &&
    x.hash === undefined && typeof x.idHash === 'string'
);
declare function isSimpleReadStream(x: mixed): boolean %checks (
    typeof x === 'object' && x !== null &&
    typeof x.pause === 'function' &&
    typeof x.resume === 'function' &&
    typeof x.cancel === 'function' &&
    x.promise instanceof Promise &&
    x.ondata === null
);
declare function isFileCreationResult(x: mixed): boolean %checks (
    typeof x === 'object' && x !== null &&
    typeof x === "string" &&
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
 * @type {RegExp}
 */
const CRYPTO_HASH_RE = new RegExp(`^[0-9a-f]{${64}}$`);

/**
 * For easier and faster access for type checks, the values of core-types module's export
 * {@link ORDERED_BY}
 * @type {Set.<string>>}
 */
const LIST_OPTIONS_VALUES: Set<string> = new Set(
    ((Object.values(CoreTypes.ORDERED_BY): any): Array<string>)
);

/**
 * An alternative to `Object.keys(o).length` that is more efficient. Running a test loop
 * comparing the two showed less than half the time for the for-loop option. Also, Object.keys
 * creates a temporary array.
 * @private
 * @param {Object} o
 * @returns {number}
 */
const countProperties = function (o: Object): number {
    let count: number = 0;

    for (const prop in o) {
        if (o.hasOwnProperty(prop)) {
            count += 1;
        }
    }

    return count;
};

/**
 * @param {*} thing
 * @returns {boolean}
 */
function isObject (thing: mixed): boolean %checks {
    return typeof thing === 'object' && thing !== null;
}

module.exports.isObject = isObject;

/**
 * @param {*} thing
 * @returns {boolean}
 */
function isString (thing: mixed): boolean %checks {
    return typeof thing === 'string';
}

module.exports.isString = isString;

/**
 * @param {*} thing
 * @returns {boolean}
 */
function isNumber (thing: mixed): boolean %checks {
    return typeof thing === 'number';
}

module.exports.isNumber = isNumber;

/**
 * @param {*} thing
 * @returns {boolean}
 */
function isFunction (thing: mixed): boolean %checks {
    return typeof thing === 'function';
}

module.exports.isFunction = isFunction;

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
 *
 * @param {*} thing An argument that can be of any type
 * @returns {boolean} True if the argument is a SHA-256 lowercase hexadecimal string, false if not
 */
function isHash (thing: mixed): boolean %checks {
    return isString(thing) && CRYPTO_HASH_RE.test(thing);
}

module.exports.isHash = isHash;

/**
 * The function returns the given value after making sure it is a SHA-256 hexadecimal string. It
 * throws a TypeError if this is not the case.
 * @param {*} value
 * @returns {SHA256Hash}
 * @throws {TypeError}
 */
module.exports.ensureHash = function (value: mixed): SHA256Hash {
    if (isHash(value)) {
        return ((value: any): SHA256Hash);
    }

    throw new TypeError(`Value "${JSON.stringify(value)}" is not a SHA-256 hash`);
};

/**
 * This is a thorough yet loose type check: If the minimum expected properties (type, hash and/or
 * id) are present and of the correct type true is returned. There is no check of additional
 * properties. The actual Reference object properties are checked, however.
 * FUNCTION: This must be a function declaration or Flow will have issues with "%checks", which
 * declares this a function that does type refinement.
 * @param {*} thing Any value
 * @returns {boolean} True if the given value is a ONE Reference object
 */
function isReferenceObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'Reference' &&
        isHash(thing.hash);
}

module.exports.isReferenceObject = isReferenceObject;

/**
 * This is a refinement of the `isReferenceObject` check that also checks that the `id` property
 * but no `hash` property is present.
 * @param {*} thing Any value
 * @returns {boolean} True if the given value is a ONE ID Reference object
 */
function isReferenceToIdObject (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        thing.type === 'ReferenceToId' &&
        isHash(thing.idHash);
}

module.exports.isReferenceToIdObject = isReferenceToIdObject;

/**
 * The function returns the given value after making sure it is a ONE Reference object to a
 * concrete versioned or unversioned object. It throws a TypeError if this is not the case.
 * @param {*} value
 * @returns {ReferenceObj} Returns the ONE Reference object
 * @throws {TypeError}
 */
module.exports.ensureReferenceObject = function (value: mixed): ReferenceObj {
    if (isReferenceObject(value)) {
        return ((value: any): ReferenceObj);
    }

    throw new TypeError(`Value "${JSON.stringify(value)}" is not a ONE Reference object`);
};

/**
 * The function returns the given value after making sure it is a ONE ID Reference object. It
 * throws a TypeError if this is not the case.
 * @param {*} value
 * @returns {ReferenceToIdObj} Returns the ONE ID Reference object
 * @throws {TypeError}
 */
module.exports.ensureReferenceToIdObject = function (value: mixed): ReferenceToIdObj {
    if (isReferenceToIdObject(value)) {
        return ((value: any): ReferenceToIdObj);
    }

    throw new TypeError(`Value "${JSON.stringify(value)}" is not a ONE ID Reference object`);
};

/**
 * @param {*} thing
 * @returns {boolean}
 */
function isSimpleReadStream (thing: mixed): boolean %checks {
    return isObject(thing) &&
        isFunction(thing.pause) &&
        isFunction(thing.resume) &&
        isFunction(thing.cancel) &&
        thing.promise instanceof Promise &&
        (thing.encoding === undefined || thing.encoding === 'base64' || thing.encoding === 'utf8') &&
        (thing.ondata === null || isFunction(thing.ondata));
}

module.exports.isSimpleReadStream = isSimpleReadStream;

/**
 * Checks for {@link FileCreation} objects. They are used to return the result of saving BLOBs
 * and CLOBs to storage.
 * @param {*} thing
 * @returns {boolean}
 */
function isFileCreationResult (thing: mixed): boolean %checks {
    return isObject(thing) &&
        countProperties(thing) === 2 &&
        isHash(thing.objHash) &&
        isString(thing.status) &&
        StorageBaseCommon.FILE_CREATION_STATUS_VALUES.has(thing.status);
}

module.exports.isFileCreationResult = isFileCreationResult;


// When using nested objects the rule with have a "rule" array property with sub-rules for the
// nested object (not "included object" - that's a whole ONE object). When a property contains a
// nested object instead of a value only those other rule properties make sense:
const ALLOWED_WITH_NESTED_RULES: Set<string> = new Set([
    'type', 'itemprop', 'list', 'rule', 'optional'
]);


const recipeRuleObj: Void<RecipeObj> = CoreTypes.RECIPES.get('RecipeRule');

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
 * @private
 * @param {string} objType The type name of the Recipe the rule belongs to
 * @param {RecipeRuleObj} thing The particular rule to check
 * @param {number} [index=0] The position in the array of rules that is the entire recipe, used
 * to produce more useful error messages
 * @param {boolean} [isNested]
 * @returns {RecipeRuleObj} Returns the RecipeRule ONE object
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
function ensureRecipeRuleObj (
    objType: string,
    thing: mixed,
    index: number,
    isNested?: boolean = false
): RecipeRuleObj {
    if (!isObject(thing)) {
        throw new TypeError(`Not an object but "${typeof thing}"`);
    }

    if (thing.type !== 'RecipeRule') {
        throw new TypeError(`Not a "RecipeRule" object but "${String(thing.type)}"`);
    }

    if (isNested && thing.isId !== undefined) {
        throw new TypeError(`Rule #${index} "isId" is set but not allowed in a nested rule`);
    }

    // Make sure there are no additional properties that we don't know (and therefore would not
    // otherwise check)
    for (const prop: string of Object.keys(thing)) {
        if (!KNOWN_RULE_PROPERTIES.has(prop)) {
            throw new TypeError(`Rule #${index} has an unknown property ${prop}`);
        }
    }

    // The only must-have property
    if (!isString(thing.itemprop)) {
        throw new TypeError(
            `Rule #${index}: mandatory "itemprop" must be string but is ${typeof thing.itemprop}`
        );
    }

    if (/[<>\s]+/.test(thing.itemprop)) {
        // Very basic check: We only guard against HTML-breaking characters "<", ">" and whitespace
        throw new TypeError(
            `Rule #${index}: mandatory "itemprop" must not contain <, > or whitespace`
        );
    }

    for (const prop: string of ['makeHref', 'isId', 'clobLink', 'blobLink', 'optional']) {
        if (thing[prop] !== undefined && typeof thing[prop] !== 'boolean') {
            throw new TypeError(
                `Rule #${index}: optional "${prop}" must be boolean but is ${typeof thing[prop]}`
            );
        }
    }

    // $FlowIssue - invalid complaint about thing.list not being "string" (who cares!)
    if (thing.list !== undefined && !LIST_OPTIONS_VALUES.has(thing.list)) {
        throw new TypeError(
            '"list" must be one of undefined, ' + String([...LIST_OPTIONS_VALUES]) +
            ' but is ' + JSON.stringify(thing.list)
        );
    }

    // Flow forces me to be very specific and not rely on "truthy" values for booleans
    if (
        (thing.hashLink === true && objType !== 'Reference') ||
        (thing.idLink === true && objType !== 'ReferenceToId')
    ) {
        throw new TypeError(
            '"hashLink" and/or "idLink" is used, but links to ONE objects - versioned or' +
            ' unversioned - must be done using the builtin "Reference" object type. Use a rule' +
            ' that looks like this ("*" stands for "all types"):\n' +
            '   {\n' +
            '       type: "RecipeRule",\n' +
            '       itemprop: "' + (thing.itemprop: any) + '"\n' +
            '       referenceTo: new Set(["*"])\n' +
            '   }\n\n' +
            'rule: ' + JSON.stringify(thing)
        );
    }

    // Checking against hashLink/idLink is unnecessary because they are disallowed above
    if (thing.clobLink === true && thing.blobLink === true) {
        throw new TypeError('Only one of "clobLink" or "blobLink" can be true');
    }

    if (thing.referenceTo !== undefined && !(thing.referenceTo instanceof Set)) {
        throw new TypeError(
            `Rule #${index}: optional "referenceTo" must be a Set of type strings or "*"`
        );
    }

    if (thing.idReferenceTo !== undefined && !(thing.idReferenceTo instanceof Set)) {
        throw new TypeError(
            `Rule #${index}: optional "idReferenceTo" must be a Set of type strings or "*"`
        );
    }

    if (thing.referenceTo !== undefined && thing.idReferenceTo !== undefined) {
        throw new TypeError(
            `Rule #${index}: Only one of "referenceTo" and "idReferenceTo" can be specified`
        );
    }

    if (thing.valueType !== undefined && !ObjectRecipes.JS_TYPE_STRINGS.has((thing.valueType: any))) {
        throw new TypeError(
            `Rule #${index}: optional "valueType" must be one of ` +
            `${[...ObjectRecipes.JS_TYPE_STRINGS].join(',')} but is ${String(thing.valueType)}`
        );
    }

    if (thing.valueType === 'object' && thing.list !== undefined) {
        throw new TypeError(
            `Rule #${index}: when "valueType" is "object" (i.e. JSON) also setting "list" ` +
            'is useless: You get the entire array stored anyway, just as a single value (JSON); ' +
            JSON.stringify(thing)
        );
    }

    if (
        thing.regexp !== undefined &&
        thing.valueType !== undefined && thing.valueType !== 'string'
    ) {
        throw new TypeError(
            `Rule #${index}: "regexp" can only be used on properties with string values ` +
            JSON.stringify(thing)
        );
    }

    if (thing.regexp !== undefined && Object.prototype.toString.call(thing.regexp) !== '[object RegExp]') {
        throw new TypeError(
            `Rule #${index}: "regexp" is not a RegExp object` +
            JSON.stringify(thing)
        );
    }

    if (
        thing.rule !== undefined &&
        !(
            Array.isArray(thing.rule) &&
            thing.rule.length > 0 &&
            thing.rule.every(
                ((rule: mixed) => isObject(ensureRecipeRuleObj(objType, rule, index, true)))
            )
        )
    ) {
        throw new TypeError(
            `Rule #${index}: optional "rule" must be non-empty array of RecipeRule objects;\n` +
            '  Property "rule": ' + JSON.stringify(thing.rule)
        );
    }

    if (
        Array.isArray(thing.rule) && thing.rule.length > 0 &&
        !Object.keys(thing).every((prop: string): boolean => ALLOWED_WITH_NESTED_RULES.has(prop))
    ) {
        throw new TypeError(
            `Rule #${index}: "rule" can only be combined with [${
                [...ALLOWED_WITH_NESTED_RULES].join(', ')
                }]; All keys: [${Object.keys(thing).join(', ')}]`
        );
    }

    return ((thing: any): RecipeRuleObj);
}

/**
 * @private
 * @param {string} name
 * @param {Array.<RecipeRuleObj>} rules
 * @returns {undefined}
 */
const checkItempropsForDuplicates = function checkItemprops (
    name: string,
    rules: $ReadOnlyArray<RecipeRuleObj>
): void {
    const seen: Set<string> = new Set();

    for (const rule: RecipeRuleObj of rules) {
        if (seen.has(rule.itemprop)) {
            throw new TypeError(
                `itemprop name "${rule.itemprop}" found more than once in rules for "${name}"`
            );
        }

        seen.add(rule.itemprop);

        if (Array.isArray(rule.rule)) {
            // Nested objects form independent namespaces
            checkItempropsForDuplicates(name, rule.rule);
        }
    }
};

/**
 * @param {*} thing
 * @returns {RecipeObj} Returns the Recipe ONE object
 * @throws {TypeError} Throws a TypeError when there is an error in the recipe that our
 * (incomplete) tests detect
 */
module.exports.ensureRecipeObj = function (thing: mixed): RecipeObj {
    if (!isObject(thing)) {
        throw new TypeError(`Not an object but "${typeof thing}"`);
    }

    if (thing.type !== 'Recipe') {
        throw new TypeError(`Not a "Recipe" object but "${String(thing.type)}"`);
    }

    // For Flow
    const name: mixed = thing.name;

    if (!isString(name) || name === '' || /[<>\s]+/.test(name)) {
        // Very basic check: We only guard against HTML-breaking characters "<", ">" and whitespace
        throw new TypeError(
            `Type "${String(name)}" must not be empty or contain <, > or whitespace`
        );
    }

    if (!Array.isArray(thing.rule)) {
        throw new TypeError(`Recipe for "${name}" must be array of RecipeRuleObj`);
    }

    try {
        // For Flow which assumes calling a function could mutate "thing"
        const rules: Array<RecipeRuleObj> = thing.rule.map(
            (rule: mixed, index: number) => ensureRecipeRuleObj(name, rule, index)
        );
        checkItempropsForDuplicates(name, rules);
    } catch (err) {
        err.message += ';\n  Recipe: ' + JSON.stringify(thing);
        throw err;
    }

    return ((thing: any): RecipeObj);
};

/**
 * @param {*} thing Data e.g. from a network connection expected to be of format Array<SHA256Hash>
 * @returns {Array.<SHA256Hash>} Returns the data now confirmed to be of type Array of SHA256Hash
 * @throws {TypeError} Throws a TypeError when the given data is not an array of (only) SHA-256
 * hashes
 */
module.exports.ensureArrayOfSHA256Hash = function (thing: mixed): Array<SHA256Hash> {
    if (Array.isArray(thing) && thing.every(item => isHash(item))) {
        return ((thing: any): Array<SHA256Hash>);
    }

    throw new TypeError('Expected Array<{hash,boolean}>, got ' + JSON.stringify(thing));
};

/**
 * This function aids the type checker (Flow) because it "converts" a string to a
 * OneObjectTypeNames value.
 * @param {string} type Any string
 * @returns {OneObjectTypeNames} Returns the type string which now is guaranteed to be of type
 * OneObjectTypeNames
 * @throws {TypeError} Throw a TypeError if the given type string is not an identifier for a recipe
 */
module.exports.ensureValidObjectTypeName = function (type: string): OneObjectTypeNames {
    if (ObjectRecipes.hasRecipe(type)) {
        // Forced Flow type casting by going through "any"
        return ((type: any): OneObjectTypeNames);
    }

    throw new TypeError(`Detected type "${type}" is not in recipes`);
};
