// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The modules provides the convert() function that parses ONE object microdata and returns a
 * Javascript object representing the data. You can find examples in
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
 * const MicrodataToObject from 'one/lib/microdata-to-object.js');
 *
 * console.log(
 *   MicrodataToObject.convert(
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
 * string - it is the rules in {@link module:object-recipes.js|object-recipes.js}. For example,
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
 *        rule: [
 *          {
 *            itemprop: 'key'
 *          },
 *          {
 *            itemprop: 'value',
 *            list: CoreTypes.ORDERED_BY.ONE
 *          }
 *        ],
 *        list: 'orderedByApp'
 *    }
 * ]
 * ```
 *
 * ```javascript
 * const MicrodataToObject from 'one/lib/microdata-to-object.js');
 *
 * // The parser requires the recipes used to construct the ONE objects
 * const ObjectRecipes from './object-recipes.js');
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
 *
 * @module
 */

import type {
    ValueTypeStrings,
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeRule
} from './core-types.js';
import type {Null, Void} from './type-checks.js';

/**
 * This type is used in the ONE microdata parsing modules. It is used to return the value that a
 * particular parser sub-function successfully parsed (if any) and up to what position in the
 * microdata string it advanced.
 * @global
 * @typedef {Object} ValueAndPosition
 * @property {*} value Any value, this is the result of parsing a ONE microdata string.
 * @property {number} position The position in the microdata string up to which parsing got so far
 */
export type ValueAndPosition<+T> = {|
    +value: T,
    +position: number
|};

/**
 * @typedef {function(string,?function)} StringToValueConversionFunction
 */
type StringToValueConversionFunction = (string, Void<(string) => any>) => mixed;

import {ensureRecipe, hasRecipe, getRecipe, resolveRuleInheritance} from './object-recipes.js';
import {isHash, isString} from './type-checks.js';

/**
 * Strings saved inside microdata had to have some special characters replaced (see
 * {@link https://stackoverflow.com/a/7279035/544779}.
 * This is the reverse of what we did when creating microdata strings in function
 * `escapeHtml()` of module object-to-microdata.js
 * @private
 * @param {string} html
 * @returns {string}
 */
