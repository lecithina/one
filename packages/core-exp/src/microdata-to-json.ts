'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module provides the same functionality as module microdata-to-object, but the result is
 * not a Javascript object but a JSON encoded string representation. The purpose of this module
 * is to serve as a shortcut, instead of converting a ONE object in microdata form to a
 * Javascript object and then JSON-stringify it this provides a more efficient path. Since no
 * objects have to be created, both input and output are strings, this probably also conserves
 * memory.
 * @module
 */

/* ***********************************************************************************************
 *
 * THIS MODULE IS ALMOST EXACTLY THE SAME AS microdata-to-object.js
 *
 * Main difference: The final product is a string and not an object
 *
 * TODO Unlike the microdata-exploder module, which also uses the same code but is asynchronous,
 *  this one could probably be merged with microdata-to-object.
 *
 * ********************************************************************************************* */

import {
    OneObjectTypeNames,
    RecipeRule,
    ValueTypeStrings,
    Undefined
} from './core-types';
import {unescapeFromHtml} from './microdata-to-object';
import {ensureRecipe, getRecipe, resolveRuleInheritance} from './object-recipes';

/**
 * This type is used in the ONE microdata parsing modules. It is used to return the value that a
 * particular parser sub-function successfully parsed (if any) and up to what position in the
 * microdata string it advanced.
 * @private
 * @typedef {Object} ValueAndPosition
 * @property {*} value - Any value, this is the result of parsing a ONE microdata string.
 * @property {number} position - The position in the microdata string up to which parsing got so far
 */
interface ValueAndPosition<T> {
    readonly value: T;
    readonly position: number;
}

/**
 * To convert the strings we got from the microdata format to JSON format we need to wrap actual
 * "string" types in quotes. Booleans and numbers are not wrapped according to the JSON format.
 * @private
 * @param {string} type - Default (if undefined): treat as string
 * @param {string} value
 * @returns {string}
 */
