/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The modules provides the convertMicrodataToObject() function that parses ONE object microdata
 * and returns a Javascript object representing the data. You can find examples in
 * `<PROJECT_HOME>/test/microdata-to-object-test.js`
 *
 * ## Main export: Function ' convert'
 *
 * **The `convert` function is the main export of this module**, all other exports are for
 * low-level performance optimizations that an application probably should not deal with.
 *
 * For example, this minimal Person object with just an email address is converted to the object
 * below:
 *
 * ```javascript
 * import {convertMicrodataToObject} from 'one.core/lib/microdata-to-object');
 *
 * console.log(
 *   convertMicrodataToObject(
 *     '<span itemscope itemtype="http://refin.io/Person">' +
 *       '<span itemprop="email">foo@bar.com</span>' +
 *       '<span itemprop="name">Foo Bar</span>' +
 *     '</span>'
 *    )
 *  );
 * ```
 * Output:
 * ```
 * {
 *   type: "Person",
 *   email: "foo@bar.com",
 *   name: "Foo Bar"
 * }
 * ```
 *
 * When parsing microdata the primary thing the parser looks at actually is not the microdata
 * string - it is the rules in {@link object-recipes.module:ts|object-recipes}. For example,
 * the rules for the `Person` object above could look like in the example below. Rules are
 * described in {@link RecipeRule}.
 *
 * ```javascript
 * Person: [
 *   {
 *     // <span itemprop="email">foo@bar.com</span>
 *     itemprop: 'email',
 *     isId: true
 *   },
 *   {
 *     // <span itemprop="name">Foo Bar</span>
 *     itemprop: 'name'
 *   }
 * ],
 * ```
 *
 * When parsing microdata the parser iterates over the (ordered) sequence of rules. This tells
 * the parser exactly what character(s) it should expect, and if the input string cannot be
 * matched to the expectation the conversion fails with an error. There also is no room for
 * any additional white-space or line-breaks, since every single unexpected character would
 * change the SHA-256 hash of the microdata.
 *
 * ## Other exports
 *
 * In addition to the main conversion function the module also exports the converter's component
 * function, each responsible for part of a microdata object, so that other modules can use them
 * to parse sections of microdata without doing a full conversion of the entire object.
 *
 * It is important to note that those functions were written first of all for this module, and
 * that exposing them via exports was an afterthought - quite deliberately. You notice this in
 * the list of parameters that they require, which are optimized for the beginning-to-end
 * one-step parsing of an entire microdata ONE object without copying strings.
 *
 * Each component function is always given the full microdata string *plus a position
 * (number)*. Each function expects to find what it is told to look for at the exact position
 * that it was given! That means any outside function calling, for example, `parseValue` must
 * first find the correct position on its own and only then call `parseValue`. This is not a
 * disadvantage for performance, there is no way around searching through the microdata to find
 * that location in any case, and you still bypass the full microdata-to-object converter which
 * would parse every item up to that point.
 *
 * For example, this is how you could extract a single value in a long microdata object:
 *
 * The example uses a `OneTest$KeyValueMap` object that could be defined using these rules
 *
 * ```javascript
 * [
 *    { itemprop: 'name' },
 *    { itemprop: 'keyJsType' },
 *    { itemprop: 'valueJsType' },
 *    {
 *        itemprop: 'item',
 *        list: 'orderedByApp',
 *        rule: [
 *          {
 *            itemprop: 'key'
 *          },
 *          {
 *            itemprop: 'value',
 *            list: CoreTypes.ORDERED_BY.ONE
 *          }
 *        ]
 *    }
 * ]
 * ```
 *
 * ```javascript
 * import * as MicrodataToObject from 'one.core/lib/microdata-to-object';
 *
 * // The parser requires the recipes used to construct the ONE objects
 * import * as ObjectRecipes from './object-recipes';
 *
 * // We need the rule that constructed the property we want - note that this is part of the
 * // nested "item" object in the OneTest$KeyValueMap recipe OneTest$KeyValueMap, defined above
 * const ValueRule = {
 *   itemprop: 'value',
 *   list: CoreTypes.ORDERED_BY.ONE
 * };
 *
 * const microdata =
 * '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">',
 *   '<span itemprop="name">MyKey =&gt; RandomText</span>' +
 *   '<span itemprop="keyJsType">number</span>' +
 *   '<span itemprop="valueJsType">string</span>' +
 *   '<span itemprop="item">' +
 *     '<span itemprop="key">someKey1</span>' +
 *     '<span itemprop="value">Foo text for key #1</span>' +
 *   '</span>' +
 *   '<span itemprop="item">' +
 *     '<span itemprop="key">someKey2</span>' +
 *     '<span itemprop="value">Why are there so many bananas in the pool?</span>' +
 *   '</span>' +
 *   '<span itemprop="item">' +
 *     '<span itemprop="key">someKey3</span>' +
 *     '<span itemprop="value">This man\'s name: Einstein</span>' +
 *   '</span>' +
 * '</span>';
 *
 * const searchKey = 'someKey2';
 * const searchString = '<span itemprop="key">' + searchKey + '</span>';
 *
 * // IMPORTANT: Position must be on the value following the key, because that is what we want!
 * // The parse function will fail if the string at the given position does not start with
 * // <span itemprop="value">
 * const position = microdata.indexOf(searchString) + searchString.length;
 *
 * const {value} = MicrodataToObject.parseValue(microdata, position, ValueRule);
 *
 * console.log(value);
 * ```
 * Output:
 * ```
 * Why are there so many bananas in the pool?
 * ```
 * @module
 */

