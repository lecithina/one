// @flow
'use strict';

/* eslint-disable no-await-in-loop */

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNames, RecipeObj, RecipeRuleObj} from './object-recipes';
import type {ArrayValueMap} from './function-helpers';
import type {ObjectCreation, WriteStorageApi} from './storage';
import type {ValueAndPosition} from './microdata-to-object';

/**
 * Type of the values returns by module {@link module:microdata-exploder|microdata-exploder's}
 * `explodeMicrodata` function.
 * @typedef {Object} ExploderSection
 * @property {number} start Where in the unexploded parent object this extracted object starts
 * @property {number} end Where in the unexploded parent object this extracted object ends
 * @property {OneObjectTypeNames} type
 * @property {string} microdata
 */
export type ExploderSection = {|
    start: number,
    end: number,
    type: OneObjectTypeNames,
    microdata: string
|};

// const CryptoHelpers = require('./system/crypto-helpers.js');
const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
// const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes');

/**
 * Helper function for expectSubtype to find the end tag for an embedded ONE object. The
 * position should point to the "<" character of the opening tag to which we should find the
 * corresponding end tag.
 *
 * ## Assumptions
 *
 * - This function does not check the names of the tags, it only blindly counts "<" (in
 *   combination with a "/" for a closing tag) and ">" characters.
 * - This function relies on the starting position already being advanced past the initial "<"
 *   character of the opening tag
 * @private
 * @param {string} html The HTML string to search
 * @param {number} position Start searching at this position
 * @returns {number} The position of the ">" character of the closing tag or -1 if not found
 */
