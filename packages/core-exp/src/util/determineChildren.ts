/* eslint-disable no-await-in-loop,jsdoc/require-param-type,jsdoc/require-returns */
import {createError} from '../errors.js';
import {getIdObject} from '../storage-versioned-objects.js';
import {iterateIdObject, iterateObject} from './iterateObjects.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {BLOB, CLOB, OneObjectTypes} from '../recipes.js';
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

    await iterateIdObject(await getIdObject(hash), {
        referenceToBlob(arg) {
            childObjects.set(arg.value, {type: 'blob', hash: arg.value});
        },
        referenceToClob(arg) {
            childObjects.set(arg.value, {type: 'clob', hash: arg.value});
        },
        referenceToId(arg) {
            childObjects.set(arg.value, {type: 'id', hash: arg.value});
        },
        referenceToObj(arg, _obj) {
            childObjects.set(arg.value, {type: 'object', hash: arg.value});
        }
    });

    return [...childObjects.values()];
}

/**
 * Returns a list of all objects that are accessible by a specific user.
 *
 * @param {SHA256Hash} hash
 */
export async function determineChildren(hash: SHA256Hash): Promise<ChildObject[]> {
    const childObjects = new Map<
        SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash,
        ChildObject
    >();

    await iterateObject(await getObject(hash), {
        referenceToBlob(arg) {
            childObjects.set(arg.value, {type: 'blob', hash: arg.value});
        },
        referenceToClob(arg) {
            childObjects.set(arg.value, {type: 'clob', hash: arg.value});
        },
        referenceToId(arg) {
            childObjects.set(arg.value, {type: 'id', hash: arg.value});
        },
        referenceToObj(arg, _obj) {
            childObjects.set(arg.value, {type: 'object', hash: arg.value});
        }
    });

    return [...childObjects.values()];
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
            childObject.type !== 'blob' &&
            childObject.type !== 'clob' &&
            childObject.type !== 'id' &&
            childObject.type !== 'object'
        ) {
            throw createError('TBD-CODE8');
        }
    }

    return childObjects as ChildObject[];
}
