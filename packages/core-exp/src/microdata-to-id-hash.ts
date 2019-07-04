/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * A ONE internal module to optimize the calculation of ID hashes from microdata without going
 * through a to-Javascript-object conversion.
 * @module
 */

import {OneObjectTypes, SHA256Hash} from '@OneCoreTypes';
import {ParseContext, parseHeader} from './microdata-to-object';
import {getRecipe, isVersionedObjectType, resolveRuleInheritance} from './object-recipes';
import {ID_OBJECT_ATTR} from './object-to-microdata';
import {createCryptoHash} from './system/crypto-helpers';
import {readUTF8TextFile} from './system/storage-base';

const ITEMPROP_START = '<span itemprop="';

// const includedObjectAttr = '" itemscope itemtype="http://refin.io/';
// const includedObjectAttrLength = includedObjectAttr.length;
//
// /**
//  * TODO Enable in "development" build, remove from "production" build
//  * @private
//  * @param {string} section A section of microdata with an ID property <span> that is either a)
//  * an included object (should be a reference) or b) a nested object
//  * @param {RecipeRule} rule
//  * @returns {string[]} Returns an array of `itemprop` strings
//  */
// function ensureReferenceTypes (
//     section: string,
//     rule: RecipeRule
// ): void {
//     let match;
//
//     // noinspection AssignmentResultUsedJS
//     while ((match = section.indexOf(includedObjectAttr)) !== -1) {
//         if (section.substr(match + includedObjectAttrLength)) {
//
//         }
//     }
// }

/**
 * Find the end tag for a given opening span tag, skipping over any nested tags. It finds the
 * position just after the last character ">" of the closing tag.
 *
 * ## Assumptions
 *
 * - This function does not check the names of the tags, it only blindly counts "<" (in
 *   combination with a "/" for a closing tag) and ">" characters. This means that any opening
 *   tag should have a corresponding closing tag, which is the case for our microdata (plus, we
 *   only have span tags but that does not matter to this function).
 * - The only tag name assumption is that we are looking for a span tag, and it only matters
 *   because we assume a constant length of the closing tag that we found when returning the final
 *   position.
 * - This function relies on the starting position already being advanced past the initial "<"
 *   character of the opening tag
 * @private
 * @param {string} html - The HTML string to search
 * @param {number} position - Start searching at this position
 * @returns {number} The position of the character just after the final ">" of the closing tag
 * @throws {Error} Throws an error if no closing tag could be found
 */
function findEndTag(html: string, position: number): number {
    // Our policy: Keep the function parameters immutable, even if it does not matter for simple
    // value parameters. One should be able to rely on the function parameters having the same
    // value anywhere in the function.
    let newPos = position;

    // We start after the <span> at position 0 which we already know to be there
    let openTagsCount = 1;

    // Stop when the matching closing span tag has been found that together with the opening one
    // encloses other tags inside of it; alternatively, stop if we get to the end of the string
    // without having found such a tag, meaning this is an invalid microdata object.
    while (openTagsCount > 0) {
        // Look for the next HTML tag - opening or closing, starting from the last position.
        // indexOf() returns -1 if it cannot find "<" after the last position.
        // Add 1 to advance to the character after the "<"
        newPos = html.indexOf('<', newPos) + 1;

        if (newPos === 0) {
            throw new Error(`Did not find end tag; Starting from position ${position} in ${html}`);
        }

        // Opening or closing?
        if (html.charAt(newPos) === '/') {
            // This is a closing tag </span>
            openTagsCount -= 1;
        } else {
            // This is an opening tag <span...>. The more open tags we encounter the more
            // closing ones we need to find - plus one to close the opening tag.
            openTagsCount += 1;
        }
    }

    // The NEXT position after the matched end tag string's final ">" character.
    // We add +6 ('/span>'.length) because in the loop we already added 1 to advance past the "<".
    return newPos + 6;
}

