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
import type {HashAndIdHashAndTimestamp} from './reverse-map-query';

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
 * @property {number} [createdAfter] A millisecond timestamp to be used when evaluating ID hash
 * links pointing to all versions (even those created in the future) of an object to filter out
 * objects from iteration that have a creation timestamp earlier than this number.
 * @property {boolean} [topDown] Invoke callback for root nodes first, or for leave nodes?
 * @property {boolean} [idObjectsLatestOnly] ID object references: Follow latest version or all?
 */
export type ObjectGraphIteratorOptions = {
    createdAfter?: number,
    topDown?: boolean,
    idObjectsLatestOnly?: boolean
};

/**
 * @typedef {Object} IteratorObjectData
 * @property {SHA256Hash} [hash] Hash of the current object
 * @property {SHA256Hash} [idHash] ID hash of the current object
 * @property {number} [createdAt] Used when there is a "createdAfter" cutoff timestamp to only
 * call the iterator callback function when the object is newer than the cutoff timestamp. This
 * is usually not the creation timestamp of the current object but that of the highest level
 * parent, since no object in the graph can be newer than the root object. Exceptions are
 * objects found through ID object links, and they are the main target of this mechanism
 * (without ID object links we could make a decision oon the root object already and would not
 * need to iterate over the whole graph).
 */
