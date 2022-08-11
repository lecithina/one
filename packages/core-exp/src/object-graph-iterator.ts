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

export interface IteratorCbParamHash {
    type: 'hash';
    hash: SHA256Hash;
    obj: OneObjectTypes;
    links: LinkedObjectsHashList;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
    createdAtOrBefore?: number;
    size?: number;
}

export interface IteratorCbParamIdHash {
    type: 'id';
    hash: SHA256IdHash;
    obj: OneIdObjectTypes;
    links: LinkedObjectsHashList;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
    createdAtOrBefore?: number;
    size?: number;
}

export interface IteratorCbParamBlob {
    type: 'blob';
    hash: SHA256Hash<BLOB>;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
    createdAtOrBefore?: number;
    size?: number;
}

export interface IteratorCbParamClob {
    type: 'clob';
    hash: SHA256Hash<CLOB>;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
    createdAtOrBefore?: number;
    size?: number;
}

/**
 * The callback function given to the {@link object-graph-iterator.module:ts|object-graph-iterator}
 * to call for each object receives an object of this type as its parameter.
 * @typedef {object} IteratorCbParam
 * @property {('hash'|'id'|'blob'|'clob')} type
 */
export type IteratorCbParam = IteratorCbParamHash | IteratorCbParamIdHash;
// | IteratorCbParamBlob
// | IteratorCbParamClob;

/**
 * This object provides human-readable names for constants used in {@link
 * ObjectGraphIteratorOptions}. The object-graph-iterator has these three options how to treat ID
 * hash links.
 * - It simply does not iterate over them.
 * - It can find the latest version for the ID hash and continue iteration with the object the
 *   hash points to.
 * - It can find _all_ versions for the ID hash and continue iteration with all the object the
 *   hashes points to.
 * - It can iterate over the ID object itself
 * @global
 * @type {{NONE: 0, ALL_VERSIONS: 2, LATEST_VERSION: 1, ID_OBJECT: 3}}
 */
export const ID_LINK_ITERATION = {
    NONE: 0,
    LATEST_VERSION: 1,
    ALL_VERSIONS: 2,
    ID_OBJECT: 3
} as const;

/**
 * @private
 * @type {Set<0 | 1 | 2 | 3>}
 */
const ID_LINK_ITERATION_VALUES = new Set(Object.values(ID_LINK_ITERATION));

/**
 * The options object parameter of the
 * {@link object-graph-iterator.module:ts.iterateGraphFromObject|`iterateGraphFromObject`}
 * function.
 * @typedef {object} ObjectGraphIteratorOptions
 * @property {boolean} [topDown] - Invoke callback for root nodes first, or for leave nodes?
 * @property {(0|1|2)} [idLinkIteration] - How to handle ID hash links: Not at all, iterate to
 * the latest version (hash), iterate over all versions (hashes)
 * @property {number} [rootCreationTimestamp] - If a creation timestamp is known it can be given
 * to the iterator, which will pass it through to the callback function. Any versioned object
 * has a creation timestamp in its version map. The iterator automatically uses those when it
 * iterates over ID references. The timestamp's purpose is **not** to accurately show the
 * creation time of each object, but to set an upper bound: No object in a graph linked by
 * hashes can be newer than the root object. ID-references violate this rule, that is why the
 * iterator gets a new timestamp for each version when it iterates over those. All other
 * objects, those linked by (non-ID) references, use the timestamp of the root(-most) object!
 * **Note:** This parameter should **not** be set when using
 * @property {boolean} [includeFileSize] - If `true` the callback's {@link IteratorCbParam} parameter
 * is going to include the byte includeFileSize of the current node/object. When storage encryption is
 * enabled the includeFileSize will be +-16 bytes of the true value due to random padding of 32 bytes
 * added to the encrypted container.
 * {@link iterateGraphFromAllVersionsOfIdObject} because when iterating over an ID object the
 * iterator automatically uses each version's timestamp.
 */
