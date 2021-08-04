/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module contains the functions to convert ONE objects in their Javascript representation
 * to a UTF-8 microdata string, the format ONE objects are stored in and - very important! - from
 * which the SHA-256 representing the ONE object is calculated.
 *
 * ## ABOUT ONE MICRODATA
 *
 * "Recipes" are a collection of rules used to construct microdata strings. ONE microdata
 * *must* be much more finical about syntax than HTML: After all, a crypto-hash of the
 * microdata string is used to identify the object, and identical data must produce an
 * identical crypto-hash!
 *
 * Therefore, in order to ensure that microdata created as representation for data is created
 * exact down to the last character we use *recipes* to transform data into microdata.
 *
 * To remove any ambiguity there is no unnecessary whitespace: ONE microdata HTML is on one
 * line, with one space exactly to separate components within one tag (name, attributes) and no
 * spaces or newlines between tags unless they belong to the encapsulated data (strings).
 *
 * The same rules used to create the microdata string are used to parse them, the module
 * object-recipes.js has the recipes.
 *
 * To get an identical crypto-hash we must also impose an exact order on the items in the
 * microdata string. We do this by using an array instead of a hash to store the rules for the
 * individual items for each ONE object type. The ordering of the array is used during
 * creation and also during parsing of ONE Microdata.
 *
 * A ONE microdata object contains any of these items:
 *   a) simple values (strings - everything that is not a string must be "stringified")
 *   b) simple links: hashes pointing to unspecified files (BLOBs/CLOBs) identified by their
 *      crypto-hash
 *   c) ONE object links: hashes pointing to files containing another ONE microdata object
 *   d) ("imploded form") instead of a link to a ONE object it can contain that object directly.
 *   e) same as d) but it is a direct include, not an imploded reference object
 *
 * The rules to create ONE objects are kept as simple as possible. Data checks are mostly left
 * out of the specification apart from basic "type" tests. The converter will write whatever it
 * gets, as long as there is a rule for it, and it will write it n times or just once depending
 * on if it gets an array or an individual value. Similarly, the parser will read what is there.
 * If an Email ONE object is missing the From address or if it contains two subject fields
 * instead of one is something a higher level module should be concerned about.
 *
 * Any data not found in a rule is ignored (we iterate over the rule-set and then grab the
 * required data from the object).
 *
 * Any rule for which there is no data is ignored, unless it is an ID rule - ID fields are
 * mandatory.
 *
 * RULE MEANINGS: See object-recipes.js, in particular the definition of the JSDoc type
 * {@link RecipeRule}.
 *
 * @module
 */

/**
 * Hash link type identifier strings returned by {@link getHashLinkTypeFromRule}
 * @typedef {'obj'|'id'|'clob'|'blob'} HashLinkTypeStrings
 */
export type HashLinkType = 'obj' | 'id' | 'clob' | 'blob';

import {createError} from './errors';
import {getRecipe, resolveRuleInheritance} from './object-recipes';
import type {OneIdObjectTypes, OneObjectTypes, RecipeRule, ValueType} from './recipes';
import {ID_OBJECT_ATTR} from './util/object';
import {stringify} from './util/sorted-stringify';
import {isHash} from './util/type-checks';
import {isObject, isString} from './util/type-checks-basic';

const BASE_TYPES = ['string', 'number', 'boolean', 'integer', 'stringifiable'];

/**
 * If we save random user/3rd party supplied strings within an HTML document we must escape
 * characters that would cause problems with HTML parsing. The reverse is done in the module
 * doing the opposite conversion from microdata to (Javascript) object.
 *
 * The strings go between HTML tags, for attributes inside HTML tags we would also have to
 * change single and double quote characters because both could be used to enclose the attribute
 * string. Something to keep in mind should ONE microdata ever use attributes.
 *
 * See {@link https://stackoverflow.com/a/7279035/544779}
 * @static
 * @param {string} value - The raw string of a ONE object property value potentially containing
 * characters that would break the HTML parsing of the microdata
 * @returns {string} Returns the string with "<", ">" and "&" characters replaced by their
 * respective HTML entities
 */
