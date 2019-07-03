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

import {
    OneIdObjectTypes,
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeRule,
    ValueTypeStrings
} from '@OneCoreTypes';
import {getRecipe, resolveRuleInheritance} from './object-recipes';
import {ORDERED_BY} from './recipes';
import {stringify} from './util/sorted-stringify';
import {getObjTypeName, isHash, isObject} from './util/type-checks';

/**
 * ID objects have an attribute data-id-object="true" in their outer span tag. This replaces
 * the beginning of the outer span tag to make ONE ID object microdata from mere ONE object
 * data. The purpose of the (never written, purely virtual!) attribute is to make ID objects
 * and ID hashes different from the hash of an ordinary ONE object that happens to have only
 * the properties that also are ID properties, so that no (concrete) ONE object's SHA-256 is
 * the same as its ID hash.
 *
 * Normal object:
 *
 *   `<span itemScope itemType="http://refin.io/MyType">...</span>`
 *
 * ID object (purely virtual):
 *
 *   `<span data-id-object="true" itemScope itemType="http://refin.io/MyType">...</span>`
 *
 * @static
 * @type {'data-id-object="true"'}
 */
export const ID_OBJECT_ATTR = 'data-id-object="true"';

const REFERENCE = 'Reference';
const REFERENCE_TO_ID = 'ReferenceToId';
const BASE_TYPES = new Set(['string', 'number', 'boolean']);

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
 * @private
 * @param {('Reference'|'ReferenceToId')} refType
 * @param {OneObjectTypeNames} type
 * @param {OneObjectTypes[]} objects
 * @returns {TypeError}
 */
function createError(
    refType: 'Reference' | 'ReferenceToId',
    type: OneObjectTypeNames,
    objects: ReadonlyArray<OneObjectTypes>
): TypeError {
    return new TypeError(
        `Expected "${refType}", got "${type}": ${stringify(objects)}\n` +
            'If this is an IMPLODED OBJECT explode it first'
    );
}

/**
 * Convert an array of ONE object(s) of the type(s) specified in rule.referenceTo (for directly
 * included objects) or in rule.referenceTo (for imploded reference objects) to microdata. Test
 * each value if it violates the types specified in the rule.
 * @private
 * @param {RecipeRule} rule - A rule **with inheritance already resolved** (property
 * `inheritFromNamedRule`)
 * @param {OneObjectTypes[]} objects
 * @returns {string} microdata (HTML)
 * @throws {Error}
 */
function convertIncludedObject(
    rule: Readonly<RecipeRule>,
    objects: ReadonlyArray<OneObjectTypes>
): string {
    return maybeSortAndCreateString(
        // Just how we sort does not matter at all, as long as it is consistent. Sorting the
        // strings created from the value instead of the value is _far_ easier! Without sorting
        // the same set of value can lead to different ONE objects and different crypto-hashes.
        // MailParser, for example, delivers the list of To: addresses of an email in a
        // different order each time it is called - on the same email. Since we can't rely on
        // the order within arrays given to us we just sort here.
        objects.map(obj => {
            // Test the type of imploded-representation objects replacing a "Reference"
            // object: Either it is the "Reference" object itself, or one of the types it
            // can point to.
            // !rule.referenceTo.has('*') && !rule.referenceTo.has(obj.type)
            if (rule.referenceTo instanceof Set && obj.type !== REFERENCE) {
                throw createError(REFERENCE, obj.type, objects);
            }

            // Test the type of imploded-representation objects replacing a "Reference"
            // object: Either it is the "Reference" object itself, or one of the types it
            // can point to.
            // !rule.idReferenceTo.has('*') && !rule.idReferenceTo.has(obj.type)
            if (rule.idReferenceTo instanceof Set && obj.type !== REFERENCE_TO_ID) {
                throw createError(REFERENCE_TO_ID, obj.type, objects);
            }

            // Recursion: Call the function that called the function that called us for the
            // included object. An itemprop="..." attribute will be added to its outer <span>
            // tag.
            return convertObject(obj, rule.itemprop);
        }),
        rule.list !== ORDERED_BY.APP
    );
}