export interface ObjectGraphIteratorOptions {
    topDown?: boolean;
    idLinkIteration?: typeof ID_LINK_ITERATION[keyof typeof ID_LINK_ITERATION];
    rootCreationTimestamp?: number;
    includeFileSize?: boolean;
}

interface WalkerOptions {
    cb: (param: IteratorCbParam) => void | Promise<void>;
    topDown: boolean;
    idLinkIteration: typeof ID_LINK_ITERATION[keyof typeof ID_LINK_ITERATION];
    rootCreationTimestamp: undefined | number;
    includeFileSize: boolean;
}

/**
 * A `StopIteratorError` is a type of `Error` with a fixed name property string value.
 * You can stop the object graph iteration without the iterator promise rejecting by throwing an
 * Error whose `name` property is "StopIteratorError" from within the callback function. Any
 * other error causes the iterator promise to reject with that error.
 *
 * **Note that this is not a special class**, i.e. you cannot use `instanceof`. The object is
 * created by _decorating_ a given `Error` object. To check for this error check the "`name`"
 * property!
 * @global
 * @typedef {object} StopIteratorError
 * @property {'StopIteratorError'} name - Fixed string 'StopIteratorError'
 * @property {string} message - An error message - but only the name property is important
 */
export interface StopIteratorError extends Error {
    name: 'StopIteratorError';
}

/**
 * A concrete version hash of a versioned object identified by an ID hash, and the timestamp of
 * version map entry creation for that concrete hash.
 * @typedef {object} HashAndIdHashAndTimestamp
 * @property {SHA256Hash} hash
 * @property {SHA256IdHash} idHash
 * @property {number} timestamp
 */
export interface HashAndIdHashAndTimestamp<
    T extends OneVersionedObjectTypes = OneVersionedObjectTypes
> {
    // NOTE: Typescript does NOT check or enforce the two "T" to be equal - usually it is a
    // UNION TYPE and only those unions are equal. The actual name used can be any from the
    // union for either hash. We would have to "infer" a second type param by extracting the "T"
    // from one of the hashes and use the inferred name for the second hash. Now they are the
    // same but this interface becomes too complex.
    hash: SHA256Hash<T>;
    idHash: SHA256IdHash<T>;
    timestamp: number;
}

import {createError} from './errors';
import type {
    BLOB,
    CLOB,
    OneIdObjectTypes,
    OneObjectTypes,
    OneVersionedObjectTypes
} from './recipes';
import {getObject} from './storage-unversioned-objects';
import {getIdObject} from './storage-versioned-objects';
import {fileSize} from './system/storage-base';
import {flat} from './util/function';
import type {LinkedObjectsHashList} from './util/object-find-links';
import {findLinkedHashesInObject} from './util/object-find-links';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {getAllVersionMapEntries, getNthVersionMapEntry} from './version-map-query';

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
export function createStopIteratorError(): StopIteratorError {
    return createError('OGI-ERR', {name: STOP_ITERATOR_ERROR}) as StopIteratorError;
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
 * already have all the data, or you could not calculate the hash of the microdata string).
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
 * @param {SHA256IdHash[]} idHashes
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Returns an object with hash, ID hash
 * and object creation timestamp. There is one hash for one ID hash if `idObjectsLatestOnly ===
 * true`, otherwise there may be many hashes for each ID hash.
 */
async function getLatestHashesForIdHashes(
    idHashes: readonly SHA256IdHash[]
): Promise<HashAndIdHashAndTimestamp[]> {
    // 1:1 mapping per ID Reference (only latest version is used)
    return await Promise.all(
        idHashes.map(async idHash => {
            const entry = await getNthVersionMapEntry(idHash);
            return {
                hash: entry.hash,
                idHash,
                timestamp: entry.timestamp
            };
        })
    );
}