function unescapeHtml (html: string): string {
    return String(html)
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * The conversion functions allow us to have non-string types when working with data that
 * is always saved as (microdata) string. Using type meta information stored in the rule-sets in
 * object-recipes.js conversions from microdata (string) to the actual (Javascript) type are
 * performed as part of the microdata-to-object conversion.
 * The function is exported to be used by other modules. For example, the map-helper module uses
 * it to convert dynamic types. Those are not set in the rule-sets but stored with the actual
 * individual object (see map object definitions in the recipes).
 * @typedef {Object} CONVERSION_FUNCTIONS
 * @property {function(string):*} string
 * @property {function(string):*} boolean
 * @property {function(string):*} number
 * @property {function(string):*} regexp
 * @property {function(string):*} object
 * @property {function(string):*} function
 */
export const CONVERSION_FUNCTIONS: {[ValueTypeStrings]: StringToValueConversionFunction} = {
    string: (val: string): string => unescapeHtml(val),
    boolean: (val: string): boolean => unescapeHtml(val) === 'true',
    // We don't use parseInt or parseFloat because we got exact representations - all
    // numbers were originally Javascript numbers, integer or float, and were written
    // using their own toString() method. So reading and converting them back to a
    // number should work fine with Number(...)
    number: (val: string): number => Number(unescapeHtml(val)),
    regexp: (val: string): RegExp => {
        // Also see https://stackoverflow.com/a/39154413/544779 for inspiration
        // RegExp as string (regexp.toString()) example: "/ab\/\n/g"
        const flagsPosition: number = unescapeHtml(val).lastIndexOf('/');
        return new RegExp(
            // Exclude the leading and trailing "/" slashes
            unescapeHtml(val).substring(1, flagsPosition),
            // Start after the trailing "/" slash
            unescapeHtml(val).substring(flagsPosition + 1)
        );
    },
    object: (
        val: string,
        parser?: (string) => mixed = (json: string): mixed => JSON.parse(json)
    ): Object => {
        // No try/catch - we *want* this to throw if the JSON is invalid! It makes the
        // entire object invalid, there should not be a ONE object with syntactically
        // wrong data in the first place. This failure must be investigated!
        return parser(unescapeHtml(val));
    },
    function: (val: string): (any => any) => {
        // The eval is wrapped in a comma expression so that it is created in global scope
        // and not in the scope of this function - see http://stackoverflow.com/a/9107367/544779
        // We wrap the function in an anonymous function to prevent any names from leaking
        // to global space. The anonymous function is put inside an array because eval does
        // not want to evaluate an anonymous function directly.
        // Also see https://stackoverflow.com/q/1271516/544779
        return (0, eval)('[function () { return ' + unescapeHtml(val) + ';}]')[0]();
    }
};

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * If this function cannot find a match it simply returns no value and the starting position.
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule} rule A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
export function parseValue (
    html: string,
    position: number,
    rule: RecipeRule
): ValueAndPosition<mixed> {
    // const actualRule: RecipeRule = ObjectRecipes.resolveRuleInheritance(rule);

    if (rule.referenceTo instanceof Set || rule.idReferenceTo instanceof Set) {
        // An included object: This is its own ONE object. Normally it is a Reference or
        // ReferenceToId object, but in imploded microdata this is the referenced object itself.
        const {value, position: newPosition}: ValueAndPosition<Void<OneObjectTypes>> = parseInnerObject(
            html,
            new Set([
                rule.referenceTo instanceof Set ? 'Reference' : 'ReferenceToId'
            ]),
            position,
            rule.itemprop
        );

        return {
            value,
            position: newPosition
        };
    }

    if (Array.isArray(rule.rule)) {
        // A nested object (no "itemscope" and no "itemtype") that is part of the current object.
        const {value, position: newPosition}: ValueAndPosition<Void<{[string]: mixed}>> = parseNestedData(
            html,
            rule.rule,
            position,
            rule.itemprop
        );

        return {
            value,
            position: newPosition
        };
    }

    let startStr: string,
        endStr: string,
        startStrLen: number;

    // A simple value. An exception is, for example, the value of property "hash" in an included
    // "Reference" sub-object, which uses a link tag with an href attribute. Examples:
    // a) simple value <span itemprop="name">${value}</span>
    // b) reference value <a itemprop="hash" href="${hash}">${hash}</a>
    // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
    if (rule.makeHref === true) {
        startStr = `<a itemprop="${rule.itemprop}" href="`;  // ..."> (64 + 2 characters)
        endStr = '</a>';
        startStrLen = startStr.length + 66;  // + {hash}"> = 64 + 2
    } else {
        startStr = `<span itemprop="${rule.itemprop}">`;
        endStr = '</span>';
        startStrLen = startStr.length;
    }

    if (html.startsWith(startStr, position)) {
        // Flow forces me to be very specific and not rely on "truthy" values for booleans
        const isHashLink: boolean =
            rule.hashLink === true ||
            rule.idLink === true ||
            rule.clobLink === true ||
            rule.blobLink === true;

        const valueStart: number = position + startStrLen;

        // Find the end tag (</a> or </span>), but only match the "<" because we might miss
        // errors in the HTML (an unescaped "<").
        const valueEnd: number = html.indexOf('<', valueStart);

        // Slice between the end of the opening tag and the beginning of the closing tag.
        // Example: <span itemprop="name">My Name</span> => returns "My Name"
        const valueStr: string = html.slice(valueStart, valueEnd);

        if (isHashLink && !isHash(valueStr)) {
            throw new TypeError(`Property "${rule.itemprop}" is not a valid hash: "${valueStr}"`);
        }

        if (!html.startsWith(endStr, position + startStrLen + valueStr.length)) {
            // This function does not throw an exception if it cannot find anything at all, but
            // if it finds the start string then it is clear there must be the appropriate end tag.
            throw new Error(`Expected end tag ${endStr} not found at ${position + startStrLen}`);
        }

        const value = CONVERSION_FUNCTIONS[rule.valueType || 'string'](valueStr, rule.parser);

        // This _must_ be a string value or somebody managed to sneak an impossible recipe
        // by our Recipe type check. In type-check's ensureRecipeRule() we ensure that a RegExp
        // can only be set for string properties, but we still check if it is a string because Flow
        // does not understand that larger context. Plus, extra safety.
        if (
            rule.regexp !== undefined && isString(value) &&
            (
                // Skip RegExp test if the value is optional and undefined
                (value === undefined && rule.optional === true) ||
                !rule.regexp.test(value)
            )
        ) {
            throw new TypeError(
                `Value "${value}" does not match RegExp ${rule.regexp.toString()}`
            );
        }

        return {
            value,
            position: position + startStrLen + valueStr.length + endStr.length
        };
    }

    return {
        value: undefined,
        position
    };
}

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule} rule A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 */
export function parseArrayOfValues (
    html: string,
    position: number,
    rule: RecipeRule
): ValueAndPosition<Void<Array<mixed>>> {
    let newPosition: number = position;
    let value: any;

    const values = [];

    // An old-fashioned loop to reduce even tiny overhead.
    do {
        ({value, position: newPosition} = parseValue(html, newPosition, rule));

        if (value !== undefined) {
            values.push(value);
        }
    } while (value !== undefined);

    return {
        value: values.length === 0 && rule.optional === true ? undefined : values,
        position: newPosition
    };
}

