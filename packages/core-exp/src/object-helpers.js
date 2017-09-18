// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    IdReferenceObj,
    OneObjectTypes,
    OneVersionedObjectTypes,
    RecipeRuleObj,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';

/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link module:object-helpers.findLinks|`findLinks`}, the Chum-sync modules using this type list
 * only those links that had to be transferred from the remote instance.
 * @global
 * @typedef {Object} LinkedObjectsList
 * @property {Array.<UnversionedReferenceObj>} unversionedReferences Array of Reference objects
 * @property {Array.<VersionedReferenceObj>} versionedReferences Array of Reference objects
 * @property {Array.<IdReferenceObj>} idReferences Array of Reference objects
 * @property {Array.<SHA256Hash>} hashes Array of SHA-256 hashes
 */
export type LinkedObjectsList = {|
    unversionedReferences: Array<UnversionedReferenceObj>,
    versionedReferences: Array<VersionedReferenceObj>,
    idReferences: Array<IdReferenceObj>,
    hashes: Array<SHA256Hash>
|};

const ObjectToMicrodata = require('./object-to-microdata.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectRecipes = require('./object-recipes.js');

const CRYPTO_HASH_RE = require('./storage-base-common.js').CRYPTO_HASH_RE;

// THIS IS FOR FLOW to accept isHash() as type refinement function
//
// This is much more complicated than usual because... well, Flow. If we only checked for typeof
// "string" we could put the "%checks" Flow annotation into the function signature and be done.
// However, since we also have a RegExp check Flow does not recognize the function body as type
// refinement for "string" .
//
// The line is a comment in Flow-comment because the IDE does not understand that syntax.
// Purpose: FLow now accepts that the isHash() function is a type refinement for "string". There
// is no need to include that there also is a RegEx check of the string.
/*:: declare function isHash(x: mixed): boolean %checks(typeof x === "string"); */
//
// Flow also forces us to use a true function. Assignment to a variable, as we usually do, does
// not work.

/**
 * ONE uses SHA-256 hashes in hexadecimal lowercase format to represent the contents of files.
 * This functions tests a given "thing" of any type if it is such a string.
 *
 * For the curious: Why a function?
 *
 * While one might simply test against a regular expression using myRegEx.test(thing) this
 * method has one more or less theoretical problem: If the thing is an object with a toString()
 * method that returns a matching string the test will return "true" even though the thing is an
 * object and not a string. For example,
 * ```javascript
 * /^s+$/.test( {toString: () => 'sss'} );
 * ```
 * will return true.
 *
 * Since for our purposes we want "thing" to be an actual string we first make a "typeof" check
 * to establish that "thing" indeed is a string. This also makes Flow happy, which otherwise
 * complains.
 *
 * ### Flow static type refinements
 *
 * If you use Flow static types (recommended) you cannot use call syntax like
 * `ObjectHelpers.isHash(thing)`. You have to include
 *
 * ```javascript
 * const isHash = ObjectHelpers.isHash;
 * ```
 *
 * With this in place Flow accepts the function as a type refinement for "string"
 *
 * @param {*} thing An argument that can be of any type
 * @returns {boolean} True if the argument is a SHA-256 lowercase hexadecimal string, false if not
 */
function isHash (thing: mixed): boolean {
    return typeof thing === 'string' && CRYPTO_HASH_RE.test(thing);
}

module.exports.isHash = isHash;

/**
 * This is a thorough yet loose type check: If the minimum expected properties (type, hash and/or
 * id) are present and of the correct type true is returned. There is no check of additional
 * properties. The actual Reference object properties are checked, however.
 * FUNCTION: This must be a function declaration or Flow will have issues with "%checks", which
 * declares this a function that does type refinement.
 * @param {*} thing Any value
 * @returns {boolean} True if the given value is a ONE Reference object
 */
function isReferenceObject (thing: mixed): boolean {
    return typeof thing === 'object' &&
        thing !== null &&
        thing.type === 'Reference' &&
        // At least one of "hash" or "id" must exist (no XOR: both are okay too). If "hash" or
        // "id" exist they must be a SHA-256 hash.
        (
            (thing.hash !== undefined && isHash(thing.hash)) ||
            (thing.id !== undefined && isHash(thing.id))
        );
}

module.exports.isReferenceObject = isReferenceObject;

/**
 * Given a ONE object in JS object notation, this function converts the object to microdata
 * format and then calculates and returns the crypto-hash over that string.
 * @param {OneObjectTypes} obj
 * @param {boolean} [makeIdObject] If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash.
 * @returns {SHA256Hash}
 */
module.exports.calculateHashOfObj = function (
    obj: OneObjectTypes,
    makeIdObject: boolean = false
): SHA256Hash {
    // This function will do the TypeError throwing for us if the object is not a valid ONE object
    const microdata: string = ObjectToMicrodata.convert(obj, makeIdObject);

    if (microdata === undefined) {
        throw new TypeError('Parameter is not a valid ONE object');
    }

    return CryptoHelpers.createCryptoHash(microdata);
};

const calculateHashOfObj = module.exports.calculateHashOfObj;

/**
 * This function takes a ONE object in Javascript object representation, converts it into an
 * ID object (i.e. it only has fields defined as "ID fields in object-recipes.js for the given
 * type of ONE object), converts that into a microdata string, and then calculates the
 * crypto-hash of that string.
 * @param {OneVersionedObjectTypes} obj A versioned ONE object
 * @returns {SHA256Hash} ID hash of the given versioned ONE object
 */
module.exports.calculateIdHashOfObj = function (obj: OneVersionedObjectTypes): SHA256Hash {
    return calculateHashOfObj(obj, true);
};

/**
 * Given a ONE object find all ONE Reference objects pointing to versioned or unversioned
 * ONE objects, to ID objects (all versions of a versioned object), or to CLOB/BLOB files.
 * @param {OneObjectTypes} obj A ONE object
 * @returns {LinkedObjectsList} An object pointing to arrays of Reference objects and of SHA-256
 * hashes
 */
module.exports.findLinks = function findLinks (
    obj: OneObjectTypes
): LinkedObjectsList {
    const linkLists: LinkedObjectsList = {
        unversionedReferences: [],
        versionedReferences: [],
        idReferences: [],
        hashes: []
    };

    const rules: RecipeRuleObj[] = ObjectRecipes.getRecipe(obj.type).rule;

    const searchSubObj = (subObj: OneObjectTypes): void => {
        if (subObj.type === 'Reference') {
            if (subObj.hash !== undefined && subObj.id !== undefined) {
                // $FlowExpectedError - Flow does not accept the above checks for undefined
                linkLists.versionedReferences.push(subObj);
            } else if (subObj.hash === undefined && subObj.id !== undefined) {
                linkLists.idReferences.push(subObj);
            } else if (subObj.hash !== undefined && subObj.id === undefined) {
                linkLists.unversionedReferences.push(subObj);
            }
        } else {
            // An included object that may contain its own links: Recursion.
            const lists: LinkedObjectsList = findLinks(subObj);

            // The result belongs to the current object since this object is part of it.
            Object.keys(linkLists).forEach(
                (prop: string) => linkLists[prop].push(...lists[prop])
            );
        }
    };

    // Only success is reported from within this loop, failure just falls through.
    for (const rule: RecipeRuleObj of rules) {
        // If the expected property actually has a value in the given object:
        if (obj[rule.itemprop] !== undefined) {
            // A ONE object, either directly included or a Reference object pointing to it.
            if (rule.includedType instanceof Set) {
                // Flow forces us to be very specific and not rely on "truthy" values for
                // booleans that could also be undefined for "false"
                if (rule.multiple === true) {
                    obj[rule.itemprop].forEach(searchSubObj);
                } else {
                    searchSubObj(obj[rule.itemprop]);
                }
            } else if (rule.clobLink === true || rule.blobLink === true) {
                if (rule.multiple === true) {
                    linkLists.hashes.push(...obj[rule.itemprop]);
                } else {
                    linkLists.hashes.push(obj[rule.itemprop]);
                }
            }
        }
    }

    return linkLists;
};
