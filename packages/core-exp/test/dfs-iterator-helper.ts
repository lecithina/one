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

import {createError} from '../lib/errors.js';
import {HashLinkType} from '../lib/object-to-microdata.js';
import type {BLOB, CLOB, HashTypes, OneIdObjectTypes, OneObjectTypes} from '../lib/recipes.js';
import type {HashAndIdHashAndTimestamp} from '../lib/reverse-map-query.js';
import {getObject} from '../lib/storage-unversioned-objects.js';
import {getIdObject} from '../lib/storage-versioned-objects.js';
import {fileSize} from '../lib/system/storage-base.js';
import {getReverseIterator} from '../lib/util/array-reverse-iterator.js';
import {flat} from '../lib/util/function.js';
import {
    findLinkedHashesInIdObject,
    findLinkedHashesInObject,
    type LinkedObjectsHashList
} from '../lib/util/object-find-links.js';
import type {SHA256Hash, SHA256IdHash} from '../lib/util/type-checks.js';
import {getAllVersionMapEntries, getNthVersionMapEntry} from '../lib/version-map-query.js';

interface IteratorCbParamObjType {
    type: typeof HashLinkType.OBJ;
    hash: SHA256Hash;
    obj: OneObjectTypes;
    links: LinkedObjectsHashList;
    path: ReadonlyArray<SHA256Hash<HashTypes> | SHA256IdHash>;
    size: number | undefined;
}

interface IteratorCbParamIdType {
    type: typeof HashLinkType.ID;
    hash: SHA256IdHash;
    obj: OneIdObjectTypes;
    links: LinkedObjectsHashList;
    path: ReadonlyArray<SHA256Hash<HashTypes> | SHA256IdHash>;
    size: number | undefined;
}

interface IteratorCbParamBlobType {
    type: typeof HashLinkType.BLOB;
    hash: SHA256Hash<BLOB>;
    path: ReadonlyArray<SHA256Hash<HashTypes> | SHA256IdHash>;
    size: number | undefined;
}

interface IteratorCbParamClobType {
    type: typeof HashLinkType.CLOB;
    hash: SHA256Hash<CLOB>;
    path: ReadonlyArray<SHA256Hash<HashTypes> | SHA256IdHash>;
    size: number | undefined;
}

type IteratorCbParam =
    | IteratorCbParamObjType
    | IteratorCbParamIdType
    | IteratorCbParamBlobType
    | IteratorCbParamClobType;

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

interface ObjectGraphIteratorOptions {
    idLinkIteration?: (typeof ID_LINK_ITERATION)[keyof typeof ID_LINK_ITERATION];
    includeFileSize?: boolean;
}

type StackItem = StackItemObj | StackItemId | StackItemBlob | StackItemClob;

const STOP_ITERATOR_ERROR = 'StopIteratorError';

const ID_LINK_ITERATION = {
    ID_OBJECT: 0,
    LATEST_VERSION: 1,
    ALL_VERSIONS: 2,
    NONE: 3
} as const;

const ID_LINK_ITERATION_VALUES = new Set(Object.values(ID_LINK_ITERATION));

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