/**
 * This type is used in the ONE microdata parsing modules, first of all in
 * {@link microdata-to-object.module:ts|microdata-to-object}.
 *
 * It is used to store the last value that a particular parser sub-function successfully parsed
 * (if any) as well as the position in the microdata string up to which parsing has advanced.
 *
 * ### Programming style notes:
 *
 * The context object makes the parse functions impure, since the parsing position is stored on
 * the outside. The reason is that we wanted to avoid a complex return type for the parse
 * functions: The parsed value plus the position would both have to be returned, which means an
 * object or array-object (tuple) would have to be created to box the return values. As an
 * optimization, to save on object creations (especially with embedded platform JS runtimes in
 * mind), we create an external object which gets passed into the parse functions as a pointer
 * and whose `position` property is mutated.
 *
 * Most people would make the whole parser a class and use `this` as the context object. We
 * chose to be explicit throughout one.core, which avoids `this` binding issues if an individual
 * parsing function is to be used standalone (since we export a number of those individual
 * partial parser functions that parse only a small section).
 * @global
 * @typedef {Object} ParseContext
 * @property {string} html - Read-only property pointing to the microdata string being parsed
 * @property {number} position - **MUTATED** - The position in the microdata string up to which
 * parsing got so far
 */
export interface ParseContext {
    readonly html: string;
    position: number;
}

import {
    AnyObject,
    OneObjectInterfaces,
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeRule
} from '@OneCoreTypes';
import {ensureValidTypeName, getRecipe, resolveRuleInheritance} from './object-recipes';
import {isHash, isString} from './util/type-checks';

/**
 * Strings saved inside microdata had to have some special characters replaced (see
 * {@link https://stackoverflow.com/a/7279035/544779}.
 * This is the reverse of what we did when creating microdata strings in function
 * `escapeHtml()` of module {@link object-to-microdata.module:ts|object-to-microdata}
 * @static
 * @param {string} html - A string that needs to be HTML-escaped
 * @returns {string} Returns the HTML-escaped string
 */
export function unescapeFromHtml(html: string): string {
    return String(html)
        .replace(/&gt;/g, '>')
        .replace(/&lt;/g, '<')
        .replace(/&amp;/g, '&');
}

/**
 * @private
 * @param {string} val
 * @returns {string}
 */
function stringToString(val: string): string {
    return unescapeFromHtml(val);
}

/**
 * @private
 * @param {string} val
 * @returns {boolean}
 */
function stringToBoolean(val: string): boolean {
    return unescapeFromHtml(val) === 'true';
}