/**
 * Checks that the value of an object property fits the ONE object's recipe's `valueType` property,
 * or `string` if no `valueType` was specified in the recipe.
 * @private
 * @param {*} newVal
 * @param {ValueTypeStrings} [valueType='string']
 * @returns {boolean}
 */
function isTypeCorrect(newVal: unknown, valueType: ValueTypeStrings = 'string'): boolean {
    // This should work on anything since the value is stringified (using our sorted-stringified)
    if (valueType === 'object') {
        return true;
    }

    if (valueType === 'regexp' && getObjTypeName(newVal) === 'RegExp') {
        return true;
    }

    if (valueType === 'Map' && getObjTypeName(newVal) === 'Map') {
        return true;
    }

    if (valueType === 'Set' && getObjTypeName(newVal) === 'Set') {
        return true;
    }

    // Generously accept that the automatic toString() conversion performed by Javascript works
    // for those types when we create our microdata string and put this value in there
    if (
        valueType === 'string' &&
        (BASE_TYPES.has(typeof newVal) || newVal === null || newVal === undefined)
    ) {
        return true;
    }

    // The basic types can be checked with "typeof"
    return BASE_TYPES.has(valueType) && typeof newVal === valueType;
}

/**
 * Convert basic types - i.e. everything other than included ONE objects or nested objects - to
 * microdata. If a value is an object make sure the rule expects one.
 * @private
 * @param {RecipeRule} rule - A rule **with inheritance already resolved** (property
 * `inheritFromNamedRule`)
 * @param {Array<(string|number|object)>} values
 * @returns {string} microdata (HTML)
 * @throws {Error}
 */
function convertBasicType(rule: Readonly<RecipeRule>, values: ReadonlyArray<any>): string {
    return maybeSortAndCreateString(
        values.map(val => {
            // After this check we don't need to look at the actual type of the value any more,
            // because we will already have established that they are of the type expected for
            // the given rule (the given itemprop)
            if (!isTypeCorrect(val, rule.valueType)) {
                throw new TypeError(
                    `Value for itemprop "${rule.itemprop}" should be type "` +
                        (rule.valueType ? rule.valueType : 'string') +
                        '", Value: ' +
                        stringify(val)
                );
            }

            // Our policy: Keep the function parameter immutable
            let newVal = val;

            // The rule must say this is an object (or the isTypeCorrect check above failed) -
            // but it must also actually BE an object. If it's just a regular type let its
            // implicitly called toString() method do the job.
            if (isObject(newVal)) {
                switch (rule.valueType) {
                    case 'regexp':
                        // Regular expressions are objects but have an adequate toString() method
                        newVal = newVal.toString();
                        break;

                    case 'Map':
                    case 'Set':
                    case 'object':
                        // Note: We need a deterministic stringify that produces the exact same
                        // string for similar objects, regardless of object property insertion
                        // order.
                        newVal = stringify(newVal);
                        break;

                    default:
                        throw new TypeError(
                            `Unexpected object as value for itemprop "${rule.itemprop}": ` +
                                '", Value: ' +
                                stringify(newVal)
                        );
                }
            }

            // Check hash format validity: While this is an additional cost writing a string that
            // is not a hash would only get caught with an obscure "could not parse" error when
            // trying to read such an object, because the microdata-to-object parser expects these
            // links to be of exactly the fixed size of a hash (64 characters for SHA-256).
            if (
                (rule.hashLink || rule.idLink || rule.clobLink || rule.blobLink) &&
                !isHash(newVal)
            ) {
                throw new TypeError(`Property "${rule.itemprop}" is not a valid hash: "${newVal}"`);
            }

            if (
                rule.regexp !== undefined &&
                // Skip RegExp test if the value is optional and undefined
                ((newVal === undefined && rule.optional) || !rule.regexp.test(newVal))
            ) {
                throw new TypeError(
                    `Property "${
                        rule.itemprop
                    }" value "${newVal}" does not match RegExp ${rule.regexp.toString()}`
                );
            }

            newVal = escapeForHtml(newVal);

            // Example: property "hash" in a Reference object should become a link
            return rule.makeHref
                ? `<a itemprop="${rule.itemprop}" href="${newVal}">${newVal}</a>`
                : `<span itemprop="${rule.itemprop}">${newVal}</span>`;
        }),
        rule.list !== ORDERED_BY.APP
    );
}

