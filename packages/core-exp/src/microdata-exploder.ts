'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

/* ***********************************************************************************************
 *
 * THIS MODULE IS ALMOST EXACTLY THE SAME AS microdata-to-object.js
 *
 * Main difference: all functions are asynchronous, and this is why I did not try to extract a
 * common core. As they are written right now they are pretty clear, if I try to handle both
 * synchronous and synchronous cases, or try to extract the tiny part that remains common, it
 * becomes a mess.
 *
 * Other differences:
 * - parseObject() replaces all included objects with a reference object (ID, versioned or
 *   unversioned reference depending on rule.referenceTo or rule.idReferenceTo) after saving
 *   them as separate object
 * - "WriteStorage" is passed through to all functions. Only parseObject() needs it but it is
 *   called from another function and calls another function which calls that other function...
 *   in order to keep the code as similar as possible to microdata-to-object I simply pass it
 *   through rather than doing something more fancy since it requires the smallest code changes.
 * - Parsing of the outer span tag of included objects ("inner header") needs to also parse tag
 *   attributes data-hash="..." and the optional data-id-hash="...", which only exist on
 *   imploded microdata.
 *
 * So, no "DRI" until somebody can figure out a better way - *that doesn't create less readable
 * code*.
 *
 *
 * SPEED INEFFICIENCY
 *
 * Also, to keep the code as much the same as possible to the one in microdata-to-object to not
 * make it harder to find common ground, we keep the sequential processing. Otherwise we could
 * change the parsing to go ahead after spawning an asynchronous task and then end up having
 * several of them running in parallel, e.g. while parsing an array of values. That was useless
 * and undesirable in the purely synchronous parser because it does not save anything there, but
 * here we have to wait for included objects to be saved that could benefit from parallelization.
 *
 * ********************************************************************************************* */

/* eslint-disable no-await-in-loop */

import {
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeRule,
    ReferenceObj,
    ReferenceToBlobObj,
    ReferenceToClobObj,
    ReferenceToIdObj, SHA256Hash,
    Undefined
} from './core-types';
import {SimpleWriteStream} from './storage-base-common';
import {AnyObjectCreation, FileCreation, WriteStorageApi} from './storage';
import {CONVERSION_FUNCTIONS, unescapeFromHtml} from './microdata-to-object';
import {ensureRecipe, getRecipe, resolveRuleInheritance} from './object-recipes';
import {ensureHash, isHash, isString} from './util/type-checks';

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
 * @private
 * @typedef {Array<OneObjectTypeNames|SHA256Hash>} TypeAndHashAndIdHash
 */
type TypeAndHashAndIdHash = [OneObjectTypeNames, SHA256Hash, Undefined<SHA256Hash>];

/**
 * Parses the base64 encoded string in an imploded ReferenceToBlob <span> tag and saves the BLOB.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html
 * @param {number} position
 * @param {RecipeRule} rule
 * @returns {Promise<ValueAndPosition>}
 */
