// @flow
'use strict';

/**
 * ONE objects in storage form a directed graph. When ID object links are used they may form
 * cycles, without ID links cycles are not possible (one would have to calculate the SHA-256
 * hashes of objects directly or indirectly pointing at one another).
 *
 * This module implements a general ONE object graph iterator. It takes the hash of a concrete
 * ONE object and then iterates over every single reachable node in the graph using a DEPTH
 * FIRST strategy to avoid too much parallelism (too many open paths, potentially too much
 * memory usage). It calls the given callback function for each ONE object node that it visits.
 *
 * It only descends if the linked file is a ONE object, it does not descend for links to BLOBs.
 * We know those always are leave nodes though and those links are made available with the
 * current object.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    IdReferenceObj,
    OneObjectTypes,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {LinkedObjectsList} from './object-helpers';
import type {VersionMapEntry} from './storage';

/**
 * The callback function given to the {@link module:object-graph-iterator|object-graph-iterator}
 * to call for each object receives an object of this type as its parameter.
 * @typedef {Object} IteratorCbParam
 * @property {SHA256Hash} hash The hash of the current object
 * @property {SHA256Hash} [idHash] Available if the current object is a versioned object
 * @property {OneObjectTypes} obj The current object
 * @property {LinkedObjectsList} links All links in the current object including links to BLOBs and
 * CLOBs in `links.hashes`
 */
export type IteratorCbParam = {|
    hash: SHA256Hash,
    idHash: ?SHA256Hash,
    obj: OneObjectTypes,
    links: LinkedObjectsList
|};

/**
 * The options object parameter of the {@link module:object-graph-iterator.iterate|iterate}
 * function.
 * @typedef {Object} ObjectGraphIteratorOptions
 * @property {SHA256Hash} hash Hash of the root object
 * @property {SHA256Hash} [idHash] ID hash of the root object, if versioned
 * @property {function(IteratorCbParam)} fn Callback called for each object
 * @property {number} [createdAfter] A millisecond timestamp to be used when evaluating ID hash
 * links pointing to all versions (even those created in the future) of an object to filter out
 * objects from iteration that have a creation timestamp earlier than this number.
 * @property {boolean} [topDown] Invoke callback for root nodes first, or for leave nodes?
 * @property {boolean} [idObjectsLatestOnly] ID object references: Follow latest version or all?
 */
export type ObjectGraphIteratorOptions = {|
    hash: SHA256Hash,
    idHash: ?SHA256Hash,
    fn: (IteratorCbParam) => void | Promise<void>,
    createdAfter?: number,
    topDown?: boolean,
    idObjectsLatestOnly?: boolean
|};

const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const VersionMapQuery = require('./version-map-query.js');
const ObjectHelpers = require('./object-helpers.js');

/**
 * Callback functions given to the iterator can throw this specific
 * {@link module:object-graph-iterator|object-graph-iterator} error to stop the iteration
 * without causing the iterator promise to reject. Iteration will simply stop and the iterator
 * promise will resolve normally. This error constructor takes no arguments.
 * @extends Error
 * @property {'StopIterator'} name Fixed string 'StopIterator'
 */
class StopIterator extends Error {
    constructor () {
        super('Stop iteration');
        this.name = 'StopIterator';
    }
}

module.exports.StopIterator = StopIterator;

/**
 * Internal graph iteration function that takes a lot of purely internal arguments for the recursion
 * @private
 * @param {ObjectGraphIteratorOptions} options
 * @param {Set.<SHA256Hash>} seenHashes Internal parameter to avoid duplicates
 * @returns {Promise.<undefined>} Returns a promise that resolves when the iteration is over
 */
