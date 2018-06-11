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

import type {OneObjectTypeNames, RecipeObj, RecipeRuleObj} from './object-recipes.js';
import type {AnyObjectCreation, WriteStorageApi} from './storage.js';
import type {ValueAndPosition} from './microdata-to-object.js';

/**
 * Type of the values returns by module {@link module:microdata-exploder|microdata-exploder's}
 * `explodeMicrodata` function.
 * @typedef {Object} ExploderSection
 * @property {string} itemprop The parent object property that contains the included object, and
 * which is going to contain the "Reference" object pointing to the object after it has been
 * extracted. If there is nesting the property names on each level are appended to one another
 * with a "." between them.
 * @property {number} start Where in the unexploded parent object microdata string this extracted
 * object starts
 * @property {number} end Where in the unexploded parent object microdata string this extracted
 * object ends
 * @property {OneObjectTypeNames} type The type of the included object extracted from the
 * microdata
 * @property {string} microdata The microdata string of the included object. The
 * `itemprop="..."` attribute of the object-surrounding outer <span> tag which belongs to the
 * parent object has been removed.
 */
export type ExploderSection = {|
    itemprop: Array<string>,
    start: number,
    end: number,
    type: OneObjectTypeNames,
    microdata?: string
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');

// <span itemprop="[NAME]"...
const SEARCH_STR: string = ' itemscope itemtype="http://gecko.io/';  // ...[TYPE]">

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

/**
 * Shortcut/convenience function for the complex-value returning imported
 * MicrodataToObject.parseType
 * @private
 * @param {string} microdata
 * @param {number} [position] Default: 0
 * @param {string} [itemprop] Default: undefined
 * @returns {*}
 */
const getType = (
    microdata: string,
    position?: number = 0,
    itemprop?: string
): OneObjectTypeNames => {
    const {value}: ValueAndPosition = MicrodataToObject.parseType(
        microdata, null, position, itemprop
    );
    return value;
};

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
 * @param {string} microdata The whole parent[-parent] object microdata
 * @param {number} from Starting offset within the microdata
 * @param {number} to End position within the microdata where the object ends
 * @param {Set.<string>} [properties] If set only properties included in this Set are exploded.
 * If undefined all properties with included objects are exploded.
 * @param {Set.<OneObjectTypeNames>} [types] If set only included objects of the given type(s)
 * are exploded. If undefined all included objects are exploded.
 * @returns {Promise.<Array.<ExploderSection>>} Returns an Array of {@link ExploderSection}
 * objects as values - one for each included object it finds after applying the optional
 * "properties" (inclusive) filter
 */
const findAllIncludedObjects = function (
    microdata: string,
    from: number,
    to: number,
    properties: Set<string> = new Set(),
    types: Set<OneObjectTypeNames> = new Set()
): Array<ExploderSection> {
    // 1. Search for tags of the form
    //    <span itemprop="[NAME]" itemscope itemtype="http://gecko.io/TYPE">
    //    Condition: NAME must be a property from the Set found by getReferenceProps(TYPE)
    // 2. Remember the starting position
    // 3. Look for the matching end tag </span> and remember that ending position as well
    // 4. Extract the entire string in between, including start and end span tags
    // 5. Call explodeMicrodata() on the object (microdata) FOR RECURSION, so that any even lower
    //    level included objects are extracted as well

    const returns: Array<ExploderSection> = [];

    // Find all properties that can have Reference objects and use that information to limit our
    // search to only those properties
    const referenceProperties: Set<string> = getReferenceProps(getType(microdata));

    // Skip the opening enclosing tag
    // Character search position within "microdata".
    let position: number = microdata.indexOf('>');

    // 2 - Iterate over the string until no more included objects can be found. For every
    // one we do find, extract the object and process it.
    // noinspection AssignmentResultUsedJS
    while ((position = microdata.indexOf(SEARCH_STR, position)) > -1) {
        // This function returns the position of the ">" character of the end tag
        const endTagPosition: number = findEndTag(microdata, position);

        // We searched past the (unknown) "itemprop" name - now we have to go backwards to the
        // where the name string begins in order to extract that name
        const itempropBegin = microdata.lastIndexOf('"', position - 2);
        const itemprop: string = microdata.substring(itempropBegin + 1, position - 1);

        if (
            !referenceProperties.has(itemprop) ||
            (properties.size !== 0 && !properties.has(itemprop))
        ) {
            position = endTagPosition;
            continue;
        }

        // Go further back to the beginning of the <span... tag
        position = itempropBegin - 15;  // '<span itemprop='.length

        // First, find the type information, starting at the very end of startStr and ending
        // when the two closing characters of the tag are reached.
        const includedType: OneObjectTypeNames = getType(microdata, position, itemprop);

        if (
            includedType === 'Reference' ||
            (types.size !== 0 && !types.has(includedType))
        ) {
            position = endTagPosition;
            continue;
        }

        returns.push({
            itemprop: [itemprop],
            start: position + 12 + itemprop.length,
            end: position + 12 + itemprop.length,
            type: getType(microdata, position, itemprop)
        });

        position = endTagPosition;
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
 * @param {number} from Starting offset within the microdata
 * @param {number} to End position within the microdata where the object ends
 * @param {Set.<string>} [properties]
 * @param {Set.<OneObjectTypeNames>} [types]
 * @returns {Promise.<Array.<ExploderSection>>} Returns a wrapped Map object with the "exploded"
 * ONE microdata parent object and its components derived from the input microdata
 */
const explodeObject = async function (
    microdata: string,
    from: number,
    to: number,
    properties: Set<string>,
    types: Set<OneObjectTypeNames>
): Promise<Array<ExploderSection>> {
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

    // This checks the only mandatory parameter of the (public) calling functions, and is
    // located here instead of there to have it only once
    if (!TypeChecks.isString(microdata)) {
        throw new TypeError('Parameter "microdata" is not a string but ' + typeof microdata);
    }

    const returns = [];

    // NOTE: No parameter for "itemprop" used here, the microdata's surrounding object
    // identifying tag won't have one even when the function is called by findAllIncludedObjects
    const type: OneObjectTypeNames = getType(microdata, 0);

    // This only finds the objects included by the current top-level object, i.e. the one whose
    // outer type-defining span tag lies at the given "from" and "to" positions for the opening and
    // closing tags respectively. Deeper objects will be found through mutual recursion.
    const subObjects: Array<ExploderSection> = await findAllIncludedObjects(
        microdata, from, to, properties, types
    );

    await Promise.all(
        subObjects.map(async (section: ExploderSection) => {
            const a = [];

            a.push({
                itemprop: section.itemprop,
                start: from + section.start,
                end: to + section.end,
                type: section.type
            });

            const r = await explodeObject(
                microdata, from + section.start, to + section.end, properties, types
            );

            return a;
        })
    );

    const references: Array<string> = await Promise.all(
        returns.map(async (section: ExploderSection): Promise<string> => {
            if (section.itemprop === undefined) {
                return '';
            }

            // For Flow
            const itemprop: Array<string> = section.itemprop;

            const refObjMicrodata: string = ObjectToMicrodata.convert({
                type: 'Reference',
                hash: await CryptoHelpers.createCryptoHash(section.microdata),
                id: ObjectRecipes.isVersionedObjectType(section.type) ?
                    await ObjectHelpers.calculateIdHashOfObj(
                        MicrodataToObject.convert(section.microdata)
                    ) :
                    // $FlowExpectedError - can be undefined
                    undefined
            });

            return refObjMicrodata.substring(0, 5) +
                ' itemprop="' + itemprop[itemprop.length - 1] + '"' +
                refObjMicrodata.substring(5);
        })
    );

    const microdataWithReferences: string = returns.reduce(
        (accMicrodata: string, section: ExploderSection, index: number): string =>
            accMicrodata + microdata.substring(
            index === 0 ? 0 : returns[index - 1].end,
            section.start - 12 - section.itemprop.length
            ) +
            references[index],
        ''
        ) +
        microdata.substring(returns.length > 0 ? returns[returns.length - 1].end : 0);

    returns.unshift({
        itemprop: [],
        type,
        start: from,
        end: to,
        microdata: microdataWithReferences
    });

    return returns;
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
 * @returns {Promise.<Array.<ExploderSection>>} Resolves with a Map object where
 * the keys are the "itemprop" property name strings and the values are recursive
 * {@link ExploderSection} objects.
 */
module.exports.explode = async function (
    microdata: string,
    properties?: Array<string> = [],
    types?: Array<OneObjectTypeNames> = []
): Promise<Array<ExploderSection>> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await explodeObject(
            microdata,
            0,
            microdata.length,
            new Set(properties),
            new Set(types)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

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
): Promise<Array<AnyObjectCreation>> {
    try {
        const exploded: Array<ExploderSection> = await explodeObject(
            microdata,
            0,
            microdata.length,
            new Set(properties),
            new Set(types)
        );

        // The silly-looking "await" enables the try/catch for the promise
        return await Promise.all(
            exploded.map(
                (section: ExploderSection): Promise<AnyObjectCreation> =>
                    WriteStorage.storeObject(
                        MicrodataToObject.convert(section.microdata)
                    )
            )
        );

    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