export type IteratorObjectData = {|
    hash: SHA256Hash,
    idHash: ?SHA256Hash,
    createdAt?: number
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
 * An ID hash stands for 1...n concrete objects. When iterating over the graph we need to
 * transform ID object links to their individual members. This function finds the member objects
 * behind the given ID object hashes by querying the version map for each ID hash.
 * @private
 * @param {Array<SHA256Hash>} idHashes
 * @param {boolean} idObjectsLatestOnly
 * @returns {Promise.<Array.<HashAndIdHashAndTimestamp>>} Returns an object with hash, ID hash
 * and object creation timestamp. There is one hash for one ID hash if `idObjectsLatestOnly ===
 * true`, otherwise there may be many hashes for each ID hash.
 */
const getHashesForIdHashes = async function (
    idHashes: Array<SHA256Hash>,
    idObjectsLatestOnly?: boolean = false
): Promise<Array<HashAndIdHashAndTimestamp>> {
    return idObjectsLatestOnly ?

        // 1:1 mapping per ID Reference (only 1 version is used)
        (await Promise.all(
            idHashes.map(async (idHash: SHA256Hash): Promise<?HashAndIdHashAndTimestamp> => {
                const entry: VersionMapEntry = await VersionMapQuery.getNthEntry(idHash);

                return {
                    hash: entry.objHash,
                    idHash,
                    timestamp: entry.timestamp
                };
            })
        ))
        // filter(Boolean) is a special Flow hack - the only array filter(...) Flow accepts for
        // type refinement of array elements (and it only allows undefined or null but not `false`
        // itself for falsy values!).
        .filter(Boolean)

        :

        // 1:n mapping per ID Reference (all versions are used)
        (await Promise.all(
            idHashes.map(async (idHash: SHA256Hash): Promise<Array<HashAndIdHashAndTimestamp>> =>
                (
                    await VersionMapQuery.getAllEntries(idHash)
                )
                .map((entry: VersionMapEntry) => ({
                    hash: entry.objHash,
                    idHash,
                    timestamp: entry.timestamp
                }))
            )
        ))
        .reduce((prev, curr) => prev.concat(curr), []);
};

/**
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
 * We cannot use the creation timestamps and the cutoff `createdAfter` timestamp to decide not
 * to iterate over a part of the graph! Any old object may contain an ID object link behind
 * which there a newer objects hiding. We can only find them by looking at each and every ID
 * object link in the whole graph, and since we don't know where they are that means we have to
 * look at every single node of the graph, including the branches that open up when we encounter
 * an ID object link.
 *
 * @private
 * @param {Array.<SHA256Hash>} idHashes
 * @param {function(IteratorCbParam)} fn Callback called for each object
 * @param {ObjectGraphIteratorOptions} options
 * @param {Set.<SHA256Hash>} seenHashes Internal parameter to avoid duplicates
 * @returns {Promise.<void>}
 */
const walkIdRefs = async function (
    idHashes: Array<SHA256Hash>,
    fn: (IteratorCbParam) => void | Promise<void>,
    options: ObjectGraphIteratorOptions,
    seenHashes: Set<SHA256Hash>
): Promise<void> {
    try {
        const hashesForIdHash: Array<HashAndIdHashAndTimestamp> = await getHashesForIdHashes(
            idHashes,
            options.idObjectsLatestOnly
        );

        // No filtering by "createdAfter" - any object anywhere in the tree could have an ID
        // object link that has objects newer than the timestamp, we have to iterate over the
        // whole graph. The timestamp is only use dto decide whether to call the iterator
        // callback function provided by the caller. What we do here is set a new "createdAt"
        // timestamp: Each version of this ID object link is treated like a new root level
        // object linking a graph underneath, and no linked object can be newer unless it is
        // another ID object link with the possibility of an even newer object.
        for (const {hash, idHash, timestamp}: HashAndIdHashAndTimestamp of hashesForIdHash) {
            // eslint-disable-next-line no-await-in-loop
            await walk(
                {hash, idHash, createdAt: timestamp},
                fn,
                options,
                seenHashes
            );
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * This is an extra function instead of inlining the simple and plain comparison because the
 * possibility of undefined values make the use of a default-value setting function the better
 * option. If either parameter is undefined returns `true`, if both parameters are defined
 * return the result of comparing them.
 * @param {number} [created=Infinity] Upper-limit creation date of a ONE object. This may not be
 * the actual creation date but the one of a parent object, which sets an upper limit on what
 * the creation date of the object could be because linked objects would have to be written
 * before the parent due to linking through hashes (hacking the process by manual hash
 * calculation without writing the object is discouraged and useless too, if you have the object
 * and want to link to it, write it, no use delaying the write). If no value is given we assume
 * `Infinity`, which means the comparison will always return `true`.
 * @param {number} [cutoff=0] The timestamp that divides the timeline in a "before" and "after"
 * part. If set, we only want to iterate over objects created in the "after" part.
 * @returns {boolean}
 */
const isNewerThanCutoff = (created?: number = Infinity, cutoff?: number = 0) => created > cutoff;

/**
 * Internal graph iteration function that takes a lot of purely internal arguments for the recursion
 * @private
 * @param {HashAndIdHashAndTimestamp} objData
 * @param {function(IteratorCbParam)} fn Callback called for each object
 * @param {ObjectGraphIteratorOptions} options
 * @param {Set.<SHA256Hash>} seenHashes Internal parameter to avoid duplicates
 * @returns {Promise.<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using a
 * `StopIterator` error.
 */
const walk = async function (
    {hash, idHash, createdAt}: IteratorObjectData,
    fn: (IteratorCbParam) => void | Promise<void>,
    options: ObjectGraphIteratorOptions,
    seenHashes: Set<SHA256Hash>
): Promise<void> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data. After the initial call there
    // should always be a hash since in the code below we exchange any ID hash links for
    if (hash === undefined) {
        throw new TypeError('"hash" must not be undefined');
    }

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

    const objHashes: Array<[SHA256Hash, ?SHA256Hash]> = [
        ...links.unversionedReferences.map((ref: UnversionedReferenceObj) => [ref.hash, undefined]),
        ...links.versionedReferences.map((ref: VersionedReferenceObj) => [ref.hash, ref.id])
    ];

    // For Flow which does not see that we set a default in the calling function
    const topDown: boolean = options.topDown === true;

    try {
        if (topDown && isNewerThanCutoff(createdAt, options.createdAfter)) {
            fn({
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
                {hash: childHash, idHash: childIdHash, createdAt},
                fn,
                options,
                seenHashes
            );
        }

        if (links.idReferences.length > 0) {
            await walkIdRefs(
                links.idReferences.map((o: IdReferenceObj) => o.id),
                fn,
                options,
                seenHashes
            );
        }

        // Parent after children (bottom up)
        if (!topDown && isNewerThanCutoff(createdAt, options.createdAfter)) {
            await fn({
                hash,
                idHash,
                obj,
                links
            });
        }
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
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
 * @param {HashAndIdHashAndTimestamp} objData
 * @param {function(IteratorCbParam):undefined|Promise.<undefined>} fn
 * Callback function called for each ONE object node. It receives the ONE object and an object
 * with lists of hash links found in the object as arguments. If the callback function returns a
 * promise the iteration waits until the promise resolves before proceeding. Return values are
 * ignored.
 * @param {ObjectGraphIteratorOptions} [options] An optional object with options
 * @returns {Promise.<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using a
 * `StopIterator` error.
 */
module.exports.iterate = async function (
    objData: IteratorObjectData,
    fn: (IteratorCbParam) => void | Promise<void>,
    {
        createdAfter = 0,
        idObjectsLatestOnly = false,
        topDown = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    // The destructuring was only done to set defaults when anything is missing
    const options: ObjectGraphIteratorOptions = {createdAfter, idObjectsLatestOnly, topDown};

    try {
        if (objData.hash === undefined && objData.idHash !== undefined) {
            await walkIdRefs([objData.idHash], fn, options, new Set());
        } else {
            await walk(objData, fn, options, new Set());
        }
    } catch (err) {
        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name === 'StopIterator') {
            return false;
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    return true;
};