/**
 * @private
 * @param {RecipeRule} rule - Link to the recipe to use (defined in this module above). The rule
 * is expected to **have inheritance already resolved** (property `inheritFromNamedRule`)
 * @param {Array<(string|number|object|OneObjectTypes)>} val
 * @returns {string}
 * @throws {Error}
 */
function convertValue(rule: Readonly<RecipeRule>, val: unknown): string {
    // If there is no value for a rule in the recipe then we simply leave out the output for that
    // rule - missing value on the input is reflected in the output. If this is an ID property a
    // missing value is an error.
    if (val === undefined || val === null) {
        // Using an explicit check for clarity, the variable is "boolean | undefined".
        if (rule.isId || rule.optional !== true) {
            throw new Error(
                `Mandatory property "${rule.itemprop}" missing; Rule: ` +
                    stringify(rule) +
                    ';\nValue: ' +
                    stringify(val)
            );
        }

        return '';
    }

    if (rule.list === undefined && Array.isArray(val) && rule.valueType !== 'object') {
        throw new Error(
            `Property "${rule.itemprop}" should not be array; Rule: ${stringify(rule)}`
        );
    }

    if (rule.list !== undefined && !Array.isArray(val)) {
        throw new Error(`Property "${rule.itemprop}" should be an array; Rule: ${stringify(rule)}`);
    }

    // Our policy: Keep the function parameter immutable - and turn it into an array if it isn't one
    let newValues = val as unknown[];

    // Wrap all non-list values in an array
    // 1. If value is a single item, make it an array so that it has a "map" function. This way we
    //    don't need to differentiate between individual and array values - the output for both is
    //    the same except for being multiplied.
    // 2. If the value is an "object" The whole value is JSON.stringified as-is, so there only
    //    is a single value (lists are disallowed for this value type). Since that value can be
    //    an array the first condition would be triggered and the wrapping for all non-list
    //    values would not take place.
    if (!Array.isArray(newValues) || rule.valueType === 'object') {
        newValues = [newValues];
    }

    // If rule.[id]referenceTo is not a Set object just let it crash and burn - such an error of
    // broken recipe rule-sets should only happen during development.
    if (
        rule.referenceTo instanceof Set ||
        rule.idReferenceTo instanceof Set ||
        rule.blobReference ||
        rule.clobReference
    ) {
        // Include another ONE object. We expect the value to be an array of objects of the
        // types given in the rule.
        return convertIncludedObject(rule, newValues);
    }

    if (Array.isArray(rule.rule)) {
        // Similar to "referenceTo", but instead of the rules of another ONE object the rules
        // are included in our own recipe, and the included object has no "type"
        return convertNestedObjects(
            newValues,
            rule.itemprop,
            rule.rule,
            rule.list !== ORDERED_BY.APP
        );
    }

    // A single value of type string, number, boolean, regexp, or object. The first four
    // have a usable toString() method, objects have to be stringified.
    return convertBasicType(rule, newValues);
}

/**
 * @private
 * @param {OneObjectTypes} objects
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @param {RecipeRule[]} rules
 * @param {boolean} [sort] - Treat the array as an array and not as an unsorted "bag" of
 * stuff, if the app guarantees that the same data will always be in the exact same order in the
 * array so that the SHA-256 hash of the microdata string representation always is the same
 * @returns {string}
 * @throws {(Error|TypeError)}
 */
