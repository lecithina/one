// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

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
 */

import type {OneObjectTypes, Void} from './core-types.js';
import type {VersionMapEntry} from './storage.js';
import type {HashAndIdHashAndTimestamp} from './reverse-map-query.js';
import type {LinkedObjectsList} from './util/object-find-links.js';

/**
 * The callback function given to the {@link module:object-graph-iterator|object-graph-iterator}
 * to call for each object receives an object of this type as its parameter.
 * @typedef {Object} IteratorCbParam
 * @property {SHA256Hash} hash - The hash of the current object
 * @property {OneObjectTypes} obj - The current object
 * @property {LinkedObjectsList} links - All links in the current object including links to
 * BLOBs and CLOBs in `links.hashes`
 * @property {Array<SHA256Hash>} path - The path through the graph taken by the iterator to get
 * to this object, starting with the root object hash the iterator was started from
 * @property {Array<SHA256Hash>} hashesForIdReferences - When called from walkIdReference() this
 * is the list of concrete object hashes used for the ID reference
 * @property {number} [createdAtOrBefore] - Creation timestamp of either the object itself (only if
 * it is a version of an ID object link), or of a parent object that was either the root object
 * or an object that we got through following an ID object link. The exact creation time of an
 * object is not important, only that we can set an upper limit on a root object of a partial
 * graph, which includes concrete versions of ID object links, each forming their own partial
 * graph with respect to the creation date. All objects linked through their actual always are
 * older than their parent, since the linked objects have to be created to get a hash to use in
 * a parent. The timestamp can then be used to select object created before or after a cutoff date.
 */
export type IteratorCbParam = {|
    hash: SHA256Hash,
    obj: OneObjectTypes,
    links: LinkedObjectsList,
    path: Array<SHA256Hash>,
    hashesForIdReferences: Array<SHA256Hash>,
    createdAtOrBefore?: number
|};

/**
 * The options object parameter of the
 * {@link module:object-graph-iterator.iterateGraphFromObject|iterateGraphFromObject}
 * function.
 * @typedef {Object} ObjectGraphIteratorOptions
 * @property {boolean} [topDown] - Invoke callback for root nodes first, or for leave nodes?
 * @property {boolean} [idObjectsLatestOnly] - ID object references: Follow latest version or all?
 * @property {number} [rootCreationTimestamp] - If a creation timestamp is known it can be given
 * to the iterator, which will pass it through to the callback function. Any versioned object
 * has a creation timestamp in its version map. The iterator automatically uses those when it
 * iterates over ID references. The timestamp's purpose is **not** to accurately show the
 * creation time of each object, but to set an upper bound: No object in a graph linked by
 * hashes can be newer than the root object. ID references violate this rule, that is why the
 * iterator gets a new timestamp for each version when it iterates over those. All other
 * objects, those linked by (non-ID) references, use the timestamp of the root(-most) object!
 * **Note:** This parameter should **not** be set when using
 * {@link iterateGraphFromAllVersionsOfIdObject} because when iterating over an ID object the
 * iterator automatically uses each version's timestamp.
 */
export type ObjectGraphIteratorOptions = {
    topDown?: boolean,
    idObjectsLatestOnly?: boolean,
    rootCreationTimestamp?: number
};

/**
 * A `StopIteratorError` is a type of `Error` with a fixed name property string value.
 * You can stop the object graph iteration without the iterator promise rejecting by throwing an
 * Error whose `name` property is "StopIteratorError" from within the callback function. Any
 * other error causes the iterator promise to reject with that error.
 * @global
 * @typedef {Object} StopIteratorError
 * @augments {Error}
 * @property {'StopIteratorError'} name - Fixed string 'StopIteratorError'
 */
export type StopIteratorError = Error & {
    ...Error,
    name: 'StopIteratorError'
};

import {flat} from './util/function.js';
import {findLinkedHashesInObject} from './util/object-find-links.js';
import {getObject} from './storage-unversioned-objects.js';
import {getAllVersionMapEntries, getNthVersionMapEntry} from './version-map-query.js';