/**
 * If an ID property is of type `Array` this function looks for the start of the very last
 * `<span itemprop="${IdPropertyName}"` in the microdata. We cannot use `html.lastIndexOf`
 * because there might be properties with the same name in nested objects.
 * Instead, starting from the first item in the array, we have to skip over each item in the
 * array one by one until we find an "itemprop" that has a different name.
 * @private
 * @param {string} html - The HTML string to search
 * @param {string} itemprop - The name of the property
 * @param {number} position - Start searching at this position, which is the start of the first
 * item in the array
 * @returns {number} The position of the beginning ('<span itemprop="')
 */
function findLastArrayIdPropItem(html: string, itemprop: string, position: number): number {
    const itempropLength = itemprop.length;
    let startOfLastArrayItem = position;

    // eslint-disable-next-line no-constant-condition
    while (true) {
        const p = html.indexOf(
            ITEMPROP_START,
            // Micro-optimization: +1 is minimum, this distance is safe
            startOfLastArrayItem + ITEMPROP_START.length + itempropLength
        );

        // We got to the end (no more properties) or to a different itemprop
        if (p === -1 || html.substr(p + ITEMPROP_START.length, itempropLength) !== itemprop) {
            break;
        }

        startOfLastArrayItem = p;
    }

    return startOfLastArrayItem;
}

/**
 * This function takes a ONE object in microdata format, parses the type, and if it is a versioned
 * object builds the ID object microdata by extracting the ID properties into a new string and
 * adding the ID object attribute to the outer span.
 *
 * Assumption (enforced in type-checks.js function `ensureRecipeRuleObj`): all ID properties are
 * on the top level, never inside nested objects. Reminder: nested objects are part of the
 * object, unlike included objects, which have their own recipe, and which even when included in
 * imploded form don't influence the ID object of the parent, since they cannot be ID properties
 * (disallowed through the mentioned type-checks.js function).
 * @static
 * @param {string} microdata - The full microdata string
 * @param {(OneObjectTypeNames|OneObjectTypeNames[])} [expectedType] - An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `TypeError` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {(undefined|string)} Returns the ONE object microdata string of the ID object or
 * `undefined` if the object is not a versioned object and no ID object can be built
 */