/**
 * @private
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule[]} rules An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {string} itemprop
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
const parseNestedData = function (
    html: string,
    rules: $ReadOnlyArray<RecipeRule>,
    position: number,
    itemprop: string
): ValueAndPosition<Void<{[string]: mixed}>> {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr: string = `<span itemprop="${itemprop}">`;

    if (!html.startsWith(startStr, position)) {
        // We expect an included nested object. Not finding an object is okay, since all
        // properties are optional (we don't check the mandatory ID-properties because a) we
        // assume such an object can't be written, and b) we return what we find and leave
        // judgment to the caller; be strict when writing data but be lenient when reading).
        return {
            value: undefined,
            position
        };
    }

    // The nested object to add the parsed data to
    const obj = {};

    let newPosition: number = position + startStr.length;
    let value: any;

    // An old-fashioned loop to reduce overhead (I measured it, last time end of 2018).
    const rulesLength: number = rules.length;

    for (let i = 0; i < rulesLength; i++) {
        const actualRule: RecipeRule = resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        ({value, position: newPosition} = actualRule.list === undefined ?
            // Returns one value (string|number|boolean|Object)
            parseValue(html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            parseArrayOfValues(html, newPosition, actualRule));

        // Note: Right here we could check if mandatory properties like ID-properties are
        // missing. At the moment we simply return what is in the microdata string, as long as
        // it is well-formed.
        if (value === undefined) {
            if (actualRule.optional !== true) {
                throw new Error(
                    `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
                );
            }
        } else {
            obj[actualRule.itemprop] = value;
        }
    }

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr: string = '</span>';

    if (!html.startsWith(endStr, newPosition)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${newPosition}), Microdata: ${html}`
        );
    }

    newPosition += endStr.length;

    return {
        value: obj,
        position: newPosition
    };
};

/**
 * Parses only the inner data part of a ONE microdata object, i.e. the outer frame opening span
 * tag has already been parsed and the HTML starting at the given position in  only contains
 * span tags with actual data. This function continues until all rules are exhausted and the last
 * rule ended up finding no matching string (i.e. no matching data value in a span tag with the
 * expected itemprop name).
 * @param {OneObjectTypeNames} type The type was already found by the caller. This function
 * expects it so that it can insert it into the returned object before any data properties so
 * that in the iteration order of Javascript objects implicitly set (for non-numerical
 * properties) through insertion order it gets the first spot. This is for human readers of raw
 * data output, the code does not care.
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule[]} rules An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
export function parseData<T: OneObjectTypes> (
    type: OneObjectTypeNames,
    html: string,
    position: number,
    rules: $ReadOnlyArray<RecipeRule>
): ValueAndPosition<T> {
    // The ONE object to add the parsed data to, pre-filled with the "type" property.
    // FLow type cast - this is not yet a valid ONE object, but when we are done here it will be.
    const obj: T = ((({type}): any): T);

    let newPosition: number = position;
    let value: mixed;

    // An old-fashioned loop to reduce overhead (I measured it, last time end of 2018).
    const rulesLength: number = rules.length;

    for (let i = 0; i < rulesLength; i++) {
        const actualRule: RecipeRule = resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        ({value, position: newPosition} = actualRule.list === undefined ?
            // Returns one value (string|number|boolean|Object)
            parseValue(html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            parseArrayOfValues(html, newPosition, actualRule));

        // Note: Right here we could check if mandatory properties like ID-properties are
        // missing. At the moment we simply return what is in the microdata string, as long as
        // it is well-formed.
        if (value === undefined) {
            if (actualRule.optional !== true) {
                throw new Error(
                    `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
                );
            }
        } else {
            obj[actualRule.itemprop] = value;
        }
    }

    return {
        value: obj,
        position: newPosition
    };
}

/**
 * @private
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseHeaderHelper (
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number
): ValueAndPosition<OneObjectTypeNames> {
    // Find the type string: between the end of startStr and "> completing the tag
    const type: OneObjectTypeNames = ensureRecipe(
        html.slice(
            position,  // from
            html.indexOf('">', position)  // to
        )
    );

    // If we have a recipe for such a type we accept it. We check the string against RECIPES as
    // a more complete test: The type string can be anything at this point given how we still
    // have to look for the two characters ">
    if (!hasRecipe(type)) {
        throw new Error(`Detected type "${type}" not found in recipes`);
    }

    // Type check:
    // 1) For included sub-objects always using the Set from rule.referenceTo
    // 2) For top-level objects only when the caller of the module-export convert function
    //    included a type string
    if (
        expectedType instanceof Set &&
        !(expectedType.has(type) || expectedType.has('*'))
    ) {
        throw new TypeError(
            `Expected type ${Array.from(expectedType).toString()}, got ${type};\nMicrodata: ${html}`
        );
    }

    return {
        value: type,
        position: position + type.length + 2  // ">
    };
}

/**
 * @private
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @param {string} itemprop This property is set for included objects assigned to a property
 * of a higher-level object.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseInnerHeader (
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number,
    itemprop: string
): ValueAndPosition<Void<OneObjectTypeNames>> {
    if (itemprop === undefined) {
        throw new TypeError('Parameter "itemprop" is undefined');
    }

    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemprop="..." itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr: string = `<span itemprop="${itemprop}" itemscope itemtype="http://refin.io/`;

    if (!html.startsWith(startStr, position)) {
        // ...but if we expect an included object (when "itemprop" exists in the outer
        // span tag of the object) not finding an object is okay, since all properties are
        // optional (we don't check the mandatory ID-properties because a) we assume such an
        // object can't be written, and b) we return what we find and leave judgment to the
        // caller; be strict when writing data but be lenient when reading).
        return {
            value: undefined,
            position
        };
    }

    return parseHeaderHelper(html, expectedType, position + startStr.length);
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
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
export function parseHeader (
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number
): ValueAndPosition<OneObjectTypeNames> {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr: string = '<span itemscope itemtype="http://refin.io/';  // +'">'

    if (!html.startsWith(startStr, position)) {
        // This is the outermost span tag, no excuses...
        throw new TypeError('This does not look like valid ONE microdata: ' + html);
    }

    return parseHeaderHelper(html, expectedType, position + startStr.length);
}

/**
 * The part of parsing an object common to outer and inner/included objects. The difference is
 * parsing the header, which may or may not have an itemprop attribute, and whether `undefined`
 * is returned when the expected object type was not found while parsing the header. When this
 * function is called we found the expected header for the expected type of object, so this
 * function always either returns the fully parsed object or throws an error.
 * @private
 * @param {string} html The full original HTML string
 * @param {OneObjectTypeNames} type The already detected type of the object
 * @param {number} position The position within the HTML where this function should start
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseObjectHelper<T: OneObjectTypes> (
    html: string,
    type: OneObjectTypeNames,
    position: number
): ValueAndPosition<T> {
    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: newPosition}: ValueAndPosition<T> = parseData(
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        html,
        // New position: Immediately after the end of the outer span tag with the type, which
        // surrounds the actual data span tags.
        position,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr: string = '</span>';

    if (!html.startsWith(endStr, newPosition)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${newPosition}), Microdata: ${html}`
        );
    }

    return {
        value: obj,
        // New position: Immediately after the closing </span> of the (sub?-)object we just
        // finished parsing.
        position: newPosition + endStr.length
    };
}

/**
 * Parses an included object inside a HTML microdata ONE object. Included objects always belong
 * to a property of their parent object. Since values on properties can be optional, and also
 * because while parsing an array of values we always eventually and expectedly run out of more
 * values to parse, this function may return `undefined` when it does not find the expected
 * object instead of throwing an error.
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @param {string} itemprop This property is set for included objects assigned to a property
 * of a higher-level object.
 * @returns {ValueAndPosition}
 */
