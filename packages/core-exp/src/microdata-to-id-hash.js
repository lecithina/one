// @flow
'use strict';

/**
 * A ONE internal module to optimize the calculation of ID hashes from microdata without going
 * through a to-Javascript-object conversion.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, RecipeObj, RecipeRuleObj} from './core-types.js';
import type {ValueAndPosition} from './microdata-to-object.js';
import type {Void} from './type-checks.js';

const CryptoHelpers = require('./system/crypto-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');

const ID_OBJECT_ATTR = require('./object-to-microdata.js').ID_OBJECT_ATTR;

/**
 * Find the end tag for a given opening span tag, skipping over any nested tags.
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
 * @param {string} html The HTML string to search
 * @param {number} position Start searching at this position
 * @returns {number} The position of the ">" character of the closing tag or -1 if not found
 */
const findEndTag = function (html: string, position: number): number {
    // Our policy: Keep the function parameters immutable, even if it does not matter for simple
    // value parameters. One should be able to rely on the function parameters having the same
    // value anywhere in the function.
    let newPos: number = position;

    // We start after the <span> at position 0 which we already know to be there
    let openTagsCount: number = 1;

    // Stop when the matching closing span tag has been found that together with the opening one
    // encloses other tags inside of it; alternatively, stop if we get to the end of the string
    // without having found such a tag, meaning this is an invalid microdata object.
    while (openTagsCount > 0) {
        // Look for the next HTML tag - opening or closing, starting from the last position.
        // indexOf() returns -1 if it cannot find "<" after the last position.
        newPos = html.indexOf('<', newPos) + 1;

        if (newPos === 0 || newPos === -1) {
            return -1;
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

    return newPos + 6;  // '/span>'.length (the loop already advanced past the "<")
};

const itempropStart = '<span itemprop="';

/**
 * Assumption (enforced in type-checks.js function `ensureRecipeRuleObj`): all ID properties are
 * on the top level, never inside nested objects. Reminder: nested objects are part of the
 * object, unlike included objects, which have their own recipe, and which even when included in
 * imploded form don't influence the ID object of the parent, since they cannot be ID properties
 * (disallowed through the mentioned type-checks.js function).
 * @private
 * @param {string} microdata The full microdata string
 * @param {number} startPos The starting position, which is after the opening outer span tag
 * with the object type information, which has already been parsed at this point
 * @param {Array.<RecipeRuleObj>} rules
 * @returns {string}
 */
const extractIdObject = function (
    microdata: string,
    startPos: number,
    rules: Array<RecipeRuleObj>
): string {
    // Outer ONE object span tag with the type information, converted to the proper outer tag
    // for an ID object with a special attribute (a ONE convention for ID objects, to make their
    // hashes different from any actual object, even if it happens to have only the ID
    // properties filled)
    let idMicrodata = microdata.substring(0, startPos).replace('<span', '<span ' + ID_OBJECT_ATTR);

    let tagPosition: number = startPos;

    for (const rule: RecipeRuleObj of rules) {
        // ID rules _must_ be present and their order is determined by the order in the rules
        // array. That means we can count of the search to always work if the microdata is a
        // valid ONE object.
        if (rule.isId === true) {
            tagPosition = microdata.indexOf(itempropStart + rule.itemprop + '">', tagPosition);

            if (tagPosition === -1) {
                throw new Error(`Did not find ID property "${rule.itemprop}"`);
            }

            const tagEndPosition: number = findEndTag(microdata, tagPosition + 1);

            if (tagEndPosition === -1) {
                throw new Error(`Did not find end tag for ID property "${rule.itemprop}"`);
            }

            idMicrodata += microdata.substring(tagPosition, tagEndPosition);

            tagPosition = tagEndPosition;
        }
    }

    return idMicrodata + '</span>';
};

/**
 * The function calculates the ID hash for a given hash. If the object is not a versioned
 * object, which means it does not have an ID hash, a `TypeError` is thrown.
 *
 * This function uses the microdata string and does not any object conversions. The
 * object-helpers.js functions work on Javascript objects, this low-level function bypasses the
 * overhead.
 *
 * **Note:** This method performs no validity checks on the microdata. It presumes that the
 * microdata represents a valid ONE object.
 *
 * @param {SHA256Hash} hash
 * @param {(OneObjectTypeNames|Array<OneObjectTypeNames>)} [expectedType] An optional expected
 * type or an array of expected type names which if not matched by the microdata leads to a
 * (`TypeError`) when attempting to parse the microdata
 * @returns {Promise<undefined | SHA256Hash>} Returns undefined if the hash points to an
 * unversioned object, or the SHA-256 of the ID object of the object identified by the given
 * hash if it is a versioned object.
 */
module.exports.getIdHash = async function <T: OneObjectTypes> (
    hash: SHA256Hash,
    expectedType?: $ElementType<T, 'type'> | Array<$ElementType<T, 'type'>>
): Promise<Void<SHA256Hash>> {
    const microdata: string = await StorageBase.readUTF8TextFile(hash);

    // noinspection NestedConditionalExpressionJS
    const {value: type, position}: ValueAndPosition = MicrodataToObject.parseType(
        microdata,
        expectedType ?
            new Set(Array.isArray(expectedType) ? expectedType : [expectedType]) :
            null,
        0
    );

    if (!ObjectRecipes.isVersionedObjectType(type)) {
        return;
    }

    const recipe: RecipeObj = ObjectRecipes.getRecipe(type);
    const idObjectMicrodata: string = extractIdObject(microdata, position, recipe.rule);

    try {
        // The "await" enables the try/catch for this promise.
        return await CryptoHelpers.createCryptoHash(idObjectMicrodata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