/**
 * We don't use parseInt or parseFloat because we got exact representations - all
 * numbers were originally Javascript numbers, integer or float, and were written
 * using their own toString() method. So reading and converting them back to a
 * number should work fine with Number(...)
 * @private
 * @param {string} val
 * @returns {number}
 */
function stringToNumber(val: string): number {
    return Number(unescapeFromHtml(val));
}

/**
 * I used https://stackoverflow.com/a/39154413/544779 for inspiration.
 * RegExp as string (regexp.toString()) example: "/ab\/\n/g"
 * @private
 * @param {string} val
 * @returns {RegExp}
 */
function stringToRegexp(val: string): RegExp {
    const flagsPosition = unescapeFromHtml(val).lastIndexOf('/');
    return new RegExp(
        // Exclude the leading and trailing "/" slashes
        unescapeFromHtml(val).substring(1, flagsPosition),
        // Start after the trailing "/" slash
        unescapeFromHtml(val).substring(flagsPosition + 1)
    );
}

/**
 * No try/catch - we *want* this to throw if the JSON is invalid! It makes the
 * entire object invalid, there should not be a ONE object with syntactically
 * wrong data in the first place.
 * @private
 * @param {string} val
 * @returns {*} The returned value is the value encoded in the JSON string
 */
function stringToObject(val: string): unknown {
    return JSON.parse(unescapeFromHtml(val));
}

/**
 * @private
 * @param {string} val
 * @returns {Map<*>}
 */
function stringToMap(val: string): Map<any, any> {
    return new Map(JSON.parse(unescapeFromHtml(val)));
}

/**
 * @private
 * @param {string} val
 * @returns {Set<*>}
 */
function stringToSet(val: string): Set<any> {
    return new Set(JSON.parse(unescapeFromHtml(val)));
}

/**
 * The conversion functions allow us to have non-string types when working with data that
 * is always saved as (microdata) string. Using type meta information stored in the rule-sets in
 * object-recipes.js conversions from microdata (string) to the actual (Javascript) type are
 * performed as part of the microdata-to-object conversion.
 * The function is exported to be used by other modules. For example, the map-helper module uses
 * it to convert dynamic types. Those are not set in the rule-sets but stored with the actual
 * individual object (see map object definitions in the recipes).
 *
 * Programmer note: The advantage of this vs. one big function with a switch/case statement is
 * that the latter cannot be optimized by teh JS runtime (compiled) because the types it returns
 * keep changing all the time. The type signatures of these short functions on the other hand
 * are stable.
 *
 * The conversion functions each take one string argument of unescaped microdata (i.e. "<", ">"
 * and "&" characters written as HTML entities), unescape the microdata string to a regular
 * string with the escaped characters replaced by the actual characters, convert the string to
 * the respective type, and return the result.
 * @static
 * @type {Object}
 * @property {function(string):*} string - (string) => string
 * @property {function(string):*} boolean - (string) => boolean
 * @property {function(string):*} number - (string) => number
 * @property {function(string):*} regexp - (string) => RegExp
 * @property {function(string):*} object - (string) => Object
 * @property {function(string):*} Map - (string) => Map
 * @property {function(string):*} Set - (string) => Set
 */
export const CONVERSION_FUNCTIONS = {
    string: stringToString,
    boolean: stringToBoolean,
    number: stringToNumber,
    regexp: stringToRegexp,
    object: stringToObject,
    Map: stringToMap,
    Set: stringToSet
} as const;

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * If this function cannot find a match it simply returns no value and the starting position.
 * @static
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @param {ParseContext} CONTEXT
 * @returns {undefined|*} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