/**
 * A string constant `'StopIteratorError'` for the name property of errors of this type. This
 * helps avoid having multiple versions of this same string in memory.
 * @private
 * @type {'StopIteratorError'}
 */
const STOP_ITERATOR_ERROR = 'StopIteratorError';

/**
 * Convenience function which creates an `Error` object with its name property set to
 * `StopIteratorError`.
 * @static
 * @returns {StopIteratorError} Returns an error object with name property `StopIteratorError`
 */
export function createStopIteratorError (): StopIteratorError {
    const e: StopIteratorError = (new Error(): any);
    e.name = STOP_ITERATOR_ERROR;
    return e;
}

/**
 * An ID hash stands for 1...n concrete objects. When iterating over the graph we need to
 * transform ID object links to their individual members. This function finds the member objects
 * behind the given ID object hashes by querying the version map for each ID hash.
 *
 * An ID object also disrupts a fundamental property of our hash-link based directed graphs:
 *
 * Normally it is not possible to write a new linked object after the linking parent object has
 * been written. While you can calculate hashes manually and not write an object to storage this
 * is highly discouraged. Since you need to have all the data at that point in any case it makes
 * no sense not to write the object right away, before you store the parent linking to it, since
 * you could end up with an inconsistent or broken object graph for no gain at all (again, you
 * already have all the data or you could not calculate the hash of the microdata string).
 *
 * ID object links however make it possible to link to *future objects*, new versions belonging
 * to the ID object.
 *
 * Normally we can therefore assume the creation timestamp of the root object is the latest
 * date-time of any object in the graph. However, when we encounter an ID object link this
 * assumption may break since it is only true for versions of the linked ID object written prior
 * to the linking parent object. That is why when we encounter an ID link we start a new
 * iteration with a new `createdAt` timestamp of what now is the new root of the graph hanging
 * on the concrete version. We do this for all versions of the ID object.
 *
 * @private
 * @param {Array<SHA256Hash>} idHashes
 * @param {boolean} idObjectsLatestOnly
 * @returns {Promise<Array<HashAndIdHashAndTimestamp>>} Returns an object with hash, ID hash
 * and object creation timestamp. There is one hash for one ID hash if `idObjectsLatestOnly ===
 * true`, otherwise there may be many hashes for each ID hash.
 */
async function getHashesForIdHashes (
    idHashes: $ReadOnlyArray<SHA256Hash>,
    idObjectsLatestOnly?: boolean = false
): Promise<Array<HashAndIdHashAndTimestamp>> {
    return idObjectsLatestOnly ?

        // 1:1 mapping per ID Reference (only latest version is used)
        Promise.all(
            idHashes.map(async (idHash: SHA256Hash): Promise<HashAndIdHashAndTimestamp> => {
                const entry: VersionMapEntry = await getNthVersionMapEntry(idHash);

                return {
                    hash: entry.hash,
                    idHash,
                    timestamp: entry.timestamp
                };
            })
        )

        :

        // 1:n mapping per ID Reference (all versions are used)
        flat(
            (await Promise.all(
                idHashes.map(async (idHash: SHA256Hash): Promise<Array<HashAndIdHashAndTimestamp>> => {
                    const entries: Array<VersionMapEntry> = await getAllVersionMapEntries(
                        idHash
                    );

                    return entries.map((entry: VersionMapEntry): HashAndIdHashAndTimestamp => ({
                        hash: entry.hash,
                        idHash,
                        timestamp: entry.timestamp
                    }));
                })
            ))
        );
}

/**
 * Internal graph iteration function that takes a lot of purely internal arguments for the recursion
 * @private
 * @param {SHA256Hash} hash
 * @param {Array<SHA256Hash>} path
 * @param {function(IteratorCbParam)} cb - Callback called for each object
 * @param {ObjectGraphIteratorOptions} options
 * @param {Set<SHA256Hash>} seenHashes - Internal parameter to avoid duplicates
 * @returns {Promise<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using an Error
 * whose name property is `StopIteratorError`.
 */
