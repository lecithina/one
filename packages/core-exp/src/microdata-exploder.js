// @flow
'use strict';

/*************************************************************************************************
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
 *************************************************************************************************/

/* eslint-disable no-await-in-loop */

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    RecipeRule,
    ReferenceObj,
    ReferenceToIdObj
} from './core-types.js';
import type {ValueAndPosition} from './microdata-to-object.js';
import type {AnyObjectCreation, WriteStorageApi} from './storage.js';
import type {Null} from './type-checks.js';


const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule} rule A rule **with inheritance already resolved** (property
 * `inheritFromNamedRule`)
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
const parseValue = async function (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition> {
    if (rule.referenceTo instanceof Set || rule.idReferenceTo instanceof Set) {
        // An included object.
        const {value, position: newPosition}: ValueAndPosition = await parseObject(
            WriteStorage,
            html,
            new Set(
                rule.referenceTo instanceof Set ?
                    ['Reference', ...rule.referenceTo] :
                    // Type cast to "any": Flow does not understand that because of the if() above
                    // we know for sure that idReferenceTo is a Set
                    ['ReferenceToId', ...(rule.idReferenceTo: any)]
            ),
            position,
            rule
        );

        return {
            value,
            position: newPosition
        };
    }

    if (Array.isArray(rule.rule)) {
        // An included object.
        const {value, position: newPosition}: ValueAndPosition = await parseNestedData(
            WriteStorage,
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

        const valueEnd: number = isHashLink ?
            // We expect a hash of fixed string length. The regex-check below ensures the values
            // correctness.
            valueStart + 64 :
            // Find the end tag (</a> or </span>), but only match the "<" because we might miss
            // errors in the HTML (an unescaped "<").
            html.indexOf('<', valueStart);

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

        const value = MicrodataToObject.convertJsType(rule.valueType, valueStr, rule.parser);

        // This _must_ be a string value or somebody managed to sneak an impossible recipe
        // by our Recipe type check.
        if (
            rule.regexp !== undefined &&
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
    } else {
        return {
            value: undefined,
            position
        };
    }
};

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule} rule A rule **with inheritance already resolved** (property
 * `inheritFromNamedRule`)
 * @returns {ValueAndPosition} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 */
const parseArrayOfValues = async function (
    WriteStorage: WriteStorageApi,
    html: string,
    position: number,
    rule: RecipeRule
): Promise<ValueAndPosition> {
    let newPosition: number = position;
    let value: any;

    const values = [];

    // An old-fashioned loop to reduce even tiny overhead.
    do {
        ({value, position: newPosition} = await parseValue(WriteStorage, html, newPosition, rule));

        if (value !== undefined) {
            values.push(value);
        }
    } while (value !== undefined);

    return {
        value: values.length === 0 && rule.optional === true ? undefined : values,
        position: newPosition
    };
};

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html The full original HTML string
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule[]} rules An array of rules corresponding to all rules for a given ONE
 * object type from ONE object recipes
 * @param {string} itemprop
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
const parseNestedData = async function (
    WriteStorage: WriteStorageApi,
    html: string,
    rules: $ReadOnlyArray<RecipeRule>,
    position: number,
    itemprop: string
): Promise<ValueAndPosition> {
    // The type is the last word in the URL value of attribute "itemtype":
    // <span itemscope itemtype="http://gecko.io/[TYPE]">...</span>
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
        const actualRule: RecipeRule = ObjectRecipes.resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        ({value, position: newPosition} = actualRule.list === undefined ?
            // Returns one value (string|number|boolean|Object)
            await parseValue(WriteStorage, html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            await parseArrayOfValues(WriteStorage, html, newPosition, actualRule));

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
 * @private
 * @param {WriteStorageApi} WriteStorage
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
const parseData = async function (
    WriteStorage: WriteStorageApi,
    type: OneObjectTypeNames,
    html: string,
    position: number,
    rules: $ReadOnlyArray<RecipeRule>
): Promise<ValueAndPosition> {
    // The ONE object to add the parsed data to, pre-filled with the "type"property.
    const obj = {type};

    let newPosition: number = position;
    let value: any;

    // An old-fashioned loop to reduce overhead (I measured it, last time end of 2018).
    const rulesLength: number = rules.length;

    for (let i = 0; i < rulesLength; i++) {
        const actualRule: RecipeRule = ObjectRecipes.resolveRuleInheritance(rules[i]);

        // If there is no data for a rule "undefined" is returned and the position pointer
        // remains unchanged. We ignore missing values.
        // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        ({value, position: newPosition} = actualRule.list === undefined ?
            // Returns one value (string|number|boolean|Object)
            await parseValue(WriteStorage, html, newPosition, actualRule) :
            // Returns array of (string|number|boolean|Object)
            await parseArrayOfValues(WriteStorage, html, newPosition, actualRule));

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
};

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {string} html The full original HTML string
 * @param {null|Set<OneObjectTypeNames|"*">} expectedType Expect certain type strings, or null if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {number} position The position within the HTML where this function should start
 * @param {RecipeRule} [rule] Included objects have a rule associated with the `itemprop`
 * property they are assigned to. The rule **should have inheritance already resolved** (property
 * `inheritFromNamedRule`), which should be the case because this parameter is only used by the
 * calling function parseValue() which has passes its `rule` parameter through, which has the
 * same restriction/expectation.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
const parseObject = async function (
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: Null<Set<OneObjectTypeNames | '*'>>,
    position: number,
    rule?: RecipeRule
): Promise<ValueAndPosition> {
    const {value: type, position: dataPosition}: ValueAndPosition = MicrodataToObject.parseType(
        html, expectedType, position, rule === undefined ? undefined : rule.itemprop
    );

    // This happens when there is an array of included objects and the array ends, and a new
    // itemprop starts. Returning undefined and the original starting position tells the caller
    // to advance to the next item because all array items have been collected.
    if (type === undefined && dataPosition === position) {
        return {
            value: undefined,
            position
        };
    }

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: newPosition}: ValueAndPosition = await parseData(
        WriteStorage,
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        html,
        // New position: Immediately after the end of the outer span tag with the type, which
        // surrounds the actual data span tags.
        dataPosition,
        ObjectRecipes.getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr: string = '</span>';

    if (!html.startsWith(endStr, newPosition)) {
        throw new Error(
            `Expected end-tag ${endStr} not found (position: ${newPosition}), Microdata: ${html}`
        );
    }

    // The main object does not belong to an "itemprop" property because it does not have a
    // parent object, but all inner objects do.
    if (rule === undefined) {
        return {
            value: obj,
            // New position: Immediately after the closing </span> of the (sub?-)object we just
            // finished parsing.
            position: newPosition + endStr.length
        };
    }

    // All inner objects are stored and then replaced by a reference object pointing to their
    // representation in storage.
    const result: AnyObjectCreation = await WriteStorage.storeObject(obj);

    let ref: ReferenceObj | ReferenceToIdObj;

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
        position: newPosition + endStr.length
    };
};

/**
 * @param {WriteStorageApi} WriteStorage Since this function writes to storage it needs to be
 * called from a module that is run through a {@link module:plan|Plan}. The
 * `createObjects` function of that Plan module receives a {@link WriteStorageApi} object with
 * functions that allow writes to ONE storage.
 * @param {string} html One object in HTML (MicroData) representation
 * @param {(OneObjectTypeNames|Array<OneObjectTypeNames>)} [expectedType] An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * (`TypeError`) when attempting to parse the microdata
 * @returns {AnyObjectCreation} Returns the result of storing the exploded object. All inner
 * objects were stored separately and replaced by Reference objects.
 * @throws {(Error|TypeError)}
 */
module.exports.explode = async function (
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType?: OneObjectTypeNames | Array<OneObjectTypeNames>
): Promise<AnyObjectCreation> {
    if (html === undefined) {
        throw new TypeError('Mandatory string parameter (HTML) missing');
    }

    // noinspection NestedConditionalExpressionJS
    const {value: obj, position}: ValueAndPosition = await parseObject(
        WriteStorage,
        html,
        expectedType ?
            new Set(Array.isArray(expectedType) ? expectedType : [expectedType]) :
            null,
        0
    );

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (obj === undefined || position < html.length) {
        throw new Error(`Failed to parse ${html.length - position} characters`);
    }

    try {
        // The "await" enables the try/catch for the promise
        return await WriteStorage.storeObject(obj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