export function extractIdObject<T extends OneObjectTypes>(
    microdata: string,
    expectedType: T['type'] | '*' | Array<T['type']> = '*'
): void | string {
    const parseContext: ParseContext = {
        html: microdata,
        position: 0
    };
    // This throws an error if there is no valid ONE microdata header (the rest is ignored)
    const type = parseHeader(
        new Set(Array.isArray(expectedType) ? expectedType : [expectedType]),
        parseContext
    );

    if (!isVersionedObjectType(type)) {
        return;
    }

    const recipe = getRecipe(type);

    // Outer ONE object <span> tag with the type information. Make it ID-object microdata by
    // inserting the virtual (never found in storage) attribute used to make hashes of ID
    // objects different from hashes of regular objects with (coincidentally) only ID properties
    let idMicrodata = '<span ' + ID_OBJECT_ATTR + microdata.substring(5, parseContext.position);

    let firstTagStart = parseContext.position;
    // If the property is an array there can be more than one span tag for the same itemprop and
    // we will need to find the last one too.
    let lastTagStart = parseContext.position;

    for (const rule of recipe.rule) {
        const actualRule = resolveRuleInheritance(rule);

        // ID rules _must_ be present and their order is determined by the order in the rules
        // array. That means we can count on the search to always work if the microdata is a
        // valid ONE object.
        if (actualRule.isId) {
            // The match string we can use must end at the itemprop name boundary and nothing
            // more. That is because Reference and ReferenceToId objects can be ID properties,
            // and they have a full outer span tag including "itemscope" and "itemtype", which
            // itemprop <span> tags that are just regular values do not have.
            // The search string therefore is: '<span itemprop="..."'
            const matchStr = ITEMPROP_START + actualRule.itemprop + '"';

            // Two cases: The current itemprop holds...
            //  - a single value
            //  - an array of values
            // In case 1 the tag we find as a start and its corresponding end tag are all we
            // need. If we have an array there possibly are many (but at least one) such tag. If
            // we look for the last one the area between the first and the last are all values
            // for this same itemprop, due to how ONE microdata is created.
            // ID properties can be included objects like "Reference" ONE objects, which means
            // there are <span> tags nested inside the opening and closing <span> tags. Our
            // algorithm does not need special treatment to find either one since findEndTag()
            // counts opening and closing tags (presuming correct ONE object microdata).

            firstTagStart = microdata.indexOf(matchStr, firstTagStart);

            if (firstTagStart === -1) {
                // ID properties are "must have" and never optional.
                throw new Error(
                    `Did not find ID property "${actualRule.itemprop}" in ${microdata}`
                );
            }

            // To get the very first character of the ID property section we need to start at
            // the beginning of the first tag.
            // To get the very last character of the section we need the end tag for the last
            // <span> tag for the current itemprop, which if there is only one value is the same
            // as the first one.
            lastTagStart =
                actualRule.list === undefined
                    ? firstTagStart
                    : findLastArrayIdPropItem(microdata, actualRule.itemprop, firstTagStart);

            // We have to advance the starting position past the "<" of the current <span ...> tag
            // because that is what findEndTag() searches for. How far we go (without going past
            // the end of the current tag!) is a matter of "nano-optimization", +1 is the minimum.
            // We skip the match string which still is safe.
            const tagEndPosition = findEndTag(microdata, lastTagStart + matchStr.length);

            // <span itemprop="idPropertyA"...>.....</span> (one or many concatenated)
            // substring()'s 2nd parameter is the index of the first character to EXCLUDE from
            // the returned substring.
            const idTagSection = microdata.substring(firstTagStart, tagEndPosition);

            // In the just identified ID property string section:
            // Make sure that any included objects are "Reference" of "ReferenceToId" and
            // nothing else - using a primitive but fast(er) algorithm that presumes that the
            // microdata is correct.
            // TODO Enable in "development" build, remove from "production" build
            // if (
            //     actualRule.referenceTo !== undefined ||
            //     actualRule.idReferenceTo !== undefined ||
            //     actualRule.rule !== undefined
            // ) {
            //     ensureReferenceTypes(idTagSection, actualRule);
            // }

            idMicrodata += idTagSection;

            // Advance to the character position immediately after the matched section
            firstTagStart = tagEndPosition;
        }
    }

    return idMicrodata + '</span>';
}

/**
 * The function calculates the ID hash for a given hash. If the object is not a versioned
 * object `undefined` is returned.
 *
 * This method performs no validity checks on the microdata. It presumes that the microdata
 * represents a valid ONE object.
 *
 * However, if the header itself cannot be parsed an Error is thrown. An error is also thrown if
 * for a detected opening <span> tag no matching closing tag can be found, and a `TypeError` is
 * thrown if there is an `expectedType` parameter and the type found in the header is not a match.
 * @static
 * @async
 * @param {SHA256Hash} hash
 * @param {(OneObjectTypeNames|ypeNames[])} [expectedType] - An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * `TypeError` when attempting to parse the microdata. Leaving this parameter undefined or
 * setting it to '*' disables the type check.
 * @returns {Promise<undefined|SHA256Hash>} Returns undefined if the hash points to an
 * unversioned object, or the SHA-256 of the ID object of the object identified by the given
 * hash if it is a versioned object.
 */
export async function calculateIdHash<T extends OneObjectTypes>(
    hash: SHA256Hash,
    expectedType: T['type'] | '*' | Array<T['type']> = '*'
): Promise<undefined | SHA256Hash> {
    const microdata = await readUTF8TextFile(hash);

    // Note that this function has a cheap early exit if the detected type is not a versioned object
    const idObjectMicrodata = extractIdObject(microdata, expectedType);

    if (idObjectMicrodata === undefined) {
        return;
    }

    // The "await" allows a complete async. stacktrace (in V8 at least)
    return await createCryptoHash(idObjectMicrodata);
}
