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
    LinkObj,
    OneObjectTypes,
    OneVersionedObjectTypes,
    RecipeRuleObj,
    ReferenceObjUnion,
    SHA256Hash
} from './object-recipes';

/**
 * @private
 * @typedef {Object} LinkedObjectsTreeObj
 * @property {Array.<LinkObj>} refs
 * @property {Array.<LinkObj>} objs
 * @property {Array.<SHA256Hash>} clobs
 * @property {Array.<SHA256Hash>} blobs
 */
export type LinkedObjectsTreeObj = {|
    refs: Array<LinkObj>,
    objs: Array<LinkObj>,
    clobs: Array<SHA256Hash>,
    blobs: Array<SHA256Hash>
|};

/**
 * The strings 'refs'|'objs'|'clobs'|'blobs'
 * @private
 * @typedef {('refs'|'objs'|'clobs'|'blobs')} LinkedObjectsTypes
 */
export type LinkedObjectsTypes = $Keys<LinkedObjectsTreeObj>;

const ObjectToMicrodata = require('./object-to-microdata.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectRecipes = require('./object-recipes.js');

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
 * An object with four arrays of SHA-256 hashes. The `refs` array contains all hashes referenced
 * from a ONE object through a `Reference` object. All other lists contain SHA-256 hashes that
 * are direct values of the ONE object's properties. `Reference` objects for linkage can only be
 * used for versioned objects.
 * @typedef {Object} ListOfLinkedObjHashes
 * @property {Array.<SHA256Hash>} refs List of versioned object references
 * @property {Array.<SHA256Hash>} objs List of unversioned object links
 * @property {Array.<SHA256Hash>} clobs List of CLOB object links
 * @property {Array.<SHA256Hash>} blobs List of CLOB object links
 */

/**
 * TODO What about ID links?
 *
 * Given a ONE object find all values that are hashes pointing to versioned or unversioned
 * ONE objects or to CLOB or BLOB files.
 * <b>Note:</b> This function only parses one single object (and its <i>included</i>
 * sub-objects. The whole tree of objects referencing one another is constructed elsewhere.
 * @param {OneObjectTypes} obj
 * @returns {module:object-helpers~ListOfLinkedObjHashes}
 */
module.exports.findLinks = function findLinks (
    obj: OneObjectTypes
): {[LinkedObjectsTypes]: SHA256Hash[]} {
    const linkLists: {[LinkedObjectsTypes]: SHA256Hash[]} = {
        refs: [],
        objs: [],
        clobs: [],
        blobs: []
    };

    const rules: RecipeRuleObj[] = ObjectRecipes.getRecipeRules(obj.type);

    // Only success is reported from within this loop, failure just falls through.
    for (const rule: RecipeRuleObj of rules) {
        // If the expected property actually has a value in the given object:
        if (obj[rule.itemprop] !== undefined) {
            // A ONE object, either directly included or a Reference object pointing to it.
            if (rule.includedType instanceof Set) {
                const searchSubObj = (subObj: OneObjectTypes): void => {
                    // NOTE: If we should ever accept ID hashes too simply add the check right here.
                    if (subObj.type === 'Reference') {
                        if (subObj.hash !== undefined) {
                            // A Reference object pointing to a concrete versioned or unversioned
                            // object (the former also has an "id" property).
                            linkLists.refs.push(subObj.hash);
                        } else if (subObj.id !== undefined) {
                            // A Reference object pointing to an ID object - i.e. to all versions
                            // of a versioned object. IT does not point to a concrete "hash", so
                            // there only is the the "id" property.
                            throw new Error('Support for ID-linked objects not implemented');
                            // linkLists.refs.push(subObj.id);
                        }
                    } else {
                        // An included object that may contain its own links: Recursion.
                        const list: {[LinkedObjectsTypes]: SHA256Hash[]} = findLinks(subObj);
                        // The result belongs to the current object since this object is part of it.
                        // FLOW BUG: have to use "any", it does not understand Object.keys()
                        Object.keys(list).forEach((key: any) => {
                            linkLists[key].push(...list[key]);
                        });
                    }
                };

                // Flow forces me to be very specific and not rely on "truthy" values for booleans
                if (rule.multiple === true) {
                    obj[rule.itemprop].forEach(searchSubObj);
                } else {
                    searchSubObj(obj[rule.itemprop]);
                }
            } else if (rule.clobLink === true) {
                // A hash pointing to a CLOB
                linkLists.clobs.push(obj[rule.itemprop]);
            } else if (rule.blobLink === true) {
                // A hash pointing to a BLOB
                linkLists.blobs.push(obj[rule.itemprop]);
            }
        }
    }

    return linkLists;
};

/**
 * Find all {@link ReferenceObjUnion|"Reference"} objects in a given ONE object.
 * @param {OneObjectTypes} obj
 * @returns Array.<ReferenceObjUnion>}
 */
module.exports.findReferenceObjects = function findRefObjs (
    obj: OneObjectTypes
): Array<ReferenceObjUnion> {
    if (obj.type === 'Reference') {
        return [obj];
    }

    // Recursive function: Recursion for arrays (each item individually, which should all be
    // objects because we only look at the ONE object properties that have a rule with "type
    // instanceof Set" which is for included sub-objects) and for included objects, which may be
    // "Reference" objects but also included objects.

    // Iterating over the rules is the safest way to iterate over the properties of a ONE
    // object because a) it ensures a consistent order, b) it ensures that we only look at
    // properties that are "legally" part of the respective ONE object type.
    return ObjectRecipes.getRecipeRules(obj.type)
    .filter((rule: RecipeRuleObj): boolean =>
        // The (by default optional) property may not exist in this particular object, in
        // which case we can skip this rule too.
        obj[rule.itemprop] !== undefined &&
        // Select *possible* Reference object types: Either the property holds an actual
        // "Reference" object or there is an included object for which we do recursion to
        // find any "Reference" objects inside of it - or there is an array of included
        // objects of whatever type (incl. "Reference"), which will be handled through
        // recursion for each of its items.
        rule.includedType instanceof Set
    )
    .map((rule: RecipeRuleObj): Array<ReferenceObjUnion> =>
        // Deviation from using the rules for parsing, in the hope that Flow can get more
        // from this: If we used the rules we would look at "rule.multiple" to see if this
        // is an array but that would not show Flow that this is an array.
        Array.isArray(obj[rule.itemprop]) ?

            // Note: Flow considers this object property access as type "any" and does not do
            // type checks (status as of Flow 0.48)
            obj[rule.itemprop]
            .map((subObj: OneObjectTypes): Array<ReferenceObjUnion> => findRefObjs(subObj))
            // Flatten the array of arrays of Reference objects. We need to provide an
            // initial [] value in case the array to be reduced is empty.
            .reduce((prev, curr): Array<ReferenceObjUnion> => prev.concat(curr), [])

            :

            findRefObjs(obj[rule.itemprop])
    )
    // Flatten the array of arrays of Reference objects. We need to provide an initial []
    // value in case the array to be reduced is empty.
    .reduce((prev, curr): Array<ReferenceObjUnion> => prev.concat(curr), []);
};