const walk = async function (
    {
        hash,
        idHash,
        fn,
        createdAfter,
        topDown = true,
        idObjectsLatestOnly = false
    }: ObjectGraphIteratorOptions,
    seenHashes: Set<SHA256Hash>
): Promise<void> {
    // Every node is iterated over only once no matter how often it appears in the graph
    if (seenHashes.has(hash)) {
        return;
    }

    seenHashes.add(hash);

    let obj: OneObjectTypes;

    try {
        obj = await StorageUnversionedObjects.getObject(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const links: LinkedObjectsList = ObjectHelpers.findLinks(obj);

    let hashesFromIdHash: Array<VersionMapEntry>;

    try {
        hashesFromIdHash = idObjectsLatestOnly ?

            // Array<TimestampAndHash>
            await Promise.all(
                links.idReferences.map((ref: IdReferenceObj): Promise<VersionMapEntry> =>
                    VersionMapQuery.getNthEntry(ref.id)
                )
            ) :

            // Array<Array<SHA256Hash>>
            (await Promise.all(
                links.idReferences.map((ref: IdReferenceObj): Promise<Array<VersionMapEntry>> =>
                    VersionMapQuery.getAllEntries(ref.id, createdAfter)
                )
            ))
            // Flatten: Array<VersionMapEntry>
            .reduce((prev, curr) => prev.concat(curr), []);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const objHashes: Array<[SHA256Hash, ?SHA256Hash]> = [
        ...links.unversionedReferences.map((ref: UnversionedReferenceObj) => [ref.hash, undefined]),
        ...links.versionedReferences.map((ref: VersionedReferenceObj) => [ref.hash, ref.id]),
        ...hashesFromIdHash.map((o: VersionMapEntry) => [o.objHash, undefined])
    ];

    try {
        // Parent before children
        if (topDown) {
            await fn({
                hash,
                idHash,
                obj,
                links
            });
        }

        // SEQUENTIAL asynchronous iteration to avoid too many simultaneous operations. This way
        // we follow a single path to a single leaf node to the end before exploring the next path.
        for (const [childHash, childIdHash]: [SHA256Hash, ?SHA256Hash] of objHashes) {
            // eslint-disable-next-line no-await-in-loop
            await walk(
                {
                    hash: childHash,
                    idHash: childIdHash,
                    fn,
                    createdAfter,
                    topDown,
                    idObjectsLatestOnly
                },
                seenHashes
            );
        }

        // Parent after children (bottom up)
        if (!topDown) {
            await fn({
                hash,
                idHash,
                obj,
                links
            });
        }
    } catch (err) {
        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name !== 'StopIterator') {
            err.stack += (new Error()).stack;
            throw err;
        }
    }
};

/**
 * Function to iterate over a ONE object graph in storage starting from a given root node. The
 * function returns a promise that resolves when all nodes have been visited, or rejects when
 * there was an error - for example in the given per-node callback function.
 *
 * - Depth first: The algorithm descends down the first link it finds in an object, and only when
 *   it went all the way down and visited all nodes on the linked object does it visit the next
 *   link in the current object.
 *
 * - Direction either is top-down (default) or bottom-up.
 *   Top down: The algorithm calls the given callback function for each node <b>before</b> it
 *   visits any linked nodes. That means the callback function is first called for parent nodes,
 *   and then for the children (descending into the graph).
 *   Bottom up: The algorithm only calls the given callback function for each node <b>after</b> it
 *   has visited all its linked nodes. That means the callback function is called for leaf nodes
 *   first, then for its parents.
 *
 * - Every node is sent only once even if it is linked more than once.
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
 * You can **stop iteration** without the iterator promise rejecting by throwing a
 * {@link StopIterator} error from within the callback function. Any other error causes the
 * iterator promise to reject with that error.
 *
 * @param {Object} options An object with options
 * @param {SHA256Hash} options.hash Hash of the ONE object to be used as the starting point
 * (root node)
 * @param {SHA256Hash} [options.idHash] ID hash of the ONE object to be used as the starting point
 * (root node), if it is a versioned object.
 * @param {function(IteratorCbParam):undefined|Promise.<undefined>} options.fn
 * Callback function called for each ONE object node. It receives the ONE object and an object
 * with lists of hash links found in the object as arguments. If the callback function returns a
 * promise the iteration waits until the promise resolves before proceeding. Return values are
 * ignored.
 * @param {Object} [options.options] An optional object with options
 * @param {boolean} [options.topDown=true] The iteration direction: top-down (default) or bottom up
 * @param {boolean} [options.idObjectsLatestOnly=false] How to treat ID object links: If `true`
 * only the latest version of the linked object is visited, if `false` all versions are visited.
 * @returns {Promise.<undefined>}
 */
module.exports.iterate = function (options: ObjectGraphIteratorOptions): Promise<void> {
    // The wrapper has the purpose of hiding the internal parameter "Set of seen hashes"
    return walk(options, new Set());
};
