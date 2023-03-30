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

import type {AccessCacheData} from './access-cache';
import {createCachedMetaDataForObj} from './access-cache';
import {STOP_ITERATOR_ERROR} from './object-graph-bottom-up-iterator';
import type {HashTypes, OneObjectTypeNames, OneVersionedObjectTypeNames} from './recipes';
import {STORAGE} from './storage-base-common';
import {readUTF8TextFile} from './system/storage-base';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';

export interface AccessCacheIteratorCbParam {
    hash: SHA256Hash<HashTypes> | SHA256IdHash;
    type: OneObjectTypeNames | `[ID] ${OneVersionedObjectTypeNames}` | 'BLOB' | 'CLOB';
    distance: number;
    size: number;
    createdAfter: number;
}

export async function iterateGraphUsingAccessCache(
    hash: SHA256Hash,
    cb: (param: AccessCacheIteratorCbParam) => void | Promise<void>,
    rootCreationTimestamp: number
): Promise<boolean> {
    try {
        const data: AccessCacheData = JSON.parse(await readUTF8TextFile(hash, STORAGE.ACACHE));

        for (let i = data.length - 1; i >= 0; i--) {
            await cb({
                hash: data[i][0],
                type: data[i][1],
                distance: data[i][2],
                size: data[i][3],
                createdAfter: rootCreationTimestamp
            } as AccessCacheIteratorCbParam);
        }
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            await createCachedMetaDataForObj(hash);
            return iterateGraphUsingAccessCache(hash, cb, rootCreationTimestamp);
        }

        if (err.name === STOP_ITERATOR_ERROR) {
            return false;
        }

        throw err;
    }

    return true;
}