async function parseInnerBlob (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition<Undefined<ReferenceToBlobObj>>> {
    if (!html.substr(position).startsWith('<span itemprop="' + rule.itemprop + '" data-hash=')) {
        return {
            value: undefined,
            position
        };
    }

    const start: number = position + BLOB_START_LENGTH + rule.itemprop.length;
    const end: number = html.indexOf('<', start);

    const stream: SimpleWriteStream = WriteStorage.createFileWriteStream('base64');

    stream.write(html.slice(start, end));
    await stream.end();

    const writeResult: FileCreation = await stream.promise;

    return {
        value: {
            type: 'ReferenceToBlob',
            hash: writeResult.hash
        },
        position: end + 7 // '</span>'.length
    };
}

/**
 * Parses the HTML-escaped string in an imploded ReferenceToClob <span> tag and saves the
 * UTF-8 CLOB.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html
 * @param {number} position
 * @param {RecipeRule} rule
 * @returns {Promise<ValueAndPosition>}
 */
async function parseInnerClob (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition<Undefined<ReferenceToClobObj>>> {
    if (!html.substr(position).startsWith('<span itemprop="' + rule.itemprop + '" data-hash=')) {
        return {
            value: undefined,
            position
        };
    }

    const start: number = position + BLOB_START_LENGTH + rule.itemprop.length;
    const end: number = html.indexOf('<', start);

    const writeResult: FileCreation = await await WriteStorage.storeUTF8Clob(
        unescapeFromHtml(html.slice(start, end))
    );

    return {
        value: {
            type: 'ReferenceToClob',
            hash: writeResult.hash
        },
        position: end + 7 // '</span>'.length
    };
}

/**
 * This is the opening tag of included CLOB and BLOB (base64 encoded) files. 64 is the hash
 * string length; the itemprop string length, here left empty, also needs to be
 * added ro get the full length.
 * @private
 * @type {number}
 */
const BLOB_START_LENGTH = '<span itemprop="" data-hash="">'.length + 64;

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * If this function cannot find a match it simply returns no value and the starting position.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
async function parseValue (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition<unknown>> {
    // When/if needed - not yet, apparently (replaces "rule" in the code)
    // const actualRule: RecipeRule = resolveRuleInheritance(rule);

    let refType: Undefined<Array<OneObjectTypeNames | '*'>>;

    if (rule.referenceTo instanceof Set) {
        refType = ['Reference', ...rule.referenceTo];
    } else if (rule.idReferenceTo instanceof Set) {
        refType = ['ReferenceToId', ...rule.idReferenceTo];
    }

    if (refType !== undefined) {
        // An included object: This is its own ONE object. Normally it is a Reference or
        // ReferenceToId object, but in imploded microdata this is the referenced object itself.
        return await parseInnerObject(
            WriteStorage,
            html,
            new Set(refType),
            position,
            rule
        );
    } else if (rule.blobReference) {
        return await parseInnerBlob(WriteStorage, html, position, rule);
    } else if (rule.clobReference) {
        return await parseInnerClob(WriteStorage, html, position, rule);
    }

    if (Array.isArray(rule.rule)) {
        // A nested object (no "itemscope" and no "itemtype") that is part of the current object.
        return await parseNestedData(
            WriteStorage,
            html,
            rule.rule,
            position,
            rule.itemprop
        );
    }

    let startStr: string,
        endStr: string,
        startStrLen: number;

    // A simple value. An exception is, for example, the value of property "hash" in an included
    // "Reference" sub-object, which uses a link tag with an href attribute. Examples:
    // a) simple value <span itemprop="name">${value}</span>
    // b) reference value <a itemprop="hash" href="${hash}">${hash}</a>
    // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
    if (rule.makeHref) {
        startStr = `<a itemprop="${rule.itemprop}" href="`;  // ..."> (64 + 2 characters)
        endStr = '</a>';
        startStrLen = startStr.length + 66;  // + {hash}"> = 64 + 2
    } else {
        startStr = `<span itemprop="${rule.itemprop}">`;
        endStr = '</span>';
        startStrLen = startStr.length;
    }

    if (!html.startsWith(startStr, position)) {
        return {
            value: undefined,
            position
        };
    }

    // The type system forces me to be very specific and not rely on "truthy" values for booleans
    const isHashLink: boolean =
        rule.hashLink === true ||
        rule.idLink === true ||
        rule.clobLink === true ||
        rule.blobLink === true ;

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

    const value: unknown = CONVERSION_FUNCTIONS[rule.valueType || 'string'](valueStr);

    // This _must_ be a string value or somebody managed to sneak an impossible recipe
    // by our Recipe type check. In type-check's ensureRecipeRule() we ensure that a RegExp
    // can only be set for string properties, but we still check if it is a string because Flow
    // does not understand that larger context. Plus, extra safety.
    if (
        rule.regexp !== undefined && isString(value) &&
        (
            // Skip RegExp test if the value is optional and undefined
            (value === undefined && rule.optional) ||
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

/**
 * This function starts parsing the given HTML string at the given position for a span tag with
 * the given "itemprop" (name). It extracts the value and then matches the closing span tag. The
 * value is returned, together with the position counter advanced to the character immediately
 * preceding the last character parsed (matched) by this function.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 */
async function parseArrayOfValues (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition<Undefined<Array<unknown>>>> {
    let newPosition: number = position;
    let value: unknown;

    const values = [];

    // An old-fashioned loop to reduce even tiny overhead.
    do {
        ({value, position: newPosition} = await parseValue(WriteStorage, html, newPosition, rule));

        if (value !== undefined) {
            values.push(value);
        }
    } while (value !== undefined);

    return {
        value: values.length === 0 && rule.optional ? undefined : values,
        position: newPosition
    };
}

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html - The full original HTML string
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {number} position - The position within the HTML where this function should start
 * @param {string} itemprop
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
async function parseNestedData (
    WriteStorage: WriteStorageApi,
    html: string,
    rules: ReadonlyArray<RecipeRule>,
    position: number,
    itemprop: string
): Promise<ValueAndPosition<Undefined<Record<string, unknown>>>> {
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
    const obj: Record<string, unknown> = {};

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
            await parseValue(WriteStorage, html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            await parseArrayOfValues(WriteStorage, html, newPosition, actualRule));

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
}

/**
 * Parses only the inner data part of a ONE microdata object, i.e. the outer frame opening span
 * tag has already been parsed and the HTML starting at the given position in  only contains
 * span tags with actual data. This function continues until all rules are exhausted and the last
 * rule ended up finding no matching string (i.e. no matching data value in a span tag with the
 * expected itemprop name).
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {OneObjectTypeNames} type - The type was already found by the caller. This function
 * expects it so that it can insert it into the returned object before any data properties so
 * that in the iteration order of Javascript objects implicitly set (for non-numerical
 * properties) through insertion order it gets the first spot. This is for human readers of raw
 * data output, the code does not care.
 * @param {string} html - The full original HTML string
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule[]} rules - An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
async function parseData (
    WriteStorage: WriteStorageApi,
    type: OneObjectTypeNames,
    html: string,
    position: number,
    rules: ReadonlyArray<RecipeRule>
): Promise<ValueAndPosition<OneObjectTypes>> {
    // The ONE object to add the parsed data to, pre-filled with the "type" property.
    // FLow type cast - this is not yet a valid ONE object, but when we are done here it will be.
    const obj: Record<string, unknown> = {type};

    let newPosition: number = position;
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
            await parseValue(WriteStorage, html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            await parseArrayOfValues(WriteStorage, html, newPosition, actualRule));

        if (value === undefined && actualRule.optional !== true) {
            throw new Error(
                `Value for property "${actualRule.itemprop}" is missing but "optional" flag is not set`
            );
        }

        if (value !== undefined) {
            obj[actualRule.itemprop] = value;
        }
    }

    return {
        value: obj as OneObjectTypes,
        position: newPosition
    };
}

/**
 * @private
 * @param {string} html - The full original HTML string
 * @param {undefined|Set<OneObjectTypeNames|"*">} [expectedType] - Expect certain type strings, or
 * '*' if we should accept any ONE object type that we have a recipe for. For included
 * sub-objects this is set to the Set object of the recipe rule, for top-level objects this is
 * set by the caller.
 * @param {number} position - The position within the HTML where this function should start
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseHeaderType (
    html: string,
    expectedType: Undefined<Set<OneObjectTypeNames | '*'>>,
    position: number
): ValueAndPosition<OneObjectTypeNames> {
    // Find the type string: between the end of startStr and "> completing the tag
    const type: OneObjectTypeNames = ensureRecipe(
        html.slice(
            position,  // from
            html.indexOf('">', position)  // to
        )
    );

    // Type check:
    // 1) For included sub-objects always using the Set from rule.referenceTo
    // 2) For top-level objects only when the caller of the module-export convert function
    //    included a type string
    if (expectedType && !(expectedType.has(type) || expectedType.has('*'))) {
        throw new TypeError(
            `Expected type ${Array.from(expectedType).toString()}, got ${type};\nMicrodata: ${html}`
        );
    }

    return {
        value: type,
        position: position + type.length + 2  // ">
    };
}

// The type is the last word in the URL value of attribute "itemtype":
// <span itemscope itemtype="http://refin.io/[TYPE]">...</span>
const OUTER_HEADER_TYPE_START = '<span itemscope itemtype="http://refin.io/';
const INNER_HEADER_TYPE_START = ' itemscope itemtype="http://refin.io/';
const DATA_HASH_START = 'data-hash="';
const DATA_ID_HASH_START = ' data-id-hash="';

/**
 * @private
 * @param {string} html
 * @param {number} position
 * @returns {ValueAndPosition}
 */
function parseHashAttribute (
    html: string,
    position: number
): ValueAndPosition<SHA256Hash> {
    const hashStart: number = position + DATA_HASH_START.length;
    const hashEnd: number = hashStart + 64;

    if (
        !html.startsWith(DATA_HASH_START, position) ||
        html.charAt(hashEnd) !== '"'
    ) {
        throw new Error(
            `Expected data-hash attribute at ${position} not found;\nMicrodata: ${html}`
        );
    }

    return {
        value: ensureHash(html.slice(hashStart, hashEnd)),
        position: hashEnd + 1  // '"'
    };
}

/**
 * @private
 * @param {string} html
 * @param {number} position
 * @returns {ValueAndPosition}
 */
function parseIdHashAttribute (
    html: string,
    position: number
): ValueAndPosition<Undefined<SHA256Hash>> {
    const hashStart: number = position + DATA_ID_HASH_START.length;
    const hashEnd: number = hashStart + 64;

    if (
        !html.startsWith(DATA_ID_HASH_START, position) ||
        html.charAt(hashEnd) !== '"'
    ) {
        return {
            value: undefined,
            position
        };
    }

    return {
        value: ensureHash(html.slice(hashStart, hashEnd)),
        position: hashEnd + 1  // '"'
    };
}

/**
 * @private
 * @param {string} html - The full original HTML string
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position - The position within the HTML where this function should start
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseInnerHeader (
    html: string,
    expectedType: Undefined<Set<OneObjectTypeNames | '*'>>,
    position: number,
    itemprop: string
): ValueAndPosition<Undefined<TypeAndHashAndIdHash>> {
    if (itemprop === undefined) {
        throw new TypeError('Parameter "itemprop" is undefined');
    }

    // Outer <span> tag structure:
    // <span itemprop="..." data-hash="..." data-id-hash="..." itemscope
    //   itemtype="http://refin.io/[TYPE]">...</span>
    const startStr: string = `<span itemprop="${itemprop}" `;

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

    const itempropEnd: number = position + startStr.length;

    // Parse <span> tag attributes data-hash, data-id-hash only found in included objects. Those
    // are the values from the original Reference or ReferenceToId object, respectively.
    // However, even if there originally was a ReferenceToId object, which only has an ID hash
    // but no hash, there will be a concrete hash for the (one) actual object inserted for the
    // ID reference.
    const {value: hash, position: hashEnd}: ValueAndPosition<SHA256Hash> = parseHashAttribute(
        html,
        itempropEnd
    );

    const {value: idHash, position: idHashEnd}: ValueAndPosition<Undefined<SHA256Hash>> = parseIdHashAttribute(
        html,
        hashEnd
    );

    if (!html.startsWith(INNER_HEADER_TYPE_START, idHashEnd)) {
        throw new Error(
            `Expected string "${INNER_HEADER_TYPE_START}" at ${idHashEnd} not found;\nMicrodata: ${html}`
        );
    }

    const typeStart: number = idHashEnd + INNER_HEADER_TYPE_START.length;

    const {value: type, position: endPos}: ValueAndPosition<OneObjectTypeNames> = parseHeaderType(
        html,
        expectedType,
        typeStart
    );

    return {
        value: [type, hash, idHash],
        position: endPos
    };
}

/**
 * This function only parses the opening enclosing "`itemscope`" span tag, extracts the type
 * string and optionally compares it to a given expected type, and advances the position counter
 * to the next character after the tag it was responsible for parsing.
 *
 * ### Example
 *
 * ```html
 * <span itemscope itemtype="http://refin.io/Person">
 * ```
 *
 * leads to a return value of
 *
 * ```
 * {value: 'Person', position: 51}
 * ```
 *
 * **Note** that while `convertMicrodataToObject` takes a single string this function expects a
 * `Set` object to make it more flexible to accommodate `parseObject`, which also uses a `Set`
 * that it in turn receives from the recipe used to parse a *sub-*object.
 * @private
 * @param {string} html - The full original HTML string
 * @param {Set<OneObjectTypeNames|"*">} [expectedType] - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseHeader (
    html: string,
    expectedType: Undefined<Set<OneObjectTypeNames | '*'>>
): ValueAndPosition<OneObjectTypeNames> {
    if (!html.startsWith(OUTER_HEADER_TYPE_START, 0)) {
        // This is the outermost span tag, no excuses...
        throw new TypeError('This does not look like valid ONE microdata: ' + html);
    }

    return parseHeaderType(html, expectedType, OUTER_HEADER_TYPE_START.length);
}

/**
 * Parses an included ONE object inside a HTML microdata ONE object. Included objects always belong
 * to a property of their parent object. Since values on properties can be optional, and also
 * because while parsing an array of values we always eventually and expectedly run out of more
 * values (here: included ONE objects) to parse, this function may return `undefined` as value
 * when it does not find the expected object instead of throwing an error.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html - The full original HTML string
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position - The position within the HTML where this function should start
 * @param {RecipeRule} [rule] - Included objects have a rule associated with the `itemprop`
 * property they are assigned to. The rule **should have inheritance already resolved** (property
 * `inheritFromNamedRule`), which should be the case because this parameter is only used by the
 * calling function parseValue() which has passes its `rule` parameter through, which has the
 * same restriction/expectation.
 * @returns {ValueAndPosition}
 */
async function parseInnerObject (
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: Set<OneObjectTypeNames | '*'>,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition<Undefined<ReferenceObj | ReferenceToIdObj>>> {
    const {value, position: dataBegin}: ValueAndPosition<Undefined<TypeAndHashAndIdHash>> = parseInnerHeader(
        html, expectedType, position, rule.itemprop
    );

    // This happens when there is an array of included objects and the array ends, and a new
    // itemprop starts. Returning undefined and the original starting position tells the caller
    // to advance to the next item because all array items have been collected.
    if (value === undefined) {
        return {
            value: undefined,
            position
        };
    }

    const [type, hash, idHash]: TypeAndHashAndIdHash = value;

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: dataEnd}: ValueAndPosition<OneObjectTypes> = await parseData(
        WriteStorage,
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        html,
        // New position: Immediately after the end of the outer span tag with the type, which
        // surrounds the actual data span tags.
        dataBegin,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!html.startsWith(endStr, dataEnd)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${dataEnd}), Microdata: ${html}`
        );
    }

    // All inner objects are stored and then replaced by a reference object pointing to their
    // representation in storage.
    const result: AnyObjectCreation = await WriteStorage.storeObject(obj);

    if (result.hash !== hash || result.idHash !== idHash) {
        throw new Error(
            `Hash mismatch, expected hash/idHash ${hash}/${String(idHash)}, got ${result.hash}/${String(
                result.idHash)}`
        );
    }

    let ref: Undefined<ReferenceObj | ReferenceToIdObj>;

    if (rule.referenceTo instanceof Set) {
        ref = {
            type: 'Reference',
            hash: result.hash
        };
    } else if (rule.idReferenceTo instanceof Set) {
        if (result.idHash === undefined) {
            throw new Error(`Expected a versioned object, got ${obj.type}`);
        }

        ref = {
            type: 'ReferenceToId',
            idHash: result.idHash
        };
    }

    return {
        value: ref,
        // New position: Immediately after the closing </span> of the (sub?-)object we just
        // finished parsing.
        position: dataEnd + endStr.length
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
 *   arrays. It tries to apply a rule from ObjectRecipes.getRecipe(type).rule to the HTML until
 *   there either is no more HTML left or the remaining HTML does not fit the rule it is
 *   working on.
 *
 * **Note** that while `convertMicrodataToObject` takes a single string this function expects a
 * `Set` object because it needs to be more flexible: It uses the recipe rule's `type` property
 * which is a `Set` object.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html - The full original HTML string
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
async function parseObject (
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: Set<OneObjectTypeNames | '*'>
): Promise<AnyObjectCreation> {
    const {value: type, position: dataBegin}: ValueAndPosition<OneObjectTypeNames> = parseHeader(
        html, expectedType
    );

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: dataEnd}: ValueAndPosition<OneObjectTypes> = await parseData(
        WriteStorage,
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        html,
        dataBegin,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</span>';

    if (!html.startsWith(endStr, dataEnd)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${dataEnd}), Microdata: ${html}`
        );
    }

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (dataEnd + endStr.length < html.length) {
        throw new Error(`Failed to parse ${html.length - dataEnd + endStr.length} characters`);
    }

    // The "await" (some day) allows a complete async. stacktrace
    return await WriteStorage.storeObject(obj);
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
 * @static
 * @async
 * @param {WriteStorageApi} WriteStorage - Since this function writes to storage it needs to be
 * called from a module that is run through a {@link PlanObj|Plan}. The
 * `createObjects` function of that Plan module receives a {@link WriteStorageApi} object with
 * functions that allow writes to ONE storage.
 * @param {string} html - One object in HTML (MicroData) representation
 * @param {(OneObjectTypeNames|Array<OneObjectTypeNames>)} [expectedType] - An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `TypeError` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {Promise<AnyObjectCreation>} Returns the result of storing the exploded object. All
 * inner objects were stored separately and replaced by Reference objects.
 * @throws {(Error|TypeError)}
 */
export async function explode (
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: OneObjectTypeNames | '*' | ReadonlyArray<OneObjectTypeNames> = '*'
): Promise<AnyObjectCreation> {
    if (html === undefined) {
        throw new TypeError('Mandatory string parameter (HTML) missing');
    }

    // The "await" (some day) allows a complete async. stacktrace
    return await parseObject(
        WriteStorage,
        html,
        new Set(Array.isArray(expectedType) ? expectedType : [expectedType])
    );
}