export function parseValue(rule: RecipeRule, CONTEXT: ParseContext): unknown {
    // When/if needed - not yet, apparently (replaces "rule" in the code)
    // const actualRule: RecipeRule = resolveRuleInheritance(rule);

    let refType: undefined | 'Reference' | 'ReferenceToBlob' | 'ReferenceToClob' | 'ReferenceToId';

    if (rule.referenceTo instanceof Set) {
        refType = 'Reference';
    } else if (rule.idReferenceTo instanceof Set) {
        refType = 'ReferenceToId';
    } else if (rule.blobReference) {
        refType = 'ReferenceToBlob';
    } else if (rule.clobReference) {
        refType = 'ReferenceToClob';
    }

    if (refType !== undefined) {
        return parseInnerObject(new Set([refType]), rule.itemprop, CONTEXT);
    }

    if (Array.isArray(rule.rule)) {
        // A nested object (no "itemscope" and no "itemtype") that is part of the current object.
        return parseNestedData(rule.rule, rule.itemprop, CONTEXT);
    }

    let startStr: string;
    let endStr: string;
    let startStrLen: number;

    // A simple value. An exception is, for example, the value of property "hash" in an included
    // "Reference" sub-object, which uses a link tag with an href attribute. Examples:
    // a) simple value <span itemprop="name">${value}</span>
    // b) reference value <a itemprop="hash" href="${hash}">${hash}</a>
    if (rule.makeHref) {
        startStr = `<a itemprop="${rule.itemprop}" href="`; // ..."> (64 + 2 characters)
        endStr = '</a>';
        startStrLen = startStr.length + 66; // + {hash}"> = 64 + 2
    } else {
        startStr = `<span itemprop="${rule.itemprop}">`;
        endStr = '</span>';
        startStrLen = startStr.length;
    }

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    // TS forces me to be very specific and not rely on "truthy" values for booleans
    const isHashLink: boolean =
        rule.hashLink === true ||
        rule.idLink === true ||
        rule.clobLink === true ||
        rule.blobLink === true;

    const valueStart = CONTEXT.position + startStrLen;

    // Find the end tag (</a> or </span>), but only match the "<" because we might miss
    // errors in the HTML (an unescaped "<").
    const valueEnd = CONTEXT.html.indexOf('<', valueStart);

    // Slice between the end of the opening tag and the beginning of the closing tag.
    // Example: <span itemprop="name">My Name</span> => returns "My Name"
    const valueStr = CONTEXT.html.slice(valueStart, valueEnd);

    if (isHashLink && !isHash(valueStr)) {
        throw new TypeError(`Property "${rule.itemprop}" is not a valid hash: "${valueStr}"`);
    }

    if (!CONTEXT.html.startsWith(endStr, CONTEXT.position + startStrLen + valueStr.length)) {
        // This function does not throw an exception if it cannot find anything at all, but
        // if it finds the start string then it is clear there must be the appropriate end tag.
        throw new Error(
            `Expected end tag ${endStr} not found at ${CONTEXT.position + startStrLen}`
        );
    }

    const value = CONVERSION_FUNCTIONS[rule.valueType || 'string'](valueStr);

    // This _must_ be a string value or somebody managed to sneak an impossible recipe
    // by our Recipe type check. In type-check's ensureRecipeRule() we ensure that a RegExp
    // can only be set for string properties, but we still check if it is a string because the
    // static type checker does not understand that larger context. Plus, extra safety.
    if (
        rule.regexp !== undefined &&
        isString(value) &&
        // Skip RegExp test if the value is optional and undefined
        ((value === undefined && rule.optional) || !rule.regexp.test(value))
    ) {
        throw new TypeError(`Value "${value}" does not match RegExp ${rule.regexp.toString()}`);
    }

    CONTEXT.position += startStrLen + valueStr.length + endStr.length;

    return value;
}

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * @static
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @param {ParseContext} CONTEXT
 * @returns {undefined} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 */
export function parseArrayOfValues(rule: RecipeRule, CONTEXT: ParseContext): void | unknown[] {
    const values = [];

    let value;

    do {
        value = parseValue(rule, CONTEXT);

        if (value !== undefined) {
            values.push(value);
        }
    } while (value !== undefined);

    return values.length === 0 && rule.optional ? undefined : values;
}

