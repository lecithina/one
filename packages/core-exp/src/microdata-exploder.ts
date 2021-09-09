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
 *   unversioned reference depending on rule.referenceToObj or rule.referenceToId) after saving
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

/**
 * This type is used in the ONE microdata parsing modules. It is used to return the value that a
 * particular parser sub-function successfully parsed (if any) and up to what position in the
 * microdata string it advanced.
 * @private
 * @typedef {object} ValueAndPosition
 * @property {*} value - Any value, this is the result of parsing a ONE microdata string.
 * @property {number} position - The position in the microdata string up to which parsing got so far
 */
interface ValueAndPosition<T> {
    readonly value: T;
    readonly position: number;
}

/**
 * @private
 * @typedef {Array<OneObjectTypeNames|SHA256IdHash>} TypeAndHashAndIdHash
 */
type TypeAndHashAndIdHash = [OneObjectTypeNames, SHA256Hash, undefined | SHA256IdHash];

import {createError} from './errors';
import type {ParseContext} from './microdata-to-object';
import {
    breakMicrodataIntoArray,
    CONVERSION_FUNCTIONS,
    findClosingTag,
    unescapeFromHtml
} from './microdata-to-object';
import {
    ensureValidTypeName,
    getRecipe,
    resolveRuleInheritance
} from './object-recipes';
import {getHashLinkTypeFromRule} from './object-to-microdata';
import type {
    BagValue,
    MapValue,
    ObjectValue,
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeRule,
    ReferenceValueTypes,
    SetValue,
    ValueType
} from './recipes';

import type {AnyObjectCreation, WriteStorageApi} from './storage';
import {substrForceMemCopy} from './util/string';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {ensureHash, ensureIdHash, isHash} from './util/type-checks';

const EXTRACT_FUNCTIONS = {
    primitive: extractPrimitiveTypeFromMicrodata,
    reference: extractReferenceTypeFromMicrodata,
    unorderedArray: extractUnorderedListTypeFromMicrodata,
    orderedArray: extractOrderedListTypeFromMicrodata,
    map: extractMapTypeFromMicrodata,
    obj: extracObjectTypeFromMicrodata
} as const;

function extractMicrodataWithTag(html: string, position: number): {start: number; end: number} {
    const firstPos = position;

    let newPos = html.indexOf('>', position) + 1;

    let openTagsCount = 1;

    while (openTagsCount > 0) {
        newPos = html.indexOf('<', newPos) + 1;

        if (newPos === 0) {
            throw createError('M2IH-FET1', {position, html});
        }

        if (html.charAt(newPos) === '/') {
            openTagsCount -= 1;
        } else {
            openTagsCount += 1;
        }
    }

    return {start: firstPos, end: html.indexOf('>', newPos) + 1};
}

/**
 * Extracts any primitive type from the given microdata. {@link PrimiteValueTypes}
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule.itemprop} rule
 * @param {boolean} isNested
 * @returns {unknown}
 */
function extractPrimitiveTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    isNested: boolean = false
): unknown {
    // if the given type is a nested one, the value exists by itself, without span tags
    if (isNested) {
        return CONTEXT.html;
    }

    const startStr = `<span itemprop="${rule.itemprop}">`;
    const endStr = '</span>';
    const startStrLen = startStr.length;

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    const valueStart = CONTEXT.position + startStrLen;
    const valueEnd = CONTEXT.html.indexOf('<', valueStart);

    const valueStr = substrForceMemCopy(CONTEXT.html, valueStart, valueEnd - valueStart);
    CONTEXT.position += startStrLen + valueStr.length + endStr.length;

    return valueStr;
}

/**
 * Extracts a SHA256 from the given microdata
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule.itemprop} rule
 * @param {ReferenceValueTypes.type} referenceType
 * @param {boolean} isNested
 * @returns {unknown}
 */
function extractReferenceTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    referenceType: ReferenceValueTypes['type'],
    isNested: boolean = false
): unknown {
    const startStr = isNested
        ? `<a data-type="${getHashLinkTypeFromRule(referenceType)}">`
        : `<a itemprop="${rule.itemprop}" data-type="${getHashLinkTypeFromRule(referenceType)}">`;
    const endStr = '</a>';
    const startStrLen = startStr.length; // + {hash}"> = 64 + 2

    const valueStart = CONTEXT.position + startStrLen;
    const valueEnd = CONTEXT.html.indexOf('<', valueStart);

    const valueStr = substrForceMemCopy(CONTEXT.html, valueStart, valueEnd - valueStart);

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    if (!isHash(valueStr)) {
        return undefined;
    }
    CONTEXT.position += startStrLen + valueStr.length + endStr.length;
    return valueStr;
}

