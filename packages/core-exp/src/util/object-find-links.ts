/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link util/object-find-links.module:ts.findLinkedHashesInObject|`findLinkedHashesInObject`},
 * the
 * Chum-sync modules
 * using this type list only those links that had to be transferred from the remote instance.
 *
 * **Note** that if a hash is referenced more than once it will also be included in the array
 * for its type more than once. We decided not to filter duplicates because that would mean
 * hiding information (how many links to the same hash there are).
 * @global
 * @typedef {object} LinkedObjectsList
 * @property {SHA256Hash<OneObjectTypeNames>[]} references - Array of SHA-256 hashes collected from
 * {@link Reference} objects
 * @property {SHA256IdHash<OneVersionedObjectTypeNames>[]} idReferences - Array of SHA-256 hashes
 * collected from ID hash links
 * @property {SHA256Hash<'BLOB'>[]} blobs - Array of SHA-256 hashes of binary files collected from
 * hash links to BLOB files
 * @property {SHA256Hash<'CLOB'>[]} clobs - Array of SHA-256 hashes of UTF-8 text files
 * collected from hash links to CLOB files
 */
export interface LinkedObjectsList {
    references: SHA256Hash<OneObjectTypeNames>[];
    idReferences: SHA256IdHash<OneVersionedObjectTypeNames>[];
    blobs: SHA256Hash<'BLOB'>[];
    clobs: SHA256Hash<'CLOB'>[];
}

import {
    OneObjectTypeNames,
    OneObjectTypes,
    OneVersionedObjectTypeNames,
    RecipeRule,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';
import {getRecipe, resolveRuleInheritance} from '../object-recipes';

/**
 * Part of iterateObjectUsingRecipe
 * @private
 * @param {RecipeRule} rule
 * @returns {string|null} Returns `null` if there is no hash to collect in the property
 * described by the given rule, the name of the list to push the hash onto otherwise
 */
function getListNameFromRule(rule: RecipeRule): keyof LinkedObjectsList | null {
    return rule.referenceToObj instanceof Set
        ? 'references'
        : rule.referenceToId instanceof Set
        ? 'idReferences'
        : rule.referenceToBlob
        ? 'blobs'
        : rule.referenceToClob
        ? 'clobs'
        : null;
}

/**
 * Belongs to export findLinkedHashesInObject()
 * @private
 * @param {OneObjectTypes} obj
 * @param {RecipeRule[]} rules
 * @param {LinkedObjectsList} linkLists - MUTATED (IN-OUT PARAMETER) for efficiency
 * @returns {undefined}
 */
function iterateObjectUsingRecipe(
    obj: Readonly<Record<string, any>>,
    rules: ReadonlyArray<RecipeRule>,
    linkLists: LinkedObjectsList
): void {
    for (const rule of rules) {
        const actualRule = resolveRuleInheritance(rule);

        // If the expected property actually has a value in the given object:
        if (obj[actualRule.itemprop] !== undefined) {
            const listName = getListNameFromRule(actualRule);

            if (listName !== null) {
                const list = linkLists[listName];

                // Only and exactly reference properties have hash links
                if (actualRule.list === undefined) {
                    list.push(obj[actualRule.itemprop]);
                } else {
                    for (const hash of obj[actualRule.itemprop]) {
                        list.push(hash);
                    }
                }
            } else if (Array.isArray(actualRule.rule)) {
                // A nested object level
                if (actualRule.list === undefined) {
                    iterateObjectUsingRecipe(
                        obj[actualRule.itemprop] as Record<string, any>,
                        actualRule.rule,
                        linkLists
                    );
                } else {
                    for (const o of obj[actualRule.itemprop] as Record<string, any>[]) {
                        iterateObjectUsingRecipe(o, actualRule.rule, linkLists);
                    }
                }
            }
        }
    }
}

/**
 * The inner function is used to hide the second (mutable in-out) parameter .
 * @private
 * @param {OneObjectTypes} obj - A ONE object
 * @param {LinkedObjectsList} linkLists - MUTATED (IN-OUT PARAMETER) for efficiency
 * @returns {LinkedObjectsList}
 */
function findLinks2(
    obj: Readonly<OneObjectTypes>,
    linkLists: LinkedObjectsList
): LinkedObjectsList {
    const recipe = getRecipe(obj.type);
    iterateObjectUsingRecipe(obj, recipe.rule, linkLists);
    return linkLists;
}

/**
 * Given a ONE object find all ONE Reference objects pointing to versioned or unversioned
 * ONE objects, to ID objects (all versions of a versioned object), or to CLOB/BLOB files. The
 * object is traversed using the order of the array of rules of the {@link Recipe|Recipe},
 * i.e. it is deterministic and independent of things like insertion order of the properties,
 * which is usually used when iterating over a Javascript object.
 * @static
 * @param {OneObjectTypes} obj - A ONE object
 * @returns {LinkedObjectsList} An object pointing to arrays of SHA-256 hashes for all references,
 * ID references, and all CLOB and BLOB links found in the object
 */
export function findLinkedHashesInObject(obj: Readonly<OneObjectTypes>): LinkedObjectsList {
    return findLinks2(obj, {
        references: [],
        idReferences: [],
        blobs: [],
        clobs: []
    });
}