function wrapStringValuesInQuotes (type: ValueTypeStrings = 'string', value: string): string {
    const escapedValue: string = unescapeFromHtml(value).replace(/"/g, '\\"');

    // See object-recipes: string, boolean, number, object, and the latter is a string too since
    // it was saved in JSON-stringified form in the microdata.
    if (type === 'string' || type === 'object') {
        // Any internal " (quote) characters are automatically escaped
        return '"' + escapedValue + '"';
    } else {
        return escapedValue;
    }
}

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * If this function cannot find a match it simply returns no value and the starting position.
 * @private
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
function parseValue (
    html: string,
    position: number,
    rule: RecipeRule
): ValueAndPosition<Undefined<string>> {
    let refType: Undefined<'Reference' | 'ReferenceToBlob' | 'ReferenceToClob' | 'ReferenceToId'>;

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
        // An included object.
        const {value, position: newPosition}: ValueAndPosition<Undefined<string>> = parseObject(
            html,
            position,
            rule.itemprop
        );

        return {
            value,
            position: newPosition
        };
    }

    if (Array.isArray(rule.rule)) {
        // An included object.
        const {value, position: newPosition}: ValueAndPosition<Undefined<string>> = parseNestedData(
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

    // A simple value. The exception is the value of a property "hash" in an included
    // "Reference" sub-object, which uses a link tag with an href attribute.
    // Examples:
    // a) simple value <span itemprop="name">${value}</span>
    // b) reference value <a itemprop="hash" href="${hash}">${hash}</a>
    // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
    if (rule.makeHref) {
        startStr = `<a itemprop="${rule.itemprop}" href="`;  // ..."> (64 + 2 characters)
        endStr = '</a>';
        startStrLen = startStr.length + 66;  // + {hash}"> = 64 + 2
    } else {
        startStr = `<span itemprop="${rule.itemprop}">`;
        startStrLen = startStr.length;
        endStr = '</span>';
    }

    if (!html.startsWith(startStr, position)) {
        return {
            value: undefined,
            position
        };
    }

    // Slice between the end of the opening tag and the beginning of the closing tag.
    // Example: <span itemprop="name">My Name</span> => returns "My Name"
    const valueStr: string = html.slice(
        position + startStrLen,  // from
        // Don't match the entire end-tag because this would miss errors in the HTML, just
        // look for the next "<" character that starts the next tag!
        html.indexOf('<', position + startStrLen)  // to
    );

    if (!html.startsWith(endStr, position + startStrLen + valueStr.length)) {
        // This function does not throw an exception if it cannot find anything at all, but
        // if it finds the start string then it is clear there must be the appropriate end tag.
        throw new Error(`Expected end tag ${endStr} not found at ${position + startStrLen}`);
    }

    return {
        value: wrapStringValuesInQuotes(rule.valueType, valueStr),
        position: position + startStrLen + valueStr.length + endStr.length
    };
}

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * @private
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 */
function parseArray (
    html: string,
    position: number,
    rule: RecipeRule
): ValueAndPosition<Undefined<string>> {
    let newPosition: number = position;
    let value: unknown;

    const values = [];

    // An old-fashioned loop to reduce even tiny overhead.
    do {
        ({value, position: newPosition} = parseValue(html, newPosition, rule));

        if (value !== undefined) {
            values.push(value);
        }
    } while (value !== undefined);

    return {
        // Intentional: Only when "optional===true" may a missing array value be returned as
        // "undefined", otherwise we always return an empty array.
        value: values.length === 0 && rule.optional ?
            undefined :
            values.length > 0 ? '[' + values.join(',') + ']' : '[]',
        position: newPosition
    };
}

/**
 * @private
 * @param {string} html - The full original HTML string
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {number} position - The position within the HTML where this function should start
 * @param {string} itemprop
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseNestedData (
    html: string,
    rules: ReadonlyArray<RecipeRule>,
    position: number,
    itemprop: string
): ValueAndPosition<Undefined<string>> {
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

    // The object that hangs at the "data" property of a "OneObject" object, holding the actual
    // values, here in JSON format.
    let dataJSON = '';

    let newPosition: number = position + startStr.length;
    let value: unknown;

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
            parseArray(html, newPosition, actualRule));

        if (value === undefined && actualRule.optional !== true) {
            throw new Error(
                `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
            );
        }

        if (value !== undefined) {
            dataJSON += (dataJSON === '' ? '' : ',') + '"' + actualRule.itemprop + '":' + value;
        }
    }

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!html.startsWith(endStr, newPosition)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${newPosition}), Microdata: ${html}`
        );
    }

    newPosition += endStr.length;

    return {
        value: '{' + dataJSON + '}',
        position: newPosition
    };
}

/**
 * Parses only the inner data part of a ONE microdata object, i.e. the outer frame opening and
 * closing span tags have been removed and the HTML given to the function only contains span
 * tags with actual data. This function continues until all rules are exhausted and the last
 * rule ended up finding no matching string (i.e. no matching data value in a span tag with the
 * expected itemprop name).
 * @private
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseData (
    html: string,
    position: number,
    rules: ReadonlyArray<RecipeRule>
): ValueAndPosition<string> {
    // The object that hangs at the "data" property of a "OneObject" object, holding the actual
    // values, here in JSON format.
    let dataJSON = '';

    let newPosition: number = position;
    let value: unknown;

    // An old-fashioned loop to reduce overhead.
    for (const rule of rules) {
        const actualRule: RecipeRule = resolveRuleInheritance(rule);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        ({value, position: newPosition} = actualRule.list === undefined ?
            // Returns one value (string|number|boolean|Object)
            parseValue(html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            parseArray(html, newPosition, actualRule));

        if (value === undefined && actualRule.optional !== true) {
            throw new Error(
                `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
            );
        }

        if (value !== undefined) {
            dataJSON += (dataJSON === '' ? '' : ',') + '"' + actualRule.itemprop + '":' + value;
        }
    }

    return {
        value: dataJSON,
        position: newPosition
    };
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
 *   arrays. It tries to apply a rule from ObjectRecipes.getRecipe(type) to the HTML until
 *   there either is no more HTML left or the remaining HTML does not fit the rule it is
 *   working on.
 *
 * @private
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {string} [itemprop] - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseObject (
    html: string,
    position: number,
    itemprop?: string
): ValueAndPosition<Undefined<string>> {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
    const startStr: string = `<span${
        // The outermost frame enclosing the ONE object does not have an "itemprop" attribute,
        // but an included object does have this attribute in its outer frame.
        itemprop === undefined ?
            '' :
            ` itemprop="${itemprop}"`
        } itemscope itemtype="http://refin.io/`;  // +'">'

    // Example: <span itemscope itemtype="http://refin.io/OneTest$Email">...inner html...</span>
    // returns {type:'OneTest$Email', html:[inner html]}
    if (!html.startsWith(startStr, position)) {
        // Only at the very beginning of an object do we make this distinction: If we expect an
        // included object (i.e. "itemprop" is a string) not finding an object is okay. However,
        // once we found the start of the expected object any further error truly is an exception.
        if (itemprop === undefined) {
            throw new Error('Found no start and/or end tag');
        }

        return {
            value: undefined,
            position
        };
    }

    // Find the type string: between the end of startStr and "> completing the tag
    const type: OneObjectTypeNames = ensureRecipe(
        html.slice(
            position + startStr.length,  // from
            html.indexOf('">', position + startStr.length)  // to
        )
    );

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: dataJSON, position: newPosition}: ValueAndPosition<string> = parseData(
        html,
        // New position: Immediately after the end of the outer span tag which contains the data
        // span tags.
        position + startStr.length + type.length + 2,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!html.startsWith(endStr, newPosition)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${newPosition}), Microdata: ${html}`
        );
    }

    return {
        value: '{"type":"' + type + '",' + dataJSON + '}',
        // New position: Immediately after the closing </span> of the (sub?-)object we just
        // finished parsing.
        position: newPosition + endStr.length
    };
}

/**
 * Convert the microdata representation of a ONE object directly to a JSON string. This is the
 * same parser as in microdata-to-object.js,
 *
 * @example
 *
 * const json = convertMicrodataToJSON(
 *   '<span itemscope itemtype="http://refin.io/Person">' +
 *     '<span itemprop="email">winfried@mail.com</span>' +
 *   '</span>'
 * );
 * console.log(json);
 * // {"type":"Person","data":{"email":"winfried@mail.com"}}
 * @see
 * {@link microdata-to-object.module:ts.convertMicrodataToObject|microdata-to-object.convertMicrodataToObject}
 * @static
 * @param {string} html - One object in HTML (MicroData) representation
 * @returns {string} Returns the JSON string version of the parsed microdata
 * @throws {(Error|TypeError)}
 */
export function convertMicrodataToJSON (html: string): string {
    if (typeof html !== 'string') {
        throw new TypeError('Mandatory string parameter (HTML) missing');
    }

    const {value, position}: ValueAndPosition<Undefined<string>> = parseObject(html, 0);

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (value === undefined) {
        throw new Error(`Failed to parse ${html.length - position} characters`);
    }

    return value;
}