export function parseInnerObject<T: OneObjectTypes> (
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number,
    itemprop: string
): ValueAndPosition<Void<T>> {
    const {value: type, position: newPosition}: ValueAndPosition<Void<OneObjectTypeNames>> = parseInnerHeader(
        html, expectedType, position, itemprop
    );

    // This happens when there is an array of included objects and the array ends, and a new
    // itemprop starts. Returning undefined and the original starting position tells the caller
    // to advance to the next item because all array items have been collected.
    if (type === undefined) {
        return {
            value: undefined,
            position
        };
    }

    return parseObjectHelper(html, type, newPosition);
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
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
export function parseObject<T: OneObjectTypes> (
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number
): ValueAndPosition<T> {
    const {value: type, position: newPosition}: ValueAndPosition<OneObjectTypeNames> = parseHeader(
        html, expectedType, position
    );

    return parseObjectHelper(html, type, newPosition);
}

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
 * @param {string} html One object in HTML (MicroData) representation
 * @param {(OneObjectTypeNames|Array<OneObjectTypeNames>)} [expectedType] An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `TypeError` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {OneObjectTypes} Returns the Javascript object version of the parsed microdata
 * @throws {(Error|TypeError)}
 */
export function convert<T: OneObjectTypes> (
    html: string,
    expectedType?: $ElementType<T, 'type'> | '*' | $ReadOnlyArray<$ElementType<T, 'type'>> = '*'
): T {
    if (html === undefined) {
        throw new TypeError('Mandatory string parameter (HTML) missing');
    }

    // noinspection NestedConditionalExpressionJS
    const {value, position}: ValueAndPosition<T> = parseObject(
        html,
        new Set(Array.isArray(expectedType) ? expectedType : [expectedType]),
        0
    );

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (position < html.length) {
        throw new Error(`Failed to parse ${html.length - position} characters`);
    }

    return value;
}
