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

import {createError} from './errors';
import type {IteratorCbParam, ObjectGraphIteratorOptions} from './object-graph-iterator';
import {
    ID_LINK_ITERATION,
    ID_LINK_ITERATION_VALUES,
    STOP_ITERATOR_ERROR
} from './object-graph-iterator';
import type {HashLinkTypeNames} from './object-to-microdata';
import {HashLinkType} from './object-to-microdata';
import type {BLOB, CLOB, HashTypes} from './recipes';
import {getObject} from './storage-unversioned-objects';
import {getIdObject} from './storage-versioned-objects';
import {fileSize} from './system/storage-base';
import {findLinkedHashesInObject} from './util/object-find-links';
import {createSimpleQueue} from './util/queue';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';

interface IteratorOptions {
    cb: (param: IteratorCbParam) => void | Promise<void>;
    idLinkIteration: (typeof ID_LINK_ITERATION)[keyof typeof ID_LINK_ITERATION];
    rootCreationTimestamp: undefined | number;
    includeFileSize: boolean;
}

interface QItem {
    type: HashLinkTypeNames;
    hash: SHA256Hash<HashTypes> | SHA256IdHash;
    path: Array<SHA256Hash | SHA256IdHash>;
    createdAtOrBefore: number | undefined;
}

async function iterae(
    root: SHA256Hash,
    {cb, idLinkIteration, rootCreationTimestamp, includeFileSize}: IteratorOptions
): Promise<void> {
    // This should only ever be possible at iteration start, but we place it in the recursive
    // function just in case there is anything weird in the data.
    if (root === undefined) {
        throw createError('OGI-WALK1');
    }

    if (!ID_LINK_ITERATION_VALUES.has(idLinkIteration)) {
        throw createError('OGI-WALK2', {all: ID_LINK_ITERATION_VALUES, val: idLinkIteration});
    }

    const visited = new Set<SHA256Hash<HashTypes>>();
    const q = createSimpleQueue<QItem>();

    visited.add(root);
    q.enqueue({
        type: HashLinkType.OBJ,
        hash: root,
        path: [],
        createdAtOrBefore: rootCreationTimestamp
    });

    while (!q.isEmpty()) {
        const {type, hash, path, createdAtOrBefore} = q.dequeue();

        const size = includeFileSize ? await fileSize(hash) : undefined;

        switch (type) {
            case HashLinkType.BLOB: {
                await cb({
                    type,
                    hash: hash as SHA256Hash<BLOB>,
                    path,
                    createdAtOrBefore,
                    size
                } as const);
                break;
            }
            case HashLinkType.CLOB: {
                await cb({
                    type,
                    hash: hash as SHA256Hash<CLOB>,
                    path,
                    createdAtOrBefore,
                    size
                } as const);
                break;
            }
            case HashLinkType.OBJ: {
                const obj = await getObject(hash as SHA256Hash);
                const links = findLinkedHashesInObject(obj);
                await cb({
                    type,
                    hash: hash as SHA256Hash,
                    obj,
                    links,
                    path,
                    createdAtOrBefore,
                    size
                } as const);

                if (idLinkIteration === ID_LINK_ITERATION.ID_OBJECT) {
                    for (const idRef of links.idReferences) {
                        q.enqueue({
                            type: HashLinkType.ID,
                            hash: idRef,
                            path: [...path, hash as SHA256Hash | SHA256IdHash],
                            createdAtOrBefore
                        });
                    }
                }

                for (const ref of links.references) {
                    q.enqueue({
                        type: HashLinkType.OBJ,
                        hash: ref,
                        path: [...path, hash as SHA256Hash | SHA256IdHash],
                        createdAtOrBefore
                    });
                }

                break;
            }
            case HashLinkType.ID: {
                const obj = await getIdObject(hash as SHA256IdHash);
                const links = findLinkedHashesInObject(obj);
                await cb({
                    type,
                    hash: hash as SHA256IdHash,
                    obj,
                    links,
                    path,
                    createdAtOrBefore,
                    size
                } as const);

                if (idLinkIteration === ID_LINK_ITERATION.ID_OBJECT) {
                    for (const idRef of links.idReferences) {
                        q.enqueue({
                            type: HashLinkType.ID,
                            hash: idRef,
                            path: [...path, hash as SHA256Hash | SHA256IdHash],
                            createdAtOrBefore
                        });
                    }
                }

                for (const ref of links.references) {
                    q.enqueue({
                        type: HashLinkType.OBJ,
                        hash: ref,
                        path: [...path, hash as SHA256Hash | SHA256IdHash],
                        createdAtOrBefore
                    });
                }

                break;
            }
        }
    }
}

export async function iterateGraphFromObjectBFS(
    hash: SHA256Hash,
    cb: (param: IteratorCbParam) => void | Promise<void>,
    {
        idLinkIteration = ID_LINK_ITERATION.NONE,
        rootCreationTimestamp,
        includeFileSize = false
    }: ObjectGraphIteratorOptions = {}
): Promise<boolean> {
    try {
        await iterae(hash, {
            cb,
            idLinkIteration,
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