/**
 * See {@link getLatestHashesForIdHashes}
 * @private
 * @param {SHA256IdHash[]} idHashes
 * @returns {Promise<HashAndIdHashAndTimestamp[]>} Returns an object with hash, ID hash
 * and object creation timestamp. There is one hash for one ID hash if `idObjectsLatestOnly ===
 * true`, otherwise there may be many hashes for each ID hash.
 */
async function getAllHashesForIdHashes(
    idHashes: readonly SHA256IdHash[]
): Promise<HashAndIdHashAndTimestamp[]> {
    // 1:n mapping per ID Reference (all versions are used)
    return flat(
        await Promise.all(
            idHashes.map(async idHash => {
                const entries = await getAllVersionMapEntries(idHash);
                return entries.map(entry => ({
                    hash: entry.hash,
                    idHash,
                    timestamp: entry.timestamp
                }));
            })
        )
    );
}

/**
 * Internal graph iteration function that takes a lot of purely internal arguments for the
 * recursion
 * @private
 * @param {(SHA256Hash|SHA256IdHash)} hash
 * @param {boolean} isId - If `true` the hash is an ID hash
 * @param {Array<SHA256Hash|SHA256IdHash>} path
 * @param {ObjectGraphIteratorOptions} options
 * @param {Set<SHA256Hash|SHA256IdHash>} [seenHashes] - Internal parameter to avoid duplicates. It
 * is supposed to be set to a new empty Set at the beginning of the iteration, so when calling
 * this function this should be a new empty Set or undefined. Subsequent recursive iteration
 * passes this Set through so that it is "global" for all iterations.
 * @returns {Promise<boolean>} Returns a promise that resolves when the iteration is over. It
 * resolves with `true` when the iteration completed, i.e. all objects in the graph were
 * visited. It resolves with `false` if the iterator was stopped by the callback using an Error
 * whose name property is `StopIteratorError`.
 */
