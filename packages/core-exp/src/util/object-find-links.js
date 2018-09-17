// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, RecipeObj, RecipeRule} from '../core-types.js';

/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link module:object.findLinkedHashesInObject|`findLinkedHashesInObject`}, the Chum-sync modules using this type list
 * only those links that had to be transferred from the remote instance.
 * @global
 * @typedef {Object} LinkedObjectsList
 * @property {Array<SHA256Hash>} references Array of Reference objects
 * @property {Array<SHA256Hash>} idReferences Array of Reference objects
 * @property {Array<SHA256Hash>} blobs Array of SHA-256 hashes of binary files
 * @property {Array<SHA256Hash>} clobs Array of SHA-256 hashes of UTF-8 text files
 */
export type LinkedObjectsList = {|
    references: Array<SHA256Hash>,
    idReferences: Array<SHA256Hash>,
    blobs: Array<SHA256Hash>,
    clobs: Array<SHA256Hash>
|};

const ObjectRecipes = require('../object-recipes.js');

const MICRODATA_START = '<span itemscope itemtype="http://gecko.io/';

module.exports.MICRODATA_START = MICRODATA_START;

/**
 * Belongs to export findLinkedHashesInObject()
 *
 * Called when encountering an included object while iterating a ONE object to find all its
 * links (References, ID References, and hash links (CLOBs, BLOBs). Usually that is a `Reference`
 * or an `IdReference` object, unless we are dealing with an "imploded object" where references
 * have been replaced with the actual objects.
 * @private
 * @param {OneObjectTypes} subObj
 * @param {LinkedObjectsList} linkLists MUTATED (IN-OUT PARAMETER) for efficiency
 * @returns {Promise<undefined>}
 */
const findLinksInIncludedOneObj = (
    subObj: $ReadOnly<OneObjectTypes>,
    linkLists: LinkedObjectsList
): void => {
    if (subObj.type === 'ReferenceToId') {
        linkLists.idReferences.push(subObj.idHash);
    } else if (subObj.type === 'Reference') {
        linkLists.references.push(subObj.hash);
    } else {
        // RECURSION: An included object that may contain its own links. If we get here it means
        // we are dealing with an *imploded object*.
        // "linkLists" passed through for efficiency.
        findLinks2(subObj, linkLists);
    }
};

/**
 * Belongs to export findLinkedHashesInObject()
 *
 * @private
 * @param {OneObjectTypes} obj
 * @param {Array<RecipeRule>} rules
 * @param {LinkedObjectsList} linkLists MUTATED (IN-OUT PARAMETER) for efficiency
 * @returns {undefined}
 */
const iterateObjectUsingRecipe = function (
    obj: $ReadOnly<OneObjectTypes>,
    rules: $ReadOnlyArray<RecipeRule>,
    linkLists: LinkedObjectsList
): void {
    const rulesLength: number = rules.length;

    // Only success is reported from within this loop, failure just falls through.
    for (let i = 0; i < rulesLength; i++) {
        const actualRule: RecipeRule = ObjectRecipes.resolveRuleInheritance(rules[i]);

        // If the expected property actually has a value in the given object:
        if (obj[actualRule.itemprop] !== undefined) {
            // A ONE object, either directly included or a Reference object pointing to it.
            if (actualRule.referenceTo instanceof Set || actualRule.idReferenceTo instanceof Set) {
                // Flow forces us to be very specific and not rely on "truthy" values for
                // booleans that could also be undefined for "false"
                if (actualRule.list === undefined) {
                    findLinksInIncludedOneObj(obj[actualRule.itemprop], linkLists);
                } else {
                    for (const o: OneObjectTypes of obj[actualRule.itemprop]) {
                        findLinksInIncludedOneObj(o, linkLists);
                    }
                }
            } else if (Array.isArray(actualRule.rule)) {
                // A nested object level
                if (actualRule.list === undefined) {
                    iterateObjectUsingRecipe(obj[actualRule.itemprop], actualRule.rule, linkLists);
                } else {
                    // For Flow, which assumes mutability of the "rule" object in conjunction
                    // with function calls
                    const rules: Array<RecipeRule> = actualRule.rule;

                    for (const o: OneObjectTypes of obj[actualRule.itemprop]) {
                        iterateObjectUsingRecipe(o, rules, linkLists);
                    }
                }
            } else if (actualRule.blobLink === true) {
                if (actualRule.list === undefined) {
                    linkLists.blobs.push(obj[actualRule.itemprop]);
                } else {
                    linkLists.blobs.push(...obj[actualRule.itemprop]);
                }
            } else if (actualRule.clobLink === true) {
                if (actualRule.list === undefined) {
                    linkLists.clobs.push(obj[actualRule.itemprop]);
                } else {
                    linkLists.clobs.push(...obj[actualRule.itemprop]);
                }
            }
        }
    }
};

/**
 * The inner function is used to hide the second (mutable in-out) parameter.
 * @private
 * @param {OneObjectTypes} obj A ONE object
 * @param {LinkedObjectsList} linkLists MUTATED (IN-OUT PARAMETER) for efficiency
 * @returns {LinkedObjectsList}
 */
const findLinks2 = function (
    obj: $ReadOnly<OneObjectTypes>,
    linkLists: LinkedObjectsList
): LinkedObjectsList {
    const recipe: RecipeObj = ObjectRecipes.getRecipe(obj.type);

    iterateObjectUsingRecipe(obj, recipe.rule, linkLists);

    return linkLists;
};

/**
 * Given a ONE object find all ONE Reference objects pointing to versioned or unversioned
 * ONE objects, to ID objects (all versions of a versioned object), or to CLOB/BLOB files. The
 * object is traversed using the order of the array of rules of the {@link RecipeObj|Recipe},
 * i.e. it is deterministic and independent of things like insertion order of the properties,
 * which is usually used when iterating over a Javascript object.
 * @param {OneObjectTypes} obj A ONE object
 * @returns {LinkedObjectsList} An object pointing to arrays of SHA-256 hashes for all references,
 * ID references, and all CLOB and BLOB links found in the object
 */
module.exports.findLinkedHashesInObject = function (obj: $ReadOnly<OneObjectTypes>): LinkedObjectsList {
    return findLinks2(
        obj,
        {
            references: [],
            idReferences: [],
            blobs: [],
            clobs: []
        }
    );
};