function convertNestedObjects(
    objects: ReadonlyArray<Record<string, any>>,
    itemprop: string,
    rules: Readonly<RecipeRule[]>,
    sort?: boolean
): string {
    return maybeSortAndCreateString(
        objects.map(obj => {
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
 * used, so the resulting microdata can be used to calculate an ID hash.
 * @returns {string}
 * @throws {(Error|TypeError)}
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
        return makeIdObject ? rules.filter(rule => resolveRuleInheritance(rule).isId) : rules;
    }

    const rules = filterRulesIfIdObj(getRecipe(obj.type).rule);

    // This can happen if we are told to create an ID object but there are no ID rules because the
    // object type is for unversioned objects only. This is a developer error, i.e. it does not
    // depend on user data, only on the code.
    if (makeIdObject && rules.length === 0) {
        throw new TypeError(`Cannot make ID object from unversioned obj. ${stringify(obj)}`);
    }

    // This is used to find properties that are in the object but for which there is no rule in
    // the recipe. Such superfluous properties are reported as errors. If we didn't report it we
    // would just ignore those properties and users (developers)  might be surprised - much later -
    // that data they thought was saved was indeed just ignored.
    // When making an ID object we ignore anything but ID properties though.
    const objProperties = makeIdObject ? new Set() : new Set(Reflect.ownKeys(obj));
    // This ONE object meta property will always be there but never be part of the rules
    objProperties.delete('type');

    // Using string[].join('') to create a string from parts still (usually) is faster than
    // concatenating piece by piece. It depends on if the runtime realizes what's going on and
    // internally allocates a much larger space with room to grow, otherwise string + string is
    // slow because it has to reallocate and copy memory; array of pointer to string is easier
    // because the individual pieces can be anywhere on the heap, so no copying, only allocating
    // exactly the space for each piece and at the end the now known space for the final string.
    // Because of this it looks to me like the array method will always be more predictable and
    // in most cases not less fast and efficient than simple string concatenation but better.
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
            ' itemscope itemtype="http://refin.io/' +
            obj.type +
            '">'
    ];

    // The string between the enclosing <span ....>...</span> tags with the actual data.
    // NOTE #1: Instead of iterating over the data we iterate (map) over the rules! This
    // means any properties present in the "data" object for which there is no rule is simply
    // ignored.
    // NOTE #2: Each Rule-set is sorted alphabetically by "itemprop", see object-recipes.js,
    // to ensure we get the exact same sequence of rules, leading to the exact same sequence
    // of microdata strings, leading to the same SHA256 hash for the same data.
    // NOTE #3: for-loops still are faster than array.map. The other reason to use an
    // "old-fashioned" loop construct is that we can put more into it without the code appearing
    // as "unclean".
    for (const rule of rules) {
        objProperties.delete(rule.itemprop);
        microdata.push(
            convertValue(resolveRuleInheritance(rule), obj[rule.itemprop as keyof typeof obj])
        );
    }

    if (objProperties.size > 0) {
        throw new Error(
            `Object has properties not in the recipe: ${[...objProperties].join(', ')}; ${stringify(
                obj
            )}`
        );
    }

    microdata.push('</span>');

    return microdata.join('');
}

/**
 * Convert the Javascript object representation of a ONE object to microdata following the
 * rules in object-recipes.js. An exception is thrown if there is a problem during the conversion.
 * **Note** Any property not found in a rule is ignored - we iterate over the rules and
 * then check for a property on the object. Also ignored are rules marked as *optional* if there
 * indeed is no data for them.
 * @static
 * @param {OneObjectTypes} obj - A Javascript object describing a ONE object
 * @param {boolean} [makeIdObject=false] - If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash. This also adds an
 * additional attribute `data-id-object="true"` to the opening outer `<span>` tag so that we get
 * a different SHA-256 compared to the one we would get for the same object, with the same
 * data properties, but as a normal (non-ID) ONE object.
 * @returns {string} Microdata representation of the object
 * @throws {(Error|TypeError)} Throws a `TypeError` if the mandatory object parameter is missing
 */
export function convertObjToMicrodata(
    obj: Readonly<OneObjectTypes | OneIdObjectTypes>,
    makeIdObject: boolean = false
): string {
    if (!isObject(obj)) {
        throw new TypeError('Parameter must be an object');
    }

    return convertObject(obj, '', makeIdObject);
}