/**
 * @private
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {string} itemprop
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
function parseNestedData(
    rules: ReadonlyArray<RecipeRule>,
    itemprop: string,
    CONTEXT: ParseContext
): void | AnyObject {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr = `<span itemprop="${itemprop}">`;

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        // We expect an included nested object. Not finding an object is okay, since all
        // properties are optional (we don't check the mandatory ID-properties because a) we
        // assume such an object can't be written, and b) we return what we find and leave
        // judgment to the caller; be strict when writing data but be lenient when reading).
        return undefined;
    }

    // The nested object to add the parsed data to
    const obj: Record<string, any> = {};

    CONTEXT.position += startStr.length;

    // An old-fashioned loop to reduce overhead (I measured it, last time end of 2018).
    const rulesLength = rules.length;

    for (let i = 0; i < rulesLength; i++) {
        const actualRule = resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        const value =
            actualRule.list === undefined
                ? // Returns one value (string|number|boolean|Object)
                  parseValue(actualRule, CONTEXT)
                : // Returns array of (string|number|boolean|Object)
                  parseArrayOfValues(actualRule, CONTEXT);

        if (value === undefined && actualRule.optional !== true) {
            throw new Error(
                `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
            );
        }

        if (value !== undefined) {
            obj[actualRule.itemprop] = value;
        }
    }

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!CONTEXT.html.startsWith(endStr, CONTEXT.position)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${CONTEXT.position}), Microdata: ${CONTEXT.html}`
        );
    }

    CONTEXT.position += endStr.length;

    return obj;
}

/**
 * Parses only the inner data part of a ONE microdata object, i.e. the outer frame opening span
 * tag has already been parsed and the HTML starting at the given position in  only contains
 * span tags with actual data. This function continues until all rules are exhausted and the last
 * rule ended up finding no matching string (i.e. no matching data value in a span tag with the
 * expected itemprop name).
 * @static
 * @param {OneObjectTypeNames} type - The type was already found by the caller. This function
 * expects it so that it can insert it into the returned object before any data properties so
 * that in the iteration order of Javascript objects implicitly set (for non-numerical
 * properties) through insertion order it gets the first spot. This is for human readers of raw
 * data output, the code does not care.
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
export function parseData<K extends OneObjectTypeNames>(
    type: K,
    rules: ReadonlyArray<RecipeRule>,
    CONTEXT: ParseContext
): OneObjectInterfaces[K] {
    // The ONE object to add the parsed data to, pre-filled with the "type" property.
    // Type cast because this still needs to be filled with data properties
    const obj: Record<string, any> = {type};

    // An old-fashioned loop to reduce overhead (I measured it, last time end of 2018).
    const rulesLength = rules.length;

    for (let i = 0; i < rulesLength; i++) {
        const actualRule = resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        const value =
            actualRule.list === undefined
                ? // Returns one value (string|number|boolean|Object)
                  parseValue(actualRule, CONTEXT)
                : // Returns array of (string|number|boolean|Object)
                  parseArrayOfValues(actualRule, CONTEXT);

        if (value === undefined && actualRule.optional !== true) {
            throw new Error(
                `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
            );
        }

        if (value !== undefined) {
            obj[actualRule.itemprop] = value;
        }
    }

    return obj as OneObjectInterfaces[K];
}

/**
 * @private
 * @param {undefined|Set<OneObjectTypeNames|"*">} [expectedType] - Expect certain type strings, or
 * '*' if we should accept any ONE object type that we have a recipe for. For included
 * sub-objects this is set to the Set object of the recipe rule, for top-level objects this is
 * set by the caller.
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
function parseHeaderMain<K extends OneObjectTypeNames>(
    expectedType: undefined | Set<K | '*'>,
    CONTEXT: ParseContext
): K {
    // Find the type string: between the end of startStr and "> completing the tag
    const type = ensureValidTypeName(
        CONTEXT.html.slice(
            CONTEXT.position, // from
            CONTEXT.html.indexOf('">', CONTEXT.position) // to
        )
    );

    // Type check:
    // 1) For included sub-objects always using the Set from rule.referenceTo
    // 2) For top-level objects only when the caller of the module-export convert function
    //    included a type string
    if (expectedType && !(expectedType.has(type as any) || expectedType.has('*'))) {
        throw new TypeError(
            `Expected type ${Array.from(expectedType).toString()}, got ${type};\nMicrodata: ${
                CONTEXT.html
            }`
        );
    }

    CONTEXT.position += type.length + 2; // ">

    return type as K;
}

/**
 * @private
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
function parseInnerHeader<K extends OneObjectTypeNames>(
    expectedType: undefined | Set<K | '*'>,
    itemprop: string,
    CONTEXT: ParseContext
): void | K {
    if (itemprop === undefined) {
        throw new TypeError('Parameter "itemprop" is undefined');
    }

    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemprop="..." itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr = `<span itemprop="${itemprop}" itemscope itemtype="http://refin.io/`;

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        // ...but if we expect an included object (when "itemprop" exists in the outer
        // span tag of the object) not finding an object is okay, since all properties are
        // optional (we don't check the mandatory ID-properties because a) we assume such an
        // object can't be written, and b) we return what we find and leave judgment to the
        // caller; be strict when writing data but be lenient when reading).
        return undefined;
    }

    CONTEXT.position += startStr.length;

    return parseHeaderMain(expectedType, CONTEXT);
}

/**
 * This function only parses the opening enclosing "`itemscope`" span tag, extracts the type
 * string and optionally compares it to a given expected type, and advances the position counter
 * to the next character after the tag it was responsible for parsing.
 *
 * Example
 * ```html
 * <span itemscope itemtype="http://refin.io/Person">
 * ```
 * leads to a return value of
 * ```javascript
 * {value: 'Person', position: 51}
 * ```
 *
 * **Note** that while `convert` takes a single string this function expects a `Set` object
 * to make it more flexible to accommodate `parseObject`, which also uses a `Set` that it in
 * turn receives from the recipe used to parse a *sub-*object.
 * @static
 * @param {Set<OneObjectTypeNames|"*">} [expectedType] - Expect certain type strings, or '*' if we
 * should accept any ONE object type that we have a recipe for. For included sub-objects this is
 * set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error} Throws errors if the HTML could not be parsed, and also if the parsed type
 * string is not a known ONE object type name
 */