/**
 * Extracts an ordered list from the given microdata.
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule} rule
 * @param {StringValue | IntegerValue | NumberValue | BooleanValue | StringifiableValue |
 *     ReferenceToObjValue | ReferenceToIdValue | ReferenceToClobValue | ReferenceToBlobValue |
 *     MapValue | BagValue | ArrayValue | SetValue | ObjectValue} itemType
 * @param {boolean} isNested
 * @param {WriteStorageApi} WriteStorage
 * @returns {unknown[] | undefined}
 */
async function extractOrderedListTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    itemType: BagValue['item'] | SetValue['item'],
    isNested: boolean = false,
    WriteStorage: WriteStorageApi
): Promise<unknown[] | undefined> {
    let startStr;

    if (isNested) {
        startStr = '<ol>';
    } else {
        startStr = `<ol itemprop="${rule.itemprop}">`;
    }

    const endStr = '</ol>';
    const startStrLen = startStr.length;

    if (CONTEXT.html.startsWith(startStr + endStr)) {
        CONTEXT.position += (startStr + endStr).length;
        return [];
    }

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    const closingTagPosition = findClosingTag(CONTEXT.html, CONTEXT.position + startStrLen);

    const extractedValues = breakMicrodataIntoArray(
        CONTEXT.html,
        '<li>',
        '</li>',
        CONTEXT.position + startStrLen,
        closingTagPosition
    );

    CONTEXT.position = closingTagPosition + endStr.length;

    return await Promise.all(
        extractedValues.map(async li => {
            return await parseMicrodataByTheExpectedType(
                itemType,
                rule,
                // isolated CONTEXT
                {
                    ...CONTEXT,
                    position: 0,
                    html: li
                },
                WriteStorage
            );
        })
    );
}

/**
 * Extracts map object from the given microdata.
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule.itemprop} rule
 * @param {MapValue} valueType
 * @param {boolean} isNested
 * @param {WriteStorageApi} WriteStorage
 * @returns {Map<unknown, unknown>}
 */
async function extractMapTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    valueType: MapValue,
    isNested: boolean = false,
    WriteStorage: WriteStorageApi
): Promise<Promise<Map<unknown, unknown>> | undefined> {
    let startStr;

    if (isNested) {
        startStr = '<dl>';
    } else {
        startStr = `<dl itemprop="${rule.itemprop}">`;
    }

    const endStr = '</dl>';
    const startStrLen = startStr.length;

    if (CONTEXT.html.startsWith(startStr + endStr, CONTEXT.position)) {
        CONTEXT.position += (startStr + endStr).length;
        return new Map();
    }

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    const endTagPosition = findClosingTag(CONTEXT.html, CONTEXT.position + startStrLen);

    const unWrappedMicrodata = CONTEXT.html.slice(CONTEXT.position + startStrLen, endTagPosition);

    const extractedValues = [];
    let newStartPos = 0;

    while (!(newStartPos >= unWrappedMicrodata.length)) {
        const newEndPosition = findClosingTag(unWrappedMicrodata, newStartPos + '<dt>'.length);

        extractedValues.push(unWrappedMicrodata.slice(newStartPos+ '<dt>'.length, newEndPosition));
        newStartPos = newEndPosition + '</dt>'.length;
    }

    CONTEXT.position = endTagPosition + endStr.length;

    const valueMap = new Map();

    // policy: map's microdata always has one value as the key and one value as the map's value
    for (let i = 0; i < extractedValues.length; i += 2) {
        const key = await parseMicrodataByTheExpectedType(
            valueType.key,
            rule,
            // isolated CONTEXT
            {
                ...CONTEXT,
                position: 0,
                html: extractedValues[i]
            },
            WriteStorage
        );

        const value = await parseMicrodataByTheExpectedType(
            valueType.value,
            rule,
            // isolated CONTEXT
            {
                ...CONTEXT,
                position: 0,
                html: extractedValues[i + 1]
            },
            WriteStorage
        );

        valueMap.set(key, value);
    }

    return valueMap;
}

