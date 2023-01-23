/* eslint-disable no-await-in-loop */

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module provides a drop-in replacement functionality for iterating an object graph using
 * module `object-graph-iterator`, but instead of actually doing a live graph iteration it uses
 * the access cache file for the given root hash.
 *
 * *Limitation:* Since the access cache was created by module `access-cache` using option
 * `idLinkIteration: ID_LINK_ITERATION.ID_OBJECT` iteration using the cache is naturally limited
 * to the same.
 * @module
 */

import {createCachedMetaDataForObj} from './access-cache';
import type {AccessCacheData} from './access-cache';
import {createError} from './errors';
import {STOP_ITERATOR_ERROR} from './object-graph-iterator';
import type {HashTypes, OneObjectTypeNames} from './recipes';
import {STORAGE} from './storage-base-common';
import {readUTF8TextFile} from './system-nodejs/storage-base';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';

export interface AccessCacheIteratorCbParam {
    type: OneObjectTypeNames | `[ID] ${OneObjectTypeNames} | 'BLOB' | 'CLOB`;
    hash: SHA256Hash<HashTypes> | SHA256IdHash;
    pathLength: number;
    size: number;
    createdAfter: number;
}

export async function iterateGraphUsingAccessCache(
    hash: SHA256Hash,
    cb: (param: AccessCacheIteratorCbParam) => void | Promise<void>,
    topDown: boolean,
    rootCreationTimestamp: number
): Promise<boolean> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data.
    if (hash === undefined) {
        throw createError('ACI-WALK1');
    }

    try {
        // Array of [hash, path-length, type, size] tuples
        const data: AccessCacheData = JSON.parse(await readUTF8TextFile(hash, STORAGE.ACACHE));

        for (
            let i = topDown ? data.length : 0;
            topDown ? i > 0 : i < data.length;
            topDown ? i-- : i++
        ) {
            await cb({
                type: data[i][2],
                hash: data[i][0] as any,
                pathLength: data[i][1],
                size: data[i][3],
                createdAfter: rootCreationTimestamp
            } as AccessCacheIteratorCbParam);
        }
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            await createCachedMetaDataForObj(hash);
            return iterateGraphUsingAccessCache(hash, cb, topDown, rootCreationTimestamp);
        }

        // If the callback function throws this particular error the iterator just stops, but
        // the overall promise status remains a success.
        if (err.name === STOP_ITERATOR_ERROR) {
            return false;
        }

        throw err;
    }

    return true;
}