export function parseHeader(
    expectedType: undefined | Set<OneObjectTypeNames | '*'>,
    CONTEXT: ParseContext
): OneObjectTypeNames {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr = '<span itemscope itemtype="http://refin.io/'; // +'">'

    if (!CONTEXT.html.startsWith(startStr, 0)) {
        // This is the outermost span tag, no excuses...
        throw new TypeError('This does not look like valid ONE microdata: ' + CONTEXT.html);
    }

    CONTEXT.position += startStr.length;

    return parseHeaderMain(expectedType, CONTEXT);
}

/**
 * The part of parsing an object common to outer and inner/included objects. The difference is
 * parsing the header, which may or may not have an itemprop attribute, and whether `undefined`
 * is returned when the expected object type was not found while parsing the header. When this
 * function is called we found the expected header for the expected type of object, so this
 * function always either returns the fully parsed object or throws an error.
 * @private
 * @param {OneObjectTypeNames} type - The already detected type of the object
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
function parseObjectMain<K extends OneObjectTypeNames>(
    type: K,
    CONTEXT: ParseContext
): OneObjectInterfaces[K] {
    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const obj = parseData(
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        // New position: Immediately after the end of the outer span tag with the type, which
        // surrounds the actual data span tags.
        getRecipe(type).rule,
        CONTEXT
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!CONTEXT.html.startsWith(endStr, CONTEXT.position)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${CONTEXT.position}), Microdata: ${CONTEXT.html}`
        );
    }

    // New position: Immediately after the closing </span> of the (sub?-)object we just
    // finished parsing.
    CONTEXT.position += endStr.length;

    return obj;
}

/**
 * Parses an included ONE object inside a HTML microdata ONE object. Included objects always belong
 * to a property of their parent object. Since values on properties can be optional, and also
 * because while parsing an array of values we always eventually and expectedly run out of more
 * values (here: included ONE objects) to parse, this function may return `undefined` as value
 * when it does not find the expected object instead of throwing an error.
 * @static
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 */
export function parseInnerObject<K extends OneObjectTypeNames>(
    expectedType: Set<K | '*'>,
    itemprop: string,
    CONTEXT: ParseContext
): void | OneObjectInterfaces[K] {
    const type = parseInnerHeader(expectedType, itemprop, CONTEXT);

    if (type !== undefined) {
        return parseObjectMain(type, CONTEXT);
    }
}