/**
 * Extracts an unordered list from the given microdata.
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule} rule
 * @param {StringValue | IntegerValue | NumberValue | BooleanValue | StringifiableValue |
 *     ReferenceToObjValue | ReferenceToIdValue | ReferenceToClobValue | ReferenceToBlobValue |
 *     MapValue | BagValue | ArrayValue | SetValue | ObjectValue} itemType
 * @param {boolean} isNested
 * @param {WriteStorageApi} WriteStorage
 * @returns {unknown[] | undefined}
 */
async function extractUnorderedListTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    itemType: BagValue['item'] | SetValue['item'],
    isNested: boolean = false,
    WriteStorage: WriteStorageApi
): Promise<unknown[] | undefined> {
    let startStr;

    if (isNested) {
        startStr = '<ul>';
    } else {
        startStr = `<ul itemprop="${rule.itemprop}">`;
    }

    const endStr = '</ul>';
    const startStrLen = startStr.length;

    if (CONTEXT.html.startsWith(startStr + endStr)) {
        CONTEXT.position += (startStr + endStr).length;
        return [];
    }

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    const endTagPosition = findClosingTag(CONTEXT.html, CONTEXT.position + startStrLen);

    const extractedValues = breakMicrodataIntoArray(
        CONTEXT.html,
        '<li>',
        '</li>',
        CONTEXT.position + startStrLen,
        endTagPosition
    );

    CONTEXT.position = endTagPosition + endStr.length;

    return await Promise.all(
        extractedValues.map(async li => {
            return await parseMicrodataByTheExpectedType(
                itemType,
                rule,
                // isolated CONTEXT
                {
                    ...CONTEXT,
                    position: 0,
                    html: li
                },
                WriteStorage
            );
        })
    );
}

/**
 * Extracts an object from the given microdata.
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule} rule
 * @param {ObjectValue} valueType
 * @param {WriteStorageApi} WriteStorage
 * @returns {unknown}
 */
async function extracObjectTypeFromMicrodata(
    CONTEXT: ParseContext,
    rule: RecipeRule,
    valueType: ObjectValue,
    WriteStorage: WriteStorageApi
): Promise<unknown> {
    let startStr;
    let endStr;

    if (CONTEXT.html.startsWith(`<span itemprop="${rule.itemprop}">`, CONTEXT.position)) {
        // if its standalone object, it has itemprop
        startStr = `<span itemprop="${rule.itemprop}"><ul>`;
        endStr = '</ul></span>';
    } else {
        startStr = '<ul>';
        endStr = '</ul>';
    }

    const startStrLen = startStr.length;

    if (
        CONTEXT.html.startsWith(
            `<span itemprop="${rule.itemprop}"><ul></ul></span>`,
            CONTEXT.position
        )
    ) {
        return {};
    }

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        return undefined;
    }

    const endTagPosition = findClosingTag(CONTEXT.html, CONTEXT.position + startStrLen);

    const unWrappedMicrodata = CONTEXT.html.slice(startStr.length, endTagPosition);

    const extractedValues = [];
    let newStartPos = 0;

    while (!(newStartPos >= unWrappedMicrodata.length)) {
        const newE = extractMicrodataWithTag(unWrappedMicrodata, newStartPos);
        extractedValues.push(unWrappedMicrodata.slice(newE.start, newE.end));

        newStartPos = newE.end;
    }

    const obj: {[key: string]: unknown} = {};
    await Promise.all(
        extractedValues.map(async microdata => {
            for (const objectRule of valueType.rules) {
                if (
                    microdata.startsWith(
                        `itemprop="${objectRule.itemprop}">`,
                        microdata.indexOf('itemprop')
                    )
                ) {
                    obj[objectRule.itemprop] = parseMicrodataByTheExpectedType(
                        objectRule.itemtype,
                        objectRule,
                        // isolated CONTEXT
                        {
                            ...CONTEXT,
                            position: 0,
                            html: microdata
                        },
                        WriteStorage
                    );
                    break;
                }
            }
        })
    );
    CONTEXT.position = endTagPosition + endStr.length;
    return obj;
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
 * Parses the base64 encoded string in an imploded ReferenceToBlob <span> tag and saves the BLOB.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule} rule
 * @returns {Promise<ValueAndPosition>}
 */