async function walk (
    hash: SHA256Hash,
    path: $ReadOnlyArray<SHA256Hash>,
    cb: (IteratorCbParam) => Void<Promise<void>>,
    {
        idObjectsLatestOnly = false,
        topDown = false,
        rootCreationTimestamp
    }: ObjectGraphIteratorOptions = {},
    seenHashes: Set<SHA256Hash>
): Promise<void> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data.
    if (hash === undefined) {
        throw new TypeError('"hash" must not be undefined');
    }

    // Every node is iterated over only once no matter how often it appears in the graph
    if (seenHashes.has(hash)) {
        return;
    }

    // The destructuring was only done to set defaults when anything is missing. If a timestamp
    // is provided we ignore it, we use the version map's object creation timestamp for each
    // version. We already include the undefined timestamp property as we always do, for
    // readability, consistency ("always"!), and - when this matters - JS runtime optimization.
    const options: ObjectGraphIteratorOptions = {
        topDown,
        idObjectsLatestOnly,
        rootCreationTimestamp
    };

    seenHashes.add(hash);

    // Create a copy: Don't mutate input params unless necessary
    // TODO Cannot use the much simpler spread syntax because of issue on "Moddable" platform
    //  https://github.com/Moddable-OpenSource/moddable/issues/140
    const newPath: Array<SHA256Hash> = Array.from(path);
    newPath.push(hash);

    const obj: OneObjectTypes = await getObject(hash);
    const links: LinkedObjectsList = findLinkedHashesInObject(obj);
    const hashes: Array<SHA256Hash> = Array.from(links.references);

    // ID links need to be resolved into concrete object links before we begin and not just
    // when we iterate over those objects, because the `topDown === true` callback wants
    // to pass this information on.
    const hashesForIdReferences: Array<HashAndIdHashAndTimestamp> = await getHashesForIdHashes(
        links.idReferences,
        idObjectsLatestOnly
    );

    // Parent before children (top down)
    if (topDown) {
        cb({
            hash,
            obj,
            links,
            path: newPath,
            createdAtOrBefore: rootCreationTimestamp,
            hashesForIdReferences: hashesForIdReferences.map(
                (o: HashAndIdHashAndTimestamp): SHA256Hash => o.hash
            )
        });
    }

    // SEQUENTIAL asynchronous iteration to avoid too many simultaneous operations. This way
    // we follow a single path to a single leaf node to the end before exploring the next path.
    for (const childHash: SHA256Hash of hashes) {
        // eslint-disable-next-line no-await-in-loop
        await walk(
            childHash,
            newPath,
            cb,
            options,
            seenHashes
        );
    }

    // If the object has any ID links:
    for (const {hash: childHash, timestamp}: HashAndIdHashAndTimestamp of hashesForIdReferences) {
        // ID reference special: We have a timestamp for the current (sub-graph root-) object,
        // since it can be newer than the "global" root object.
        options.rootCreationTimestamp = timestamp;

        // Sequentially - not in parallel
        // eslint-disable-next-line no-await-in-loop
        await walk(
            childHash,
            newPath,
            cb,
            options,
            seenHashes
        );
    }

    // Parent after children (bottom up)
    if (!topDown) {
        await cb({
            hash,
            obj,
            links,
            path: newPath,
            createdAtOrBefore: rootCreationTimestamp,
            hashesForIdReferences: hashesForIdReferences.map(
                (o: HashAndIdHashAndTimestamp): SHA256Hash => o.hash
            )
        });
    }
}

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
 *   Top down: The algorithm calls the given callback function for each node **before** it
 *   visits any linked nodes. That means the callback function is first called for parent nodes,
 *   and then for the children (descending into the graph).
 *   Bottom up: The algorithm only calls the given callback function for each node **after** it
 *   has visited all its linked nodes. That means the callback function is called for leaf nodes
 *   first, then for its parents.
 *
 * - Every node is sent only once even if it is linked more than once.
 *
 * - Child node iteration order is consistent but depends on the recipe and the data: If your
 *   Reference objects are in an array their order may be either determined by your application
 *   or by ONE, which sorts them alphabetically to ensure microdata that always produces the
 *   same hash.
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
 * You can **stop iteration** without the iterator promise rejecting by throwing an Error
 * whose `name` property is "StopIteratorError" from within the callback function. Any other error
 * causes the iterator promise to reject with that error.
 *
 * @static
 * @async
 * @param {SHA256Hash} hash - The SHA-256 hash of the ONE object in storage that is to be used as
 * root node
 * @param {function(IteratorCbParam):undefined|Promise<undefined>} cb - Callback function called
 * for each ONE object node. It receives the ONE object and an object with lists of hash links
 * found in the object as arguments. If the callback function returns a promise the iteration
 * waits until the promise resolves before proceeding. Return values are ignored.
 * @param {ObjectGraphIteratorOptions} [options] - An optional options object
 * @returns {Promise<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using an Error
 * whose name property is `StopIteratorError`.
 */
async function iterateGraphFromObject (
    hash: SHA256Hash,
    cb: (IteratorCbParam) => Void<Promise<void>>,
    {
        idObjectsLatestOnly = false,
        topDown = false,
        rootCreationTimestamp
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    // The destructuring was only done to set defaults when anything is missing
    const options: ObjectGraphIteratorOptions = {
        idObjectsLatestOnly,
        topDown,
        rootCreationTimestamp
    };

    const seenHashes: Set<SHA256Hash> = new Set();

    try {
        await walk(hash, [], cb, options, seenHashes);
    } catch (err) {
        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name === STOP_ITERATOR_ERROR) {
            return false;
        }

        throw err;
    }

    return true;
}

/**
 * Same as {@link iterateGraphFromObject} but it takes an ID hash instead of a hash and calls the
 * iterator for each version of the ID object.
 * @static
 * @async
 * @param {SHA256Hash} idHash - A SHA-256 ID hash of a versioned object
 * @param {function(IteratorCbParam):undefined|Promise<undefined>} cb - Callback function called
 * for each ONE object node. It receives the ONE object and an object with lists of hash links
 * found in the object as arguments. If the callback function returns a promise the iteration
 * waits until the promise resolves before proceeding. Return values are ignored.
 * @param {ObjectGraphIteratorOptions} [options] - An optional options object
 * @returns {Promise<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using an Error
 * whose name property is `StopIteratorError`.
 */
async function iterateGraphFromAllVersionsOfIdObject (
    idHash: SHA256Hash,
    cb: (IteratorCbParam) => Void<Promise<void>>,
    {
        idObjectsLatestOnly = false,
        topDown = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    // The destructuring was only done to set defaults when anything is missing. If a timestamp
    // is provided we ignore it, we use the version map's object creation timestamp for each
    // version. We already include the undefined timestamp property as we always do, for
    // readability, consistency ("always"!), and - when this matters - JS runtime optimization.
    const options: ObjectGraphIteratorOptions = {
        idObjectsLatestOnly,
        topDown,
        rootCreationTimestamp: undefined
    };

    const seenHashes: Set<SHA256Hash> = new Set();

    try {
        const hashesForIdReferences: Array<HashAndIdHashAndTimestamp> = await getHashesForIdHashes(
            [idHash],
            idObjectsLatestOnly
        );

        // IMPORTANT (actually - not sure of it is, we just do it this way: Sequentially -
        // not in parallel, that's why we don't use Promise.all() combined with .map().
        // The sequence of calls to the callback function should be more or less predictable
        // (the more tree-like the graph the easier it is to predict bottom-up or top-down
        // movement). While it would be possible to parallelize walking through the
        // sub-graphs of which the respective versioned object is a root the callback would
        // be called for objects in each sub-graph in more or less random order. By forcing
        // serialization we get a predictable order following the sequence of versions, from
        // oldest to newest.
        for (const {hash: childHash, timestamp}: HashAndIdHashAndTimestamp of hashesForIdReferences) {
            options.rootCreationTimestamp = timestamp;

            // eslint-disable-next-line no-await-in-loop
            await walk(
                childHash,
                [],
                cb,
                options,
                seenHashes
            );
        }
    } catch (err) {
        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name === STOP_ITERATOR_ERROR) {
            return false;
        }

        throw err;
    }

    return true;
}

export {
    iterateGraphFromObject,
    iterateGraphFromAllVersionsOfIdObject
};