/**
 * Parses a complete html object including the outer frame that contains the type. There
 * are two parts: First the opening outer span tag is parsed for the type information, then the
 * html inside the outer frame is parsed for the data. The type string is used to find the
 * rule-set to use for parsing - the order of rules determines the order data properties are
 * expected. When the function is done there should be exactly the closing span tag of the outer
 * frame left unparsed (of the current object - if this is an inner/included object).
 *
 * - parseObject() it the top-level function to parse microdata into objects, determining the type
 *   and creating the object that is going to be returned.
 * - parseData() is the next-level function, parsing all the actual data of an object. It yields
 *   the object on the "data" property of the returned object.
 * - parseValue() is the third-level function, parsing individual values, which can also be
 *   arrays. It tries to apply a rule from ObjectRecipes.getRecipe(type).rule to the HTML until
 *   there either is no more HTML left or the remaining HTML does not fit the rule it is
 *   working on.
 *
 * **Note** that while `convert` takes a single string this function expects a `Set` object
 * because it needs to be more flexible: It uses the recipe rule's `type` property which is a
 * `Set` object.
 * @static
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {ParseContext} CONTEXT
 * @returns {undefined}
 * @throws {Error}
 */
export function parseObject(
    expectedType: Set<OneObjectTypeNames | '*'>,
    CONTEXT: ParseContext
): OneObjectTypes {
    const type = parseHeader(expectedType, CONTEXT);
    return parseObjectMain(type, CONTEXT);
}

// OVERLOADED DEFINITIONS for this functions different parameter options
export function convertMicrodataToObject(html: string): OneObjectTypes;
export function convertMicrodataToObject(html: string, expectedType: '*'): OneObjectTypes;
export function convertMicrodataToObject<K extends OneObjectTypeNames>(
    html: string,
    expectedType: K
): OneObjectInterfaces[K];
export function convertMicrodataToObject<K extends OneObjectTypeNames>(
    html: string,
    expectedType: K[]
): OneObjectInterfaces[K];

/**
 * Convert the microdata representation of a ONE object to Javascript using the rules in
 * object-recipes.js. An exception is thrown if there is a problem during the conversion.
 *
 * Parsing has been optimized to go through the microdata string only *once*. That means we
 * will proceed only forward and never look ahead, for example look for an end-tag and then go
 * back to parse what is in between.
 *
 * Another optimization is that the original HTML string is kept unaltered and no new strings
 * containing parts of the original string are created. Instead we keep track of the
 * ever-advancing position that our parsing has reached. Each sub-function returns 1) its result
 * and 2) the new position within the original string that has been reached successfully.
 *
 * The only exception are - by necessity - the actual values gained from parsing the string.
 * We have to use one of the high-level Javascript methods (here: String.prototype.slice)
 * without knowing how it is implemented in the respective Javascript runtime (and version).
 *
 * While V8 (and probably other JS engines too) have an internal optimised representation of
 * sub-strings using pointers we don't want to rely on that. For some background see:
 *   http://mrale.ph/blog/2016/11/23/making-less-dart-faster.html
 *
 * If there is any discrepancy between what we expect and what we find the respective function
 * throws an exception immediately. This means the exception-free code path does not need any
 * checks, if the code continues to run we know everything is fine.
 *
 * @static
 * @param {string} html - One object in HTML (MicroData) representation
 * @param {(OneObjectTypeNames|OneObjectTypeNames[])} [expectedType] - An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `TypeError` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {OneObjectTypes} Returns the Javascript object version of the parsed microdata
 * @throws {(Error|TypeError)}
 */
export function convertMicrodataToObject(html: string, expectedType: any = '*'): OneObjectTypes {
    if (html === undefined) {
        throw new TypeError('Mandatory string parameter (HTML) missing');
    }

    const CONTEXT: ParseContext = {
        html,
        position: 0
    };

    const obj = parseObject(
        new Set(
            Array.isArray(expectedType) ? expectedType : ([expectedType] as OneObjectTypeNames[])
        ),
        CONTEXT
    );

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (CONTEXT.position < html.length) {
        throw new Error(`Failed to parse ${html.length - CONTEXT.position} characters`);
    }

    return obj;
}
