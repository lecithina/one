// @flow
'use strict';

import type {
    IdReferenceObj, OneObjectTypes, SHA256Hash, UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {LinkedObjectsList} from './object-helpers';

/**
 * ONE objects in storage form a tree. When ID object links are used they may form a graph (with
 * cycles), without ID links cycles are not possible (one would have to calculate the SHA-256
 * hashes of objects directly or indirectly pointing at one another).
 *
 * This module implements a general ONE object tree walker: It takes the hash of a concrete ONE
 * object and then iterates over every single node in the tree DEPTH FIRST and BOTTOM UP. It
 * calls the given callback function for each ONE object tree node that it visits.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const VersionMapQuery = require('./version-map-query.js');
const ObjectHelpers = require('./object-helpers.js');

/**
 * Internal tree iteration function that takes a lot of purely internal arguments for the recursion
 * @private
 * @param {SHA256Hash} hash
 * @param {function(OneObjectTypes,LinkedObjectsList):undefined|Promise.<undefined>} fn
 * @param {boolean} topDown
 * @param {boolean} idObjectsLatestOnly
 * @param {Set.<SHA256Hash>} seenHashes Internal parameter for cycle detection
 * @returns {Promise.<undefined>} Returns nothing
 */
const walk = async function (
    hash: SHA256Hash,
    fn: (obj: OneObjectTypes, links: LinkedObjectsList) => void | Promise<void>,
    topDown: boolean,
    idObjectsLatestOnly: boolean,
    seenHashes: Set<SHA256Hash> = new Set()
): Promise<void> {
    // Cycles can only be formed by using at least one ID object link, i.e. it would be fine to
    // only look at versioned object hashes. However, it's simpler to just check them all and/or
    // the cost of doing so is negligible, since each Set object only has to hold hashes for a
    // depth-first path. We buy not having to add additional conditions with a tiny amount of
    // memory.
    seenHashes.add(hash);

    let obj: OneObjectTypes;

    try {
        obj = await StorageUnversionedObjects.getObject(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const links: LinkedObjectsList = ObjectHelpers.findLinks(obj);

    let idObjHashes: Array<SHA256Hash>;

    try {
        if (idObjectsLatestOnly) {
            idObjHashes = await Promise.all(
                links.idReferences.map((ref: IdReferenceObj): Promise<SHA256Hash> =>
                    VersionMapQuery.getNthObjHash(ref.id)
                )
            );
        } else {
            idObjHashes = (await Promise.all(
                links.idReferences.map((ref: IdReferenceObj): Promise<Array<SHA256Hash>> =>
                    VersionMapQuery.allObjHashes(ref.id)
                )
            ))
            .reduce((prev, curr) => prev.concat(curr), []);  // Flatten
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const objHashes: Array<SHA256Hash> = [
        ...links.unversionedReferences.map((ref: UnversionedReferenceObj) => ref.hash),
        ...links.versionedReferences.map((ref: VersionedReferenceObj) => ref.hash),
        ...idObjHashes
    ];

    // Parent before children
    if (topDown) {
        await fn(obj, links);
    }

    try {
        // SEQUENTIAL asynchronous iteration to avoid too many simultaneous operations. This way
        // we follow a single path to a single leaf node to the end before exploring the next path.
        for (const childHash: SHA256Hash of objHashes) {
            // CYCLE DETECTION  - Cycles are possible through the use of ID hash links. It's not
            // an error, we just have to ignore them after walking that path once already.
            if (!seenHashes.has(childHash)) {
                // The last parameter for cycle detection must be cloned - it has to be a
                // different Set object for each path being walked or it also detects duplicates
                // (which are perfectly okay) and not just actual cycles!
                // eslint-disable-next-line no-await-in-loop
                await walk(childHash, fn, topDown, idObjectsLatestOnly, new Set(seenHashes));
            }
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Parent after children (bottom up)
    if (!topDown) {
        await fn(obj, links);
    }
};

/**
 * Function to iterate over a ONE object tree in storage starting from a given root node. The
 * function returns a promise that resolves when all nodes have been visited, or rejects when
 * there was an error - for example in the given per-node callback function.
 *
 * - Depth first: The algorithm descends down the first link it finds in an object, and only when
 *   it went all the way down and visited all nodes on the linked object does it visit the next
 *   link in the current object.
 *
 * - Bottom up: The algorithm only calls the given callback function for each node <b>after</b> it
 *   has visited all its linked nodes. That means the callback function is called for leaf nodes
 *   first, then for its parents.
 *
 * - Child node iteration order is unspecified and implementation dependent (which can change).
 *
 * - Versioned and unversioned concrete object hash links: The callback is called for both kinds
 *   of ONE objects. The objects are loaded from storage and the callback is called.
 *
 * - Clob/Blob hash links: Those are ignored, i.e. the callback is NOT called and those files
 *   are not loaded.
 *
 * - ID object links: The behavior when iterating over ID links is configurable (option
 *   parameter). The callback function is called for each version or only for the latest
 *   version. Cycles created by ID object links are detected and iterated over only once.
 *
 * @param {SHA256Hash} hash Hash of the ONE object tree's root element
 * @param {function(OneObjectTypes,LinkedObjectsList):undefined|Promise.<undefined>} fn Callback
 * function called for each ONE object node. It receives the ONE object and an object with lists
 * of hash links found in the object as arguments. If the callback function returns a promise
 * the iteration waits until the promise resolves before proceeding. Return values are ignored.
 * @param {Object} [options] An optional object with options
 * @param {boolean} [options.idObjectsLatestOnly=false] How to treat ID object links: If `true`
 * only the latest version of the linked object is visited, if `false` all versions are visited.
 * @returns {Promise.<undefined>}
 */
module.exports.walkTreeTopDown = function (
    hash: SHA256Hash,
    fn: (obj: OneObjectTypes, links: LinkedObjectsList) => void | Promise<void>,
    {
        idObjectsLatestOnly = false
    }: {
        idObjectsLatestOnly?: boolean
    } = {}
): Promise<void> {
    return walk(hash, fn, true, idObjectsLatestOnly);
};

/**
 * Function to iterate over a ONE object tree in storage starting from a given root node. The
 * function returns a promise that resolves when all nodes have been visited, or rejects when
 * there was an error - for example in the given per-node callback function.
 *
 * - Depth first: The algorithm descends down the first link it finds in an object, and only when
 *   it went all the way down and visited all nodes on the linked object does it visit the next
 *   link in the current object.
 *
 * - Bottom up: The algorithm only calls the given callback function for each node <b>after</b> it
 *   has visited all its linked nodes. That means the callback function is called for leaf nodes
 *   first, then for its parents.
 *
 * - Child node iteration order is unspecified and implementation dependent (which can change).
 *
 * - Versioned and unversioned concrete object hash links: The callback is called for both kinds
 *   of ONE objects. The objects are loaded from storage and the callback is called.
 *
 * - Clob/Blob hash links: Those are ignored, i.e. the callback is NOT called and those files
 *   are not loaded.
 *
 * - ID object links: The behavior when iterating over ID links is configurable (option
 *   parameter). The callback function is called for each version or only for the latest
 *   version. Cycles created by ID object links are detected and iterated over only once.
 *
 * @param {SHA256Hash} hash Hash of the ONE object tree's root element
 * @param {function(OneObjectTypes,LinkedObjectsList):undefined|Promise.<undefined>} fn Callback
 * function called for each ONE object node. It receives the ONE object and an object with lists
 * of hash links found in the object as arguments. If the callback function returns a promise
 * the iteration waits until the promise resolves before proceeding. Return values are ignored.
 * @param {Object} [options] An optional object with options
 * @param {boolean} [options.idObjectsLatestOnly=false] How to treat ID object links: If `true`
 * only the latest version of the linked object is visited, if `false` all versions are visited.
 * @returns {Promise.<undefined>}
 */
module.exports.walkTreeBottomUp = function (
    hash: SHA256Hash,
    fn: (obj: OneObjectTypes, links: LinkedObjectsList) => void | Promise<void>,
    {
        idObjectsLatestOnly = false
    }: {
        idObjectsLatestOnly?: boolean
    } = {}
): Promise<void> {
    return walk(hash, fn, false, idObjectsLatestOnly);
};