async function parseInnerBlob(
    WriteStorage: WriteStorageApi,
    CONTEXT: ParseContext,
    rule: RecipeRule
): Promise<unknown> {
    if (
        !CONTEXT.html
            .substr(CONTEXT.position)
            .startsWith('<span itemprop="' + rule.itemprop + '" data-hash=')
    ) {
        return undefined;
    }

    const start = CONTEXT.position + BLOB_START_LENGTH + rule.itemprop.length;
    const end = CONTEXT.html.indexOf('<', start);

    const stream = WriteStorage.createFileWriteStream('base64');

    stream.write(CONTEXT.html.slice(start, end));
    await stream.end();

    const writeResult = await stream.promise;
    CONTEXT.position = end + 7; // '</span>'.length
    return writeResult.hash;
}

/**
 * Parses the HTML-escaped string in an imploded ReferenceToClob <span> tag and saves the
 * UTF-8 CLOB.
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @param {ParseContext} CONTEXT
 * @param {RecipeRule} rule
 * @returns {Promise<ValueAndPosition>}
 */
async function parseInnerClob(
    WriteStorage: WriteStorageApi,
    CONTEXT: ParseContext,
    rule: RecipeRule
): Promise<unknown> {
    if (
        !CONTEXT.html
            .substr(CONTEXT.position)
            .startsWith('<span itemprop="' + rule.itemprop + '" data-hash=')
    ) {
        return undefined;
    }

    const start = CONTEXT.position + BLOB_START_LENGTH + rule.itemprop.length;
    const end = CONTEXT.html.indexOf('<', start);

    const writeResult = await WriteStorage.storeUTF8Clob(
        unescapeFromHtml(CONTEXT.html.slice(start, end))
    );
    CONTEXT.position = end + 7; // '</span>'.length

    return writeResult.hash;
}

/**
 * @static
 * @param {RecipeRule} rule - A rule object from ONE object recipes
 * @param {ParseContext} CONTEXT
 * @param {WriteStorageApi} WriteStorage
 * @returns {undefined|*} The type of the value depends on the value of the optional
 * rule.valueType property, which if not present is assumed to be "string".
 * @throws {Error}
 */
export async function parseValue(
    rule: RecipeRule,
    CONTEXT: ParseContext,
    WriteStorage: WriteStorageApi
): Promise<ValueAndPosition<unknown>> {
    return {
        value: await parseMicrodataByTheExpectedType(rule.itemtype, rule, CONTEXT, WriteStorage),
        position: CONTEXT.position
    };
}

/**
 *
 * @param {ValueType} valueType
 * @param {RecipeRule} rule
 * @param {ParseContext} CONTEXT
 * @param {WriteStorageApi} WriteStorage
 * @param {boolean} isNested
 * @returns {unknown}
 */