export function escapeForHtml(value: string): string {
    return String(value)
        .replace(/&/g, '&amp;') // This must go first! We create new "&" characters next...
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * A tiny wrapper around Array.prototype.sort that only sorts when the sequence does not matter,
 * which means arrays [1, 3, 2] and [2, 1, 3] are the same because they represent a "bag of values"
 * rather than an actual sequence. In this case we have to impose an order ourselves so that the
 * same microdata string is created no matter in which (random) order we get the array.
 * @static
 * @param {string[]} array - MUTATED The string array to be sorted (or not), sorted in place
 * instead of creating a new array for efficiency
 * @param {boolean} [sort=false] - Treat the array as an array and not as an unsorted "bag" of
 * stuff, if the app guarantees that the same data will always be in the exact same order in the
 * array so that the SHA-256 hash of the microdata string representation always is the same
 * @returns {string} Returns a string created from the sorted (or not) array of strings
 */
export function maybeSortAndCreateString(
    array: string[], // MUTATED
    sort: boolean = false
): string {
    return sort ? array.sort().join('') : array.join('');
}

/**
 * Checks that the value of an object property fits the ONE object's recipe's `valueType` property,
 * or `string` if no `valueType` was specified in the recipe.
 * @private
 * @param {*} newVal
 * @param {ValueType} [valueType={type: 'string', string: {}}]
 * @returns {boolean}
 */
function isTypeCorrect(
    newVal: unknown,
    valueType: ValueType = {type: 'string', string: {}}
): {isCorrect: boolean; type: unknown; val: unknown} {
    if (['array', 'bag'].includes(valueType.type)) {
        if (!Array.isArray(newVal)) {
            return {isCorrect: false, type: valueType.type, val: newVal};
        }

        if (valueType.type === 'array') {
            const areItemsTheRightType = newVal.map(val => {
                return isTypeCorrect(val, valueType.array.item);
            });
            const result = areItemsTheRightType.find(iteratedResult => !iteratedResult.isCorrect);

            if (result) {
                return result;
            }
        }

        if (valueType.type === 'bag') {
            const areItemsTheRightType = newVal.map(val => isTypeCorrect(val, valueType.bag.item));
            const result = areItemsTheRightType.find(iteratedResult => !iteratedResult.isCorrect);

            if (result) {
                return result;
            }
        }
    }

    if (['string'].includes(valueType.type)) {
        if (typeof newVal !== 'string') {
            return {isCorrect: false, type: valueType.type, val: newVal};
        }
    }

    if (valueType.type === 'integer' && !Number.isInteger(newVal)) {
        return {isCorrect: false, type: valueType.type, val: newVal};
    }

    if (valueType.type === 'number' && typeof newVal !== 'number') {
        return {isCorrect: false, type: valueType.type, val: newVal};
    }

    if (valueType.type === 'boolean' && typeof newVal !== 'boolean') {
        return {isCorrect: false, type: valueType.type, val: newVal};
    }

    // Check hash format validity: While this is an additional cost writing a string
    // that is not a hash would only get caught with an obscure "could not parse" error
    // when trying to read such an object, because the microdata-to-object parser
    // expects these links to be of exactly the fixed size of a hash (64 characters for
    // SHA-256).
    if (
        ['referenceToObj', 'referenceToId', 'referenceToBlob', 'referenceToClob'].includes(
            valueType.type
        ) &&
        !isHash(newVal)
    ) {
        return {isCorrect: false, type: valueType.type, val: newVal};
    }

    if (valueType.type === 'map') {
        if (!(newVal instanceof Map)) {
            return {isCorrect: false, type: valueType.type, val: newVal};
        }

        const mapKeys = Array.from(newVal.keys());
        const areItemsTheRightType = mapKeys.map(key => {
            const mapValues = newVal.get(key);
            return (
                isTypeCorrect(mapValues, valueType.map.value) &&
                isTypeCorrect(key, valueType.map.key)
            );
        });
        const result = areItemsTheRightType.find(iteratedResult => !iteratedResult.isCorrect);

        if (result) {
            return result;
        }
    }

    if (valueType.type === 'set') {
        if (!(newVal instanceof Set)) {
            return {isCorrect: false, type: valueType.type, val: newVal};
        }

        const arr = [...newVal];

        const areItemsTheRightType = arr.map(val => isTypeCorrect(val, valueType.set.item));
        const result = areItemsTheRightType.find(iteratedResult => !iteratedResult.isCorrect);

        if (result) {
            return result;
        }
    }

    if (valueType.type === 'object') {
        if (typeof newVal !== 'object') {
            return {isCorrect: false, type: valueType.type, val: newVal};
        }

        const objectKeys = Object.keys(newVal as Record<string, unknown>);
        const index = objectKeys.indexOf('$type$');

        if (index > -1) {
            objectKeys.splice(index, 1);
        }

        const areItemsTheRightType = valueType.object.map(rule => {
            const foundTypeForKey = objectKeys.find(key => rule.itemprop === key);

            if (!foundTypeForKey) {
                // @todo be more specific
                return {isCorrect: false, type: valueType.type, val: rule.itemprop};
            }

            // @ts-ignore
            return isTypeCorrect(newVal[foundTypeForKey], foundTypeForKey.type);
        });

        const result = areItemsTheRightType.find(iteratedResult => !iteratedResult.isCorrect);

        if (result) {
            return result;
        }
    }

    if (valueType.type === 'stringifiable') {
        return {isCorrect: true, type: valueType.type, val: newVal};
    }

    return {isCorrect: true, type: valueType.type, val: newVal};
}

/**
 * @static
 * @param {RecipeRule} rule
 * @returns {"obj" | "id" | "clob" | "blob" | void}
 */
export function getHashLinkTypeFromRule(rule: RecipeRule): HashLinkType | void {
    return rule.type?.type === 'referenceToObj'
        ? 'obj'
        : rule.type?.type === 'referenceToId'
        ? 'id'
        : rule.type?.type === 'referenceToBlob'
        ? 'blob'
        : rule.type?.type === 'referenceToClob'
        ? 'clob'
        : undefined;
}

/**
 * Called at the end of convertValue if the value is a basic type. It converts basic types - i.e.
 * everything other than included ONE objects or nested objects - to microdata. If a value is an
 * object make sure the rule expects one.
 * @private
 * @param {RecipeRule} rule - A rule **with inheritance already resolved** (property `inheritFrom`)
 * @param givenValues
 * @param {Array<(string|number|object)>} values
 * @returns {string} microdata (HTML)
 * @throws {Error}
 */
function convertBasicType(rule: Readonly<RecipeRule>, givenValues: readonly any[] | any): string {
    const hashLinkType = getHashLinkTypeFromRule(rule);

    const typeCheckResult = isTypeCorrect(givenValues, rule.type);

    // After this check we don't need to look at the actual type of the value
    // because we will already have established that they are of the type expected for
    // the given rule (the given itemprop)
    if (!typeCheckResult.isCorrect) {
        if (
            ['referenceToObj', 'referenceToId', 'referenceToBlob', 'referenceToClob'].includes(
                typeCheckResult.type as string
            )
        ) {
            throw createError('O2M-CBAS0', {itemprop: rule.itemprop, val: typeCheckResult.val});
        }

        if (typeCheckResult.type === 'object') {
            throw createError('O2M-CVAL2', {
                itemprop: typeCheckResult.val,
                rule,
                val: typeCheckResult.val
            });
        }

        throw createError('O2M-CBAS1', {
            itemprop: rule.itemprop,
            type: typeCheckResult.type,
            val: typeCheckResult.val
        });
    }

    // Wrap all non-list values in an array
    // 1. If value is a single item, make it an array so that it has a "map" function. This way we
    //    don't need to differentiate between individual and array values - the output for both is
    //    the same except for being multiplied.
    // 2. If the value is an "object" The whole value is JSON.stringified as-is, so there only
    //    is a single value (lists are disallowed for this value type). Since that value can be
    //    an array the first condition would be triggered and the wrapping for all non-list
    //    values would not take place.
    const values = Array.isArray(givenValues) ? givenValues : [givenValues];

    return maybeSortAndCreateString(
        values.map((val, index) => {
            // Our policy: Keep the function parameter immutable. Kind of cosmetic in this case.
            let newVal = val;

            // The rule must say this is an object (or the isTypeCorrect check above failed) -
            // but it must also actually BE an object. If it's just a regular type let its
            // implicitly called toString() method do the job.
            if (rule.type && isObject(newVal)) {
                newVal = stringify(newVal);

                // switch (rule.type.type) {
                //    case 'object':
                //        // Note: We need a deterministic stringify that produces the exact same
                //        // string for similar objects, regardless of object property insertion
                //        // order.
                //        break;
                //
                //    default:
                //        throw createError('O2M-CBAS2', {itemprop: rule.itemprop, val: newVal});
                // }
            } else if (isString(newVal) && rule.object) {
                newVal = stringify(newVal);
            }

            newVal = escapeForHtml(newVal);

            // Example: property "hash" in a Reference object should become a link
            return hashLinkType === undefined
                ? `<span itemprop="${rule.itemprop}">${newVal}</span>`
                : `<a itemprop="${rule.itemprop}" data-type="${hashLinkType}" href="${newVal}">${newVal}</a>`;
        }),
        rule.type && rule.type.type === 'bag'
    );
}

/**
 * Called by convertObject and convertedNestedObject for each "itemprop" for which there is a
 * rule. There may be such a property in the given object or not, here we deal with whatever we
 * find, using the information in the recipe-rule which tells us what we are supposed to find.
 * @private
 * @param {RecipeRule} rule - Link to the recipe to use (defined in this module above). The rule
 * is expected to **have inheritance already resolved** (property `inheritFrom`)
 * @param {Array<(string|number|object|OneObjectTypes)>} val
 * @returns {string}
 * @throws {Error}
 */
export function convertValue(rule: Readonly<RecipeRule>, val: unknown): string {
    // If there is no value for a rule in the recipe then we simply leave out the output for that
    // rule - missing value on the input is reflected in the output. If this is an ID property a
    // missing value is an error.
    if (val === undefined || val === null) {
        // Using an explicit check for clarity, the variable is "boolean | undefined".
        if (rule.isId || rule.optional !== true) {
            throw createError('O2M-CVAL2', {itemprop: rule.itemprop, rule, val});
        }

        return '';
    }

    /*if (
        rule.type &&
        !['array', 'bag'].includes(rule.type.type) &&
        Array.isArray(val) &&
        rule.type.type !== 'stringifiable'
    ) {
        throw createError('O2M-CVAL3', {itemprop: rule.itemprop, rule});
    }*/

    if (rule.type && ['array', 'bag'].includes(rule.type.type) && !Array.isArray(val)) {
        throw createError('O2M-CVAL4', {itemprop: rule.itemprop, rule, val});
    }

    // Our policy: Keep the function parameter immutable - and turn it into an array if it isn't one
    const newValues = val as unknown[];

    // An itemprop for which the recipe rule has a "rule" property (guaranteed to be an array of
    // rules) is an itemprop with a nested object.
    if (Array.isArray(rule.object)) {
        if (!Array.isArray(newValues)) {
            throw createError('O2M-CVAL5', {itemprop: rule.itemprop, rule, val});
        }

        return convertNestedObjects(
            newValues,
            rule.itemprop,
            rule.object,
            rule.type && rule.type.type === 'bag'
        );
    }

    // A single value of type string, number, boolean, regexp, or object. The first four
    // have a usable toString() method, objects have to be stringified.
    return convertBasicType(rule, newValues);
}

/**
 * Nested objects are (plain JS) objects or arrays of objects on a property of the parent
 * object. They are described by an array of {@link RecipeRule} objects in a recipe-rule for a
 * given "itemprop" (object property).
 * @private
 * @param {OneObjectTypes} objects
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @param {RecipeRule[]} rules
 * @param {boolean} [sort] - Treat the array as an array and not as an unsorted "bag" of
 * stuff, if the app guarantees that the same data will always be in the exact same order in the
 * array so that the SHA-256 hash of the microdata string representation always is the same
 * @returns {string}
 * @throws {(Error|Error)}
 */
function convertNestedObjects(
    objects: ReadonlyArray<Record<string, any>>,
    itemprop: string,
    rules: Readonly<RecipeRule[]>,
    sort?: boolean
): string {
    return maybeSortAndCreateString(
        objects.map((obj, idx) => {
            if (!isObject(obj)) {
                throw createError('O2M-CNO1', {itemprop, idx, type: typeof obj, obj});
            }

            return `<span itemprop="${itemprop}">${
                // The string between the enclosing <span ....>...</span> tags with the actual
                // data.
                // NOTE #1: Instead of iterating over the data we iterate (map) over the rules!
                // This means any properties present in the "data" object for which there is no
                // rule is simply ignored. NOTE #2: Each Rule-set is sorted alphabetically by
                // "itemprop", see object-recipes.js, to ensure we get the exact same sequence
                // of rules, leading to the exact same sequence of microdata strings, leading to
                // the same SHA256 hash for the same data.
                rules
                    .map(rule => convertValue(resolveRuleInheritance(rule), obj[rule.itemprop]))
                    .join('')
            }</span>`;
        }),
        sort
    );
}

/**
 * Converts the data for one given ONE object type to microdata by iterating over all rules of
 * the object-type's rule-set for the given type. Note: This means that properties not mentioned
 * in the rule set are simply ignored.
 *
 * Call scenarios:
 *
 * - 1st call: for the overall (outer) object upon start of the conversion process for a given
 * object. Its span-tag frame has no "itemprop".
 *
 * - n-th call(s) (2-step recursive): When inside an object and a property with an included
 * object is discovered as its value. In this case "itemprop" is set to the name of the property
 * the included object is assigned to. The outer <span> frame created for the (sub-) object now
 * gets an attribute <code>itemprop="${itemprop}"</code>.
 *
 *   A) The included object is of any type but "Reference".
 *   B) The included object is of type "Reference", in which case it points to another object and
 *      there are two sub-options:
 *      B.1) Either the reference is a reference, or
 *      B.2) it has been "imploded" and the actual object is included in its place.
 *
 * @private
 * @param {OneObjectTypes} obj
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @param {boolean} [makeIdObject=false] - If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash. This also adds an
 * attribute `data-id-object="true"` to the opening outer `<span>` tag so that we get
 * a different SHA-256 compared to the one we would get for the same object, with the same
 * data properties, but as a normal (non-ID) ONE object.
 * @returns {string}
 * @throws {(Error|Error)}
 */
function convertObject(
    obj: OneObjectTypes | OneIdObjectTypes,
    itemprop: string,
    makeIdObject: boolean = false
): string {
    // The function can be told to create an ID object from a normal one. This way we don't need
    // an extra step of creating a temporary ID-object for any given (full) ONE object on the
    // way to creating an ID hash. By only using ID rules we can use the regular object and
    // because we use the rules to parse the object instead of iterating over all existing
    // object properties all non-ID properties are simply ignored.
    function filterRulesIfIdObj(rules: RecipeRule[]): RecipeRule[] {
        // Not "resolveRuleInheritance(rule)" but "rule" - inherited isId is ignored, ID properties
        // must be defined in the actual recipe and cannot be inherited.
        return makeIdObject ? rules.filter(rule => rule.isId) : rules;
    }

    const rules = filterRulesIfIdObj(getRecipe(obj.$type$).rule);

    // This can happen if we are told to create an ID object but there are no ID rules because the
    // object type is for unversioned objects only. This is a developer error, i.e. it does not
    // depend on user data, only on the code.
    if (makeIdObject && rules.length === 0) {
        throw createError('O2M-COBJ1', {obj});
    }

    // This is used to find properties that are in the object but for which there is no rule in
    // the recipe. Such superfluous properties are reported as errors. If we didn't report it we
    // would just ignore those properties and users (developers)  might be surprised - much later -
    // that data they thought was saved was indeed just ignored.
    // When making an ID object we ignore anything but ID properties though.
    const objProperties = makeIdObject ? new Set() : new Set(Reflect.ownKeys(obj));
    // This ONE object meta property will always be there but never be part of the rules
    objProperties.delete('$type$');

    const microdata = [
        '<span' +
            // The outermost frame enclosing the ONE object does not have an "itemprop" attribute,
            // but an included object does have this attribute in its outer frame.
            (itemprop === '' ? '' : ` itemprop="${itemprop}"`) +
            // What (string) we use does not really matter, but when creating microdata for an ID
            // object we want a different result for the string compared to the microdata of an actual
            // versioned ONE object with only ID properties. The resulting SHA-256 hash now differs
            // from the one we get for that real object. This keeps ID objects (and hashes) "virtual".
            (makeIdObject ? ' ' + ID_OBJECT_ATTR : '') +
            ' itemscope itemtype="//refin.io/' +
            obj.$type$ +
            '">',

        // The string between the enclosing <span ....>...</span> tags with the actual data.
        // NOTE #1: Instead of iterating over the data we iterate over the rules. The (ordered -
        // array of) rules determines the order of properties in the microdata string.
        // NOTE #2: for-loops still are faster than array.map. The other reason to use an
        // "old-fashioned" loop construct is that we can put more into it without the code appearing
        // as "unclean".
        ...rules.map(rule => {
            objProperties.delete(rule.itemprop);
            return convertValue(
                resolveRuleInheritance(rule),
                obj[rule.itemprop as keyof typeof obj]
            );
        }),

        '</span>'
    ].join('');

    if (objProperties.size > 0) {
        throw createError('O2M-COBJ2', {objProperties, obj});
    }

    return microdata;
}

/**
 * Convert the Javascript object representation of a ONE object to microdata following the
 * rules in object-recipes.js. An exception is thrown if there is a problem during the conversion.
 * **Note** Any property not found in a rule is ignored - we iterate over the rules and
 * then check for a property on the object. Also ignored are rules marked as *optional* if there
 * indeed is no data for them.
 * @static
 * @param {OneObjectTypes} obj - A Javascript object describing a ONE object
 * @returns {string} Microdata representation of the object
 * @throws {Error} Throws an `Error` if the mandatory object parameter is missing
 */
export function convertObjToMicrodata(obj: Readonly<OneObjectTypes | OneIdObjectTypes>): string {
    if (!isObject(obj)) {
        throw createError('O2M-CONV');
    }

    return convertObject(obj, '', false);
}

/**
 * Convert the Javascript object representation of a ONE object to ID microdata following the
 * rules in object-recipes.js. An exception is thrown if there is a problem during the conversion.
 * **Note** Any property not found in a rule is ignored - we iterate over the rules and
 * then check for a property on the object. Also ignored are rules marked as *optional* if there
 * indeed is no data for them.
 * @static
 * @param {OneIdObjectTypes} obj - A Javascript object describing a ONE ID object
 * @returns {string} ID Microdata representation of the object
 * @throws {Error} Throws an `Error` if the mandatory object parameter is missing
 */
export function convertObjToIdMicrodata(obj: Readonly<OneIdObjectTypes | OneObjectTypes>): string {
    if (!isObject(obj)) {
        throw createError('O2M-CONV');
    }

    return convertObject(obj, '', true);
}