async function walk(
    hash: SHA256Hash | SHA256IdHash,
    isId: boolean,
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>,
    {cb, idLinkIteration, topDown, rootCreationTimestamp, includeFileSize}: WalkerOptions,
    seenHashes: Set<SHA256Hash | SHA256IdHash> = new Set()
): Promise<void> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data.
    if (hash === undefined) {
        throw createError('OGI-WALK1');
    }

    if (!ID_LINK_ITERATION_VALUES.has(idLinkIteration)) {
        throw createError('OGI-WALK2', {all: ID_LINK_ITERATION_VALUES, val: idLinkIteration});
    }

    // Every node is iterated over only once no matter how often it appears in the graph
    if (seenHashes.has(hash)) {
        return;
    }

    const options = {
        cb,
        topDown,
        idLinkIteration,
        rootCreationTimestamp,
        includeFileSize
    } as const;

    seenHashes.add(hash);

    const obj = isId
        ? await getIdObject(hash as SHA256IdHash)
        : await getObject(hash as SHA256Hash);

    const links = findLinkedHashesInObject(obj);

    const size = includeFileSize ? await fileSize(hash) : undefined;

    // Optimization: Create a copy only once.
    // WARNING: This array could be mutated by the callback if it's called. If we want a
    // guarantee we would have to copy this array. I'm not doing that now to save the memory.
    const newPath = [...path, hash];

    const nodeData = isId
        ? ({
              type: 'id',
              hash: hash as SHA256IdHash,
              obj: obj as OneIdObjectTypes,
              links,
              path,
              createdAtOrBefore: rootCreationTimestamp,
              size
          } as const)
        : ({
              type: 'hash',
              hash: hash as SHA256Hash,
              obj: obj as OneObjectTypes,
              links,
              path,
              createdAtOrBefore: rootCreationTimestamp,
              size
          } as const);

    // Parent before children (top down)
    if (topDown) {
        await cb(nodeData);
    }

    // SEQUENTIAL asynchronous iteration to avoid too many simultaneous operations. This way
    // we follow a single path to a single leaf node to the end before exploring the next path.
    // WARNING: links.references could have been mutated by the callback if it was called. If we
    // want a guarantee we would have to copy this array. I'm not doing that now to save the memory.
    for (const childHash of links.references) {
        // eslint-disable-next-line no-await-in-loop
        await walk(childHash, false, newPath, options, seenHashes);
    }

    if (idLinkIteration === ID_LINK_ITERATION.ID_OBJECT) {
        for (const childHash of links.idReferences) {
            // eslint-disable-next-line no-await-in-loop
            await walk(childHash, true, newPath, options, seenHashes);
        }
    }

    if (
        links.idReferences.length > 0 &&
        (idLinkIteration === ID_LINK_ITERATION.LATEST_VERSION ||
            idLinkIteration === ID_LINK_ITERATION.ALL_VERSIONS)
    ) {
        // ID links need to be resolved into concrete object links before we begin and not just
        // when we iterate over those objects, because the `topDown` callback wants
        // to pass this information on.
        const hashesForIdReferences =
            idLinkIteration === ID_LINK_ITERATION.LATEST_VERSION
                ? await getLatestHashesForIdHashes(links.idReferences)
                : await getAllHashesForIdHashes(links.idReferences);

        for (const {hash: childHash, timestamp} of hashesForIdReferences) {
            // Sequentially - not in parallel
            // eslint-disable-next-line no-await-in-loop
            await walk(
                childHash,
                false,
                newPath,
                // ID reference special: We have a timestamp for the current (sub-graph root-)
                // object, since it can be newer than the "global" root object.
                {
                    cb,
                    topDown,
                    idLinkIteration,
                    rootCreationTimestamp: timestamp,
                    includeFileSize
                },
                seenHashes
            );
        }
    }

    // Parent after children (bottom up)
    if (!topDown) {
        await cb(nodeData);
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
export async function iterateGraphFromObject(
    hash: SHA256Hash,
    cb: (param: IteratorCbParam) => void | Promise<void>,
    {
        idLinkIteration = ID_LINK_ITERATION.NONE,
        topDown = false,
        rootCreationTimestamp,
        includeFileSize = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    try {
        await walk(hash, false, [], {
            cb,
            idLinkIteration,
            topDown,
            rootCreationTimestamp,
            includeFileSize
        });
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
 * @param {SHA256IdHash} idHash - A SHA-256 ID hash of a versioned object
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
export async function iterateGraphFromAllVersionsOfIdObject(
    idHash: SHA256IdHash,
    cb: (param: IteratorCbParam) => void | Promise<void>,
    {
        idLinkIteration = ID_LINK_ITERATION.NONE,
        topDown = false,
        rootCreationTimestamp = 0,
        includeFileSize = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    // The function is called "From All Versions Of ID Object" so the idLinkIteration parameter
    // does not apply for what root objects we start from.
    const hashesForIdReferences = await getAllHashesForIdHashes([idHash]);

    try {
        // IMPORTANT (actually - not sure of it is, we just do it this way: Sequentially -
        // not in parallel, that's why we don't use Promise.all() combined with .map().
        // The sequence of calls to the callback function should be more or less predictable
        // (the more tree-like the graph the easier it is to predict bottom-up or top-down
        // movement). While it would be possible to parallelize walking through the
        // sub-graphs of which the respective versioned object is a root the callback would
        // be called for objects in each sub-graph in more or less random order. By forcing
        // serialization we get a predictable order following the sequence of versions, from
        // oldest to newest.
        for (const {hash: childHash, timestamp} of hashesForIdReferences) {
            if (timestamp > rootCreationTimestamp) {
                // eslint-disable-next-line no-await-in-loop
                await walk(childHash, false, [], {
                    cb,
                    idLinkIteration,
                    topDown,
                    rootCreationTimestamp: timestamp,
                    includeFileSize
                });
            }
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