async function parseMicrodataByTheExpectedType(
    valueType: ValueType = {type: 'string'},
    rule: RecipeRule,
    CONTEXT: ParseContext,
    WriteStorage: WriteStorageApi,
    isNested: boolean = false
): Promise<unknown> {
    switch (valueType.type) {
        case 'string': {
            const valueStr = EXTRACT_FUNCTIONS.primitive(CONTEXT, rule, isNested);

            // This _must_ be a string value or somebody managed to sneak an impossible recipe
            // by our Recipe type check. In type-check's ensureRecipeRule() we ensure that a RegExp
            // can only be set for string properties, but we still check if it is a string because the
            // static type checker does not understand that larger context. Plus, extra safety.
            if (
                valueStr !== undefined &&
                valueType.regexp &&
                !new RegExp(
                    CONVERSION_FUNCTIONS.regexp(valueType.regexp as unknown as string)
                ).test(valueStr as string)
            ) {
                throw createError('M2O-PV3', {
                    value: valueStr,
                    regexp: CONVERSION_FUNCTIONS.regexp(valueType.regexp as unknown as string)
                });
            }

            return valueStr
                ? CONVERSION_FUNCTIONS[valueType.type || 'string'](valueStr as string)
                : valueStr;
        }
        case 'integer':
        case 'number':
        case 'boolean':
        case 'stringifiable': {
            const valueStr = EXTRACT_FUNCTIONS.primitive(CONTEXT, rule, isNested);

            return valueStr
                ? CONVERSION_FUNCTIONS[valueType.type || 'string'](valueStr as string)
                : valueStr;
        }
        case 'referenceToObj': {
            return await parseInnerObject(
                WriteStorage,
                CONTEXT,
                valueType.allowedTypes,
                rule,
                'obj'
            );
        }
        case 'referenceToId': {
            return await parseInnerObject(
                WriteStorage,
                CONTEXT,
                valueType.allowedTypes,
                rule,
                'id'
            );
        }
        case 'referenceToClob': {
            return await parseInnerClob(WriteStorage, CONTEXT, rule);
        }
        case 'referenceToBlob': {
            return await parseInnerBlob(WriteStorage, CONTEXT, rule);
        }
        case 'array': {
            return await EXTRACT_FUNCTIONS.unorderedArray(
                CONTEXT,
                rule,
                valueType.item,
                isNested,
                WriteStorage
            );
        }
        case 'map':
            return await EXTRACT_FUNCTIONS.map(CONTEXT, rule, valueType, isNested, WriteStorage);
        case 'bag': {
            return await EXTRACT_FUNCTIONS.orderedArray(
                CONTEXT,
                rule,
                valueType.item,
                isNested,
                WriteStorage
            );
        }
        case 'set': {
            return new Set(
                await EXTRACT_FUNCTIONS.orderedArray(
                    CONTEXT,
                    rule,
                    valueType.item,
                    isNested,
                    WriteStorage
                )
            );
        }
        case 'object':
            return await EXTRACT_FUNCTIONS.obj(CONTEXT, rule, valueType, WriteStorage);
    }

    return undefined;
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
async function parseData(
    WriteStorage: WriteStorageApi,
    type: OneObjectTypeNames,
    html: string,
    position: number,
    rules: readonly RecipeRule[]
): Promise<ValueAndPosition<OneObjectTypes>> {
    // The ONE object to add the parsed data to, pre-filled with the "type" property.
    // Type cast because this still needs to be filled with data properties
    const obj: Record<string, any> = {$type$: type};
    let newPosition = position;
    let value;
    const CONTEXT = {html, position, isIdObj: false};

    for (const rule of rules) {
        const actualRule = resolveRuleInheritance(rule);

        ({value, position: newPosition} = await parseValue(actualRule, CONTEXT, WriteStorage));

        if (value === undefined && actualRule.optional !== true) {
            throw createError('MEX-PD1', {itemprop: actualRule.itemprop});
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
function parseHeaderType(
    html: string,
    expectedType: undefined | Set<OneObjectTypeNames | '*'>,
    position: number
): ValueAndPosition<OneObjectTypeNames> {
    // Find the type string: between the end of startStr and "> completing the tag
    const type = ensureValidTypeName(
        html.slice(
            position, // from
            html.indexOf('">', position) // to
        )
    );

    // Type check:
    // 1) For included sub-objects always using the Set from rule.referenceToObj
    // 2) For top-level objects only when the caller of the module-export convert function
    //    included a type string
    if (expectedType && !(expectedType.has(type) || expectedType.has('*'))) {
        throw createError('MEX-PHD1', {expected: Array.from(expectedType), type, html});
    }

    return {
        value: type,
        position: position + type.length + 2 // ">
    };
}

// The type is the last word in the URL value of attribute "itemtype":
// <span itemscope itemtype="//refin.io/[TYPE]">...</span>
const OUTER_HEADER_TYPE_START = '<div itemscope itemtype="//refin.io/';
const INNER_HEADER_TYPE_START = 'itemscope itemtype="//refin.io/';
const DATA_HASH_START = 'data-hash="';
const DATA_ID_HASH_START = ' data-id-hash="';

/**
 * @private
 * @param {string} html
 * @param {number} position
 * @returns {ValueAndPosition}
 */
function parseHashAttribute(html: string, position: number): ValueAndPosition<SHA256Hash> {
    const hashStart = position + DATA_HASH_START.length;
    const hashEnd = hashStart + 64;

    if (!html.startsWith(DATA_HASH_START, position) || html.charAt(hashEnd) !== '"') {
        throw createError('MEX-PHA1', {position, html});
    }

    return {
        value: ensureHash(html.slice(hashStart, hashEnd)),
        position: hashEnd + 1 // '"'
    };
}

/**
 * @private
 * @param {string} html
 * @param {number} position
 * @returns {ValueAndPosition}
 */
function parseIdHashAttribute(
    html: string,
    position: number
): ValueAndPosition<undefined | SHA256IdHash> {
    const hashStart = position + DATA_ID_HASH_START.length;
    const hashEnd = hashStart + 64;

    if (!html.startsWith(DATA_ID_HASH_START, position) || html.charAt(hashEnd) !== '"') {
        return {
            value: undefined,
            position
        };
    }

    return {
        value: ensureIdHash(html.slice(hashStart, hashEnd)),
        position: hashEnd + 1 // '"'
    };
}

/**
 * @private
 * @param {ParseContext} CONTEXT
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {string} itemprop - This property is set for included objects assigned to a property
 * of a higher-level object.
 * @returns {ValueAndPosition}
 * @throws {Error}
 */
function parseInnerHeader(
    CONTEXT: ParseContext,
    expectedType: undefined | Set<OneObjectTypeNames | '*'>,
    itemprop: string
): ValueAndPosition<undefined | TypeAndHashAndIdHash> {
    if (itemprop === undefined) {
        throw createError('MEX-PIH1');
    }

    // Outer <span> tag structure:
    // <span itemprop="..." data-hash="..." data-id-hash="..." itemscope
    //   itemtype="//refin.io/[TYPE]">...</span>
    const startStr = `<span itemprop="${itemprop}" `;

    if (!CONTEXT.html.startsWith(startStr, CONTEXT.position)) {
        // ...but if we expect an included object (when "itemprop" exists in the outer
        // span tag of the object) not finding an object is okay, since all properties are
        // optional (we don't check the mandatory ID-properties because a) we assume such an
        // object can't be written, and b) we return what we find and leave judgment to the
        // caller; be strict when writing data but be lenient when reading).
        return {
            value: undefined,
            position: CONTEXT.position
        };
    }

    const itempropEnd = CONTEXT.position + startStr.length;

    // Parse <span> tag attributes data-hash, data-id-hash only found in included objects. Those
    // are the values from the original Reference or ReferenceToId object, respectively.
    // However, even if there originally was a ReferenceToId object, which only has an ID hash
    // but no hash, there will be a concrete hash for the (one) actual object inserted for the
    // ID reference.
    const {value: hash, position: hashEnd} = parseHashAttribute(CONTEXT.html, itempropEnd);
    const {value: idHash, position: idHashEnd} = parseIdHashAttribute(CONTEXT.html, hashEnd);

    if (!CONTEXT.html.startsWith(OUTER_HEADER_TYPE_START, idHashEnd + 1)) {
        throw createError('MEX-PIH2', {
            expected: INNER_HEADER_TYPE_START,
            idHashEnd,
            html: CONTEXT.html
        });
    }

    const typeStart = idHashEnd + OUTER_HEADER_TYPE_START.length + 1;

    const {value: type, position: endPos} = parseHeaderType(CONTEXT.html, expectedType, typeStart);
    CONTEXT.position = endPos;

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
 * <span itemscope itemtype="//refin.io/Person">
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
function parseHeader(
    html: string,
    expectedType: undefined | Set<OneObjectTypeNames | '*'>
): ValueAndPosition<OneObjectTypeNames> {
    if (!html.startsWith(OUTER_HEADER_TYPE_START, 0)) {
        // This is the outermost span tag, no excuses...
        throw createError('MEX-PH1', {html});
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
 * @param {ParseContext} CONTEXT
 * @param {Set<OneObjectTypeNames|"*">} expectedType - Expect certain type strings, or '*' if
 * we should accept any ONE object type that we have a recipe for. For included sub-objects this
 * is set to the Set object of the recipe rule, for top-level objects this is set by the caller.
 * @param {RecipeRule} [rule] - Included objects have a rule associated with the `itemprop`
 * property they are assigned to. The rule **should have inheritance already resolved** (property
 * `inheritFrom`), which should be the case because this parameter is only used by the
 * calling function parseValue() which has passes its `rule` parameter through, which has the
 * same restriction/expectation.
 * @param {'obj' | 'id'} referenceTo
 * @returns {ValueAndPosition}
 */
async function parseInnerObject(
    WriteStorage: WriteStorageApi,
    CONTEXT: ParseContext,
    expectedType: Set<OneObjectTypeNames | '*'>,
    rule: RecipeRule,
    referenceTo: 'obj' | 'id'
): Promise<unknown> {
    const {value, position: dataBegin} = parseInnerHeader(CONTEXT, expectedType, rule.itemprop);

    // This happens when there is an array of included objects and the array ends, and a new
    // itemprop starts. Returning undefined and the original starting position tells the caller
    // to advance to the next item because all array items have been collected.
    if (value === undefined) {
        return undefined;
    }

    const [type, hash, idHash] = value;

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: dataEnd} = await parseData(
        WriteStorage,
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        CONTEXT.html,
        // New position: Immediately after the end of the outer span tag with the type, which
        // surrounds the actual data span tags.
        dataBegin,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</div>';

    if (!CONTEXT.html.startsWith(endStr, dataEnd)) {
        throw createError('MEX-PIO1', {endStr, dataEnd, html: CONTEXT.html});
    }

    // All inner objects are stored and then replaced by a reference object pointing to their
    // representation in storage.
    const result = await WriteStorage.storeObject(obj);

    // Microdata attribute data-id-hash of the included object's outer span tag will be undefined
    // unless it was included through ReferenceToId.
    // The imploder could include the ID hash always, i.e. not just for ReferenceToId but also
    // for Reference if the referenced object is a versioned one, but that would be useless. If
    // the hash is correct there is no (non-theoretical) way that the ID hash is wrong. On the
    // other hand we always have a hash because a concrete object was sent.
    if (result.hash !== hash || (idHash !== undefined && result.idHash !== idHash)) {
        throw createError('MEX-PIO2', {hash, idHash, rHash: result.hash, rIdHash: result.idHash});
    }

    let ref: undefined | SHA256Hash | SHA256IdHash;

    if (referenceTo === 'obj') {
        ref = result.hash;
    } else if (referenceTo === 'id') {
        if (result.idHash === undefined) {
            // Potential rollback of saving the object is up to the Plan
            throw createError('MEX-PIO3', {type: obj.$type$});
        }

        ref = result.idHash;
    }
    CONTEXT.position = dataEnd + endStr.length;
    return ref;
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
async function parseObject(
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: Set<OneObjectTypeNames | '*'>
): Promise<AnyObjectCreation> {
    const {value: type, position: dataBegin} = parseHeader(html, expectedType);

    // We get the data-object of the ONE object and the position in the HTML microdata string
    // immediately after the last character of the last data item.
    const {value: obj, position: dataEnd} = await parseData(
        WriteStorage,
        // "type" is sent so that it can be inserted right away to be at #1 position in the
        // "order" of properties (when iterating) defined by insertion order.
        type,
        html,
        dataBegin,
        getRecipe(type).rule
    );

    // When the data parsing is done we should find the end-tag next and nothing else.
    const endStr = '</div>';

    if (!html.startsWith(endStr, dataEnd)) {
        throw createError('MEX-PO1', {endStr, dataEnd, html});
    }

    // The final step: If there is even a single character left that was not visited thus far
    // the string is not valid ONE microdata. This might be a newline added by an editor
    // automatically for whatever reason, but this would make the SHA-256 hash that the given
    // type and data are expected to have invalid.
    if (dataEnd + endStr.length < html.length) {
        throw createError('MEX-PO2', {nr: html.length - dataEnd + endStr.length});
    }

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
 * called from a module that is run through a {@link Plan|Plan}. The
 * `createObjects` function of that Plan module receives a {@link WriteStorageApi} object with
 * functions that allow writes to ONE storage.
 * @param {string} html - One object in HTML (MicroData) representation
 * @param {(OneObjectTypeNames|OneObjectTypeNames[])} [expectedType] - An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `Error` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {Promise<AnyObjectCreation>} Returns the result of storing the exploded object. All
 * inner objects were stored separately and replaced by Reference objects.
 * @throws {(Error|Error)}
 */
export async function explode(
    WriteStorage: WriteStorageApi,
    html: string,
    expectedType: OneObjectTypeNames | '*' | readonly OneObjectTypeNames[] = '*'
): Promise<AnyObjectCreation> {
    if (html === undefined) {
        throw createError('MEX-PEXPL1');
    }

    return await parseObject(
        WriteStorage,
        html,
        new Set(Array.isArray(expectedType) ? expectedType : [expectedType])
    );
}
