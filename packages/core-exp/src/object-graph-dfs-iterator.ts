/* eslint-disable no-await-in-loop */

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {createError} from './errors.js';
import type {
    IteratorCbParam,
    IteratorCbParamBlobType,
    IteratorCbParamClobType,
    IteratorCbParamIdType,
    IteratorCbParamObjType,
    ObjectGraphIteratorOptions
} from './object-graph-bottom-up-iterator.js';
import {
    ID_LINK_ITERATION,
    ID_LINK_ITERATION_VALUES,
    STOP_ITERATOR_ERROR
} from './object-graph-bottom-up-iterator.js';
import {HashLinkType} from './object-to-microdata.js';
import type {BLOB, CLOB, HashTypes} from './recipes.js';
import {getObject} from './storage-unversioned-objects.js';
import {getIdObject} from './storage-versioned-objects.js';
import {fileSize} from './system/storage-base.js';
import {getReverseIterator} from './util/array-reverse-iterator.js';
import {getAllHashesForIdHashes, getLatestHashesForIdHashes} from './util/hashes-from-id.js';
import {findLinkedHashesInIdObject, findLinkedHashesInObject} from './util/object-find-links.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';

interface IteratorOptions {
    cb: (param: IteratorCbParam) => void | Promise<void>;
    idLinkIteration: (typeof ID_LINK_ITERATION)[keyof typeof ID_LINK_ITERATION];
    includeFileSize: boolean;
}

interface StackItemObj {
    type: typeof HashLinkType.OBJ;
    hash: SHA256Hash;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
}

interface StackItemId {
    type: typeof HashLinkType.ID;
    hash: SHA256IdHash;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
}

interface StackItemBlob {
    type: typeof HashLinkType.BLOB;
    hash: SHA256Hash<BLOB>;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
}

interface StackItemClob {
    type: typeof HashLinkType.CLOB;
    hash: SHA256Hash<CLOB>;
    path: ReadonlyArray<SHA256Hash | SHA256IdHash>;
}

type StackItem = StackItemObj | StackItemId | StackItemBlob | StackItemClob;

async function iterate(
    root: SHA256Hash,
    {cb, idLinkIteration, includeFileSize}: IteratorOptions
): Promise<void> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data.
    if (root === undefined) {
        throw createError('OGI-WALK1');
    }

    if (!ID_LINK_ITERATION_VALUES.has(idLinkIteration)) {
        throw createError('OGI-WALK2', {all: ID_LINK_ITERATION_VALUES, val: idLinkIteration});
    }

    const visited = new Set<SHA256Hash<HashTypes> | SHA256IdHash>();
    const stack: StackItem[] = [];

    stack.push({
        type: HashLinkType.OBJ,
        hash: root,
        path: []
    });

    while (stack.length > 0) {
        const {type, hash, path} = stack.pop() as StackItem;

        if (visited.has(hash)) {
            continue;
        }

        visited.add(hash);

        const size = includeFileSize ? await fileSize(hash) : undefined;

        if (type === HashLinkType.BLOB || type === HashLinkType.CLOB) {
            await cb({
                type,
                hash,
                path,
                size
            } as const as IteratorCbParamBlobType | IteratorCbParamClobType);
            continue;
        }

        // Form here: type is one of "obj" or "id"

        let obj;
        let links;

        if (type === HashLinkType.OBJ) {
            const o = await getObject(hash);
            links = findLinkedHashesInObject(o);
            obj = o;
        } else {
            const o = await getIdObject(hash);
            links = findLinkedHashesInIdObject(o);
            obj = o;
        }

        await cb({
            type,
            hash,
            obj,
            links,
            path,
            size
        } as const as IteratorCbParamObjType | IteratorCbParamIdType);

        for (const ref of getReverseIterator(links.clobs)) {
            stack.push({
                type: HashLinkType.CLOB,
                hash: ref,
                path: [...path, hash]
            });
        }

        for (const ref of getReverseIterator(links.blobs)) {
            stack.push({
                type: HashLinkType.BLOB,
                hash: ref,
                path: [...path, hash]
            });
        }

        if (idLinkIteration === ID_LINK_ITERATION.ID_OBJECT) {
            for (const idRef of getReverseIterator(links.idReferences)) {
                stack.push({
                    type: HashLinkType.ID,
                    hash: idRef,
                    path: [...path, hash]
                });
            }
        } else if (idLinkIteration === ID_LINK_ITERATION.LATEST_VERSION) {
            const hashesForIdReferences = await getLatestHashesForIdHashes(links.idReferences);

            for (const {hash: childHash} of getReverseIterator(hashesForIdReferences)) {
                stack.push({
                    type: HashLinkType.OBJ,
                    hash: childHash,
                    path: [...path, hash]
                });
            }
        } else if (idLinkIteration === ID_LINK_ITERATION.ALL_VERSIONS) {
            const hashesForIdReferences = await getAllHashesForIdHashes(links.idReferences);

            for (const {hash: childHash} of getReverseIterator(hashesForIdReferences)) {
                stack.push({
                    type: HashLinkType.OBJ,
                    hash: childHash,
                    path: [...path, hash]
                });
            }
        }

        for (const ref of getReverseIterator(links.references)) {
            stack.push({
                type: HashLinkType.OBJ,
                hash: ref,
                path: [...path, hash]
            });
        }
    }
}

export async function iterateGraphFromObjectDFS(
    hash: SHA256Hash,
    cb: (param: IteratorCbParam) => void | Promise<void>,
    {
        idLinkIteration = ID_LINK_ITERATION.ID_OBJECT,
        includeFileSize = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    try {
        await iterate(hash, {
            cb,
            idLinkIteration,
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
