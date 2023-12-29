/* eslint-disable no-await-in-loop,jsdoc/require-param-type,jsdoc/require-returns */
import {isAccessibleBy, isIdAccessibleBy} from '../accessManager.js';
import {createError} from '../errors.js';
import {getIdObject} from '../storage-versioned-objects.js';
import type {StdArgs} from './iterateObjects.js';
import {iterateIdObjects, iterateObjects} from './iterateObjects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {BLOB, CLOB, OneObjectTypes, Person} from '../recipes.js';
import {getObject} from '../storage-unversioned-objects.js';

export interface Blob {
    type: 'blob';
    hash: SHA256Hash<BLOB>;
}

export interface Clob {
    type: 'clob';
    hash: SHA256Hash<CLOB>;
}

export interface IdObject {
    type: 'id';
    hash: SHA256IdHash;
}

export interface PlainObject {
    type: 'object';
    hash: SHA256Hash;
}

export type ChildObject = Blob | Clob | IdObject | PlainObject;

/**
 * Returns a list of all objects that are accessible by a specific user.
 *
 * @param hash
 */
export async function determineChildrenForIdObject(hash: SHA256IdHash): Promise<ChildObject[]> {
    const childObjects = new Map<
        SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash,
        ChildObject
    >();

    await iterateIdObjects([await getIdObject(hash)], {
        referenceToBlob(args: StdArgs<Array<SHA256Hash<BLOB>>>) {
            childObjects.set(args.values[0], {
                type: 'blob',
                hash: args.values[0]
            });
        },
        referenceToClob(args: StdArgs<Array<SHA256Hash<CLOB>>>) {
            childObjects.set(args.values[0], {
                type: 'clob',
                hash: args.values[0]
            });
        },
        referenceToId(args: StdArgs<SHA256IdHash[]>) {
            childObjects.set(args.values[0], {
                type: 'id',
                hash: args.values[0]
            });
        },
        referenceToObj(args: StdArgs<SHA256Hash[]>, _objs: OneObjectTypes[]) {
            childObjects.set(args.values[0], {
                type: 'object',
                hash: args.values[0]
            });
        }
    });

    return [...childObjects.values()].reverse();
}

/**
 * Returns a list of all objects that are accessible by a specific user.
 *
 * @param person
 * @param hash
 */
export async function determineChildren(hash: SHA256Hash): Promise<ChildObject[]> {
    const childObjects = new Map<
        SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash,
        ChildObject
    >();

    await iterateObjects([await getObject(hash)], {
        referenceToBlob(args: StdArgs<Array<SHA256Hash<BLOB>>>) {
            childObjects.set(args.values[0], {
                type: 'blob',
                hash: args.values[0]
            });
        },
        referenceToClob(args: StdArgs<Array<SHA256Hash<CLOB>>>) {
            childObjects.set(args.values[0], {
                type: 'clob',
                hash: args.values[0]
            });
        },
        referenceToId(args: StdArgs<SHA256IdHash[]>) {
            childObjects.set(args.values[0], {
                type: 'id',
                hash: args.values[0]
            });
        },
        referenceToObj(args: StdArgs<SHA256Hash[]>, _objs: OneObjectTypes[]) {
            childObjects.set(args.values[0], {
                type: 'object',
                hash: args.values[0]
            });
        }
    });

    return [...childObjects.values()].reverse();
}

export function parseChildren(data: unknown): ChildObject[] {
    if (typeof data !== 'string') {
        throw createError('CIRF-AOER1'); // TODO change error
    }

    const childObjects = JSON.parse(data);

    if (!Array.isArray(childObjects)) {
        throw createError('TBD-CODE1');
    }

    for (const childObject of childObjects) {
        if (
            childObject.type !== 'blob' ||
            childObject.type !== 'clob' ||
            childObject.type !== 'id' ||
            childObject.type !== 'object'
        ) {
            throw createError('TBD-CODE8');
        }
    }

    return childObjects as ChildObject[];
}