const findEndTag = function (html: string, position: number): number {
    // Our policy: Keep the function parameters immutable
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

// <span itemprop="[NAME]"...
const START_STR = ' itemscope itemtype="http://gecko.io/';  // ...[TYPE]">

/**
 * Given an array of {@link RecipeRuleObj|RecipeRule objects} create a Set object with
 * "itemprop" ONE object property name strings of rules that also have a `referenceTo` property.
 * @private
 * @param {Array.<RecipeRuleObj>} rules
 * @returns {Set.<string>}
 */
const getReferencePropsFromRules = (rules: Array<RecipeRuleObj>): Set<string> => {
    const refProps: Set<string> = new Set();

    rules.forEach((rule: RecipeRuleObj) => {
        if (Array.isArray(rule.rule)) {
            // Recipe rule requirement established in module type-checks' function
            // "ensureRecipeObj" is that duplicate "itemprop" names are not allowed within the
            // same ONE object, even when nested (where it would work). Therefore merging all in
            // one Set is okay.
            getReferencePropsFromRules(rule.rule).forEach(
                (itemprop: string) => refProps.add(itemprop)
            );
        }

        if (rule.referenceTo instanceof Set) {
            refProps.add(rule.itemprop);
        }
    });

    return refProps;
};

/**
 * Given a ONE object type name returns a Set of all "itemprop" ONE object properties that can
 * be a Reference object. Those are the properties that can include either a full ONE object or
 * a "Reference" object pointing to one in storage.
 * @private
 * @param {OneObjectTypeNames} type
 * @returns {Set.<string>}
 */
const getReferenceProps = FunctionHelpers.memoize(
    (type: OneObjectTypeNames): Set<string> => {
        const recipe: RecipeObj = ObjectRecipes.getRecipe(type);
        return getReferencePropsFromRules(recipe.rule);
    }
);

/**
 * Helper function: In a given string of microdata it finds all hashes that are of type "Reference".
 * It parses a ONE object microdata string and for each {@link ReferenceObjUnion|"Reference"
 * object} yields the positions of the first and last character of the Reference object's
 * microdata inside the string as well as the Javascript object representation of the Reference
 * object.
 *
 * This function is asynchronous only because crypto hash calculation is asynchronous on at
 * least one platform (browser crypto API).
 *
 * @param {string} microdata
 * @param {Set.<string>} [properties] If set only properties included in this Set are exploded.
 * If undefined all properties with included objects are exploded.
 * @param {Set.<OneObjectTypeNames>} [types] If set only included objects of the given type(s)
 * are exploded. If undefined all included objects are exploded.
 * @returns {Promise.<ArrayValueMap.<string, ExploderSection>>} Returns a Map with "itemprop"
 * strings as key and arrays of {@link ExploderSection} objects as values - one for each
 * included object it finds after applying the optional "properties" (inclusive) filter
 */
const findAllIncludedObjects = async function (
    microdata: string,
    properties: Set<string> = new Set(),
    types: Set<OneObjectTypeNames> = new Set()
): Promise<ArrayValueMap<string, ExploderSection>> {
    // 1. Search for tags of the form
    //    <span itemprop="[NAME]" itemscope itemtype="http://gecko.io/TYPE">
    //    Condition: NAME must be a property from the Set found by getReferenceProps(TYPE)
    // 2. Remember the starting position
    // 3. Look for the matching end tag </span> and remember that ending position as well
    // 4. Extract the entire string in between, including start and end span tags
    // 5. Call explodeMicrodata() on the object (microdata) FOR RECURSION, so that any even lower
    //    level included objects are extracted as well

    const returns: ArrayValueMap<string, ExploderSection> = FunctionHelpers.createArrayValueMap();

    // Find all properties that can have Reference objects and use that information to limit our
    // search to only those properties
    const {value: type}: ValueAndPosition = MicrodataToObject.parseType(microdata, null, 0);
    const referenceProperties: Set<string> = getReferenceProps(type);

    // Skip the opening enclosing tag
    // Character search position within "microdata".
    let position: number = microdata.indexOf('>');

    // 2 - Iterate over the string until no more included objects can be found. For every
    // one we do find, extract the object and process it.
    // noinspection AssignmentResultUsedJS
    while ((position = microdata.indexOf(START_STR, position)) > -1) {
        // This function returns the position of the _start_ of the end tag, because it
        // only looks for "</" and does not care what the actual tag is. So we simply
        // add the length of "span>" at the end.
        const end = findEndTag(microdata, position);

        // First, find the type information, starting at the very end of startStr and ending
        // when the two closing characters of the tag are reached.
        const type: OneObjectTypeNames = (microdata.substring(
            position + START_STR.length,
            // Search for "> _after_ the starting position just above
            microdata.indexOf('">', position + START_STR.length)
        ): any);

        if (
            type === 'Reference' ||
            (types.size !== 0 && !types.has(type))
        ) {
            position = end;
            continue;
        }

        const itempropBegin = microdata.lastIndexOf('"', position - 2);
        const itemprop: string = microdata.substring(itempropBegin + 1, position - 1);

        if (
            !referenceProperties.has(itemprop) ||
            (properties.size !== 0 && !properties.has(itemprop))
        ) {
            position = end;
            continue;
        }

        position = itempropBegin - 15;  // '<span itemprop='.length

        // Remove the "itemprop" from what now is the outer span tag
        const includedMicrodata: string = '<span' + microdata.substring(
            position + itemprop.length + 17,  // '<span itemprop="${itemprop}"'.length
            end
        );

        // Collect the promises for all included objects extracted from the microdata.
        // This is recursive - it waits for objects included on lower levels. Include
        // the start and end position of the section in the original microdata string.
        returns.add(
            itemprop,
            {
                start: position,
                end: end,
                type,
                microdata: includedMicrodata
            }
        );

        // Recursion: Inner included objects can also have included objects
        const subObjects: ArrayValueMap<string, ExploderSection> = await explodeMicrodata(
            includedMicrodata, properties, types
        );

        subObjects.mapObj.forEach((sections: Array<ExploderSection>, subItemprop: string): void =>
            sections.forEach((section: ExploderSection): void =>
                returns.add(
                    itemprop + '.' + subItemprop,
                    {
                        start: position + 12 + itemprop.length + section.start,
                        end: position + 12 + itemprop.length + section.end,
                        type: section.type,
                        microdata: section.microdata
                    }
                )
            )
        );

        position = end;
    }

    return returns;
};

module.exports.findAllIncludedObjects = findAllIncludedObjects;

/**
 * Takes microdata and returns microdata:
 * Receives a ONE microdata object that includes instead of references other ONE microdata
 * objects. It creates a new string for each included ONE microdata object, calculates that
 * microdata string's crypto-hash, and then replaces the included objects each with a reference,
 * using the hash. It returns an object with the crypto-hashes as the key to the ONE microdata
 * object the hash is for.
 *
 * This function is asynchronous only because crypto hash calculation is asynchronous on at
 * least one platform (browser crypto API).
 *
 * @param {string} microdata NOTE: When called from the public API function the outer span tag
 * has no "itemprop", but when called through from `findAllIncludedObjects` to recursively parse
 * included objects there will be an "itemprop"!
 * @param {Set.<string>} [properties]
 * @param {Set.<OneObjectTypeNames>} [types]
 * @returns {Promise<ArrayValueMap>} Returns a wrapped Map object with the "exploded" ONE
 * microdata parent object and its components derived from the input microdata
 */
const explodeMicrodata = async function (
    microdata: string,
    properties: Set<string>,
    types: Set<OneObjectTypeNames>
): Promise<ArrayValueMap<string, ExploderSection>> {
    // 1. Find all included sections that can be exploded, i.e. extracted and replaced by a
    //    "Reference" object by calling findAllIncludedObjects()
    // 2. For each section create a Reference object (microdata)
    //    - Call CryptoHelpers.createCryptoHash() on the extracted microdata
    //    - If it is a versioned object call MicrodataToObject.convert() and then
    //      ObjectHelpers.calculateIdHashOfObj() on that object to get an ID hash
    // 3.  In place of the string in the original microdata, insert a Reference object using the
    //     hash and the ID hash (if it is a versioned object) from steps 7 and 8
    //     NOTE: Arrays of included objects may need to be REORDERED if the "list" property of
    //     the recipe rule for that "itemprop" property is "orderedByONE". That is why
    //     replacement is done with the entire array of a property, not individually for each
    //     element.

    if (microdata === undefined) {
        throw new TypeError('No microdata found to run explode()');
    }

    const includedObjects: ArrayValueMap<string, ExploderSection> = await findAllIncludedObjects(
        microdata, properties, types
    );

    // sections.forEach((o: ExploderSection, index: number): void => {
    //     // OVERRIDE the microdata string - it's okay, it's the same string, only "exploded" from
    //     // the end, step by step.
    //     // THIS CHANGES THE (OUTER) FUNCTION PARAMETER, which some programmers may find
    //     // offensive. However, since it's a primitive type there is no side-effect
    //     // visible outside this function so I decided it's okay. My choice: Do I add an
    //     // additional (string) variable, or do I add this explanation (I don't accept
    //     // doing neither)? Well, I chose.
    //     newMicrodata = newMicrodata.substring(0, o.start) +
    //         // NOTE: The match string starts _after_ <span itemprop="..."
    //         ' itemscope itemtype="http://gecko.io/Reference">' +
    //         `<a itemprop="hash" href="${'TODO'}">${'TODO'}</a>` +
    //         '</span>' +
    //         microdata.substring(o.end);
    // });

    return includedObjects;
};

/**
 * Takes a hash and returns an array of hashes:
 * Reads a ONE microdata file identified by its crypto-hash and then calls explode().
 * It writes the resulting ONE microdata object to storage and return just its crypto-hash.
 * @param {string} microdata A ONE microdata object that includes other ONE objects
 * @param {Array.<string>} [properties] If set only properties included in this Set are exploded.
 * If undefined all properties with included objects are exploded.
 * @param {Array.<OneObjectTypeNames>} [types] If set only included objects of the given type(s)
 * are exploded. If undefined all included objects are exploded.
 * @returns {Promise.<Map.<string, Array.<ExploderSection>>>} Resolves with a Map object where
 * the keys are the "itemprop" property name strings and the values are recursive
 * {@link ExploderSection} objects.
 */
module.exports.explode = async function (
    microdata: string,
    properties?: Array<string> = [],
    types?: Array<OneObjectTypeNames> = []
): Promise<Map<string, Array<ExploderSection>>> {
    try {
        const exploded: ArrayValueMap<string, ExploderSection> = await explodeMicrodata(
            microdata, new Set(properties), new Set(types)
        );

        return exploded.mapObj;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @private
 * @param {WriteStorageApi} WriteStorage
 * @returns {function(string,Array<ExploderSection>):Promise<Array<ObjectCreation>>}
 */
const createSaveFn = (
    WriteStorage: WriteStorageApi
) => (
    itemprop: string,
    sections: Array<ExploderSection>
): Promise<Array<ObjectCreation<*, *>>> => Promise.all(
    sections.map(
        (section: ExploderSection): Promise<ObjectCreation<*, *>> =>
            WriteStorage.storeObject(
                MicrodataToObject.convert(section.microdata)
            )
    )
);

/**
 * Takes a hash and returns an array of hashes:
 * Reads a ONE microdata file identified by its crypto-hash and then calls explode().
 * It writes the resulting ONE microdata object to storage and return just its crypto-hash.
 * @param {WriteStorageApi} WriteStorage
 * @param {string} microdata A ONE microdata object that includes other ONE objects
 * @param {Array.<string>} [properties] If set only properties included in this Set are exploded.
 * If undefined all properties with included objects are exploded.
 * @param {Array.<OneObjectTypeNames>} [types] If set only included objects of the given type(s)
 * are exploded. If undefined all included objects are exploded.
 * @returns {Promise.<OneObjectType>} Resolves with a hash of the ONE microdata object created
 * from the one identified by the hash received at the start. Same as the input has if no ONE
 * objects are included in that object.
 */
module.exports.explodeAndSave = async function (
    WriteStorage: WriteStorageApi,
    microdata: string,
    properties?: Array<string> = [],
    types?: Array<OneObjectTypeNames> = []
): Promise<Map<string, Array<ObjectCreation<*, *>>>> {
    try {
        const exploded: ArrayValueMap<string, ExploderSection> = await explodeMicrodata(
            microdata, new Set(properties), new Set(types)
        );

        // The silly-looking "await" enables the try/catch for the promise
        return await exploded.asyncMap(
            createSaveFn(WriteStorage)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
