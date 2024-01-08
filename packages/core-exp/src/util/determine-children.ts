/* eslint-disable no-await-in-loop,jsdoc/require-param-type,jsdoc/require-returns */
import {createError} from '../errors.js';
import {getIdObject} from '../storage-versioned-objects.js';
import {iterateIdObject, iterateObject} from './iterate-object.js';
import {isHash} from './type-checks.js';
import type {SHA256Hash, SHA256IdHash} from './type-checks.js';
import type {BLOB, CLOB, OneIdObjectTypes, OneObjectTypes} from '../recipes.js';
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
 * Compute a list of children of the passed object / hash.
 *
 * The list is sorted in such a way that all the dependencies of a child are behind the child.
 *
 * @param {SHA256Hash} hashOrObj - Hash or object to iterate. This object will not be part of
 *                                 the output list.
 * @param {boolean} iterateChildObjects - If true also descend into child ONE objects
 *                                        (referenceToObj, referenceToId)
 */
export async function determineChildren(
    hashOrObj: SHA256Hash | OneObjectTypes,
    iterateChildObjects = true
): Promise<ChildObject[]> {
    const childObjects = new Map<
        SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash,
        ChildObject
    >();

    const obj = typeof hashOrObj === 'string' ? await getObject(hashOrObj) : hashOrObj;

    await iterateObject(
        obj,
        {
            referenceToBlob(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'blob', hash: arg.value});
            },
            referenceToClob(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'clob', hash: arg.value});
            },
            referenceToId(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'id', hash: arg.value});
            },
            referenceToObj(arg, _obj) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'object', hash: arg.value});
            }
        },
        {iterateChildObjects}
    );

    return [...childObjects.values()];
}

/**
 * Compute a list of children of the passed id-object / id-hash.
 *
 * @param {SHA256IdHash | OneIdObjectTypes} idHashOrObj
 * @param {boolean} iterateChildObjects
 */
export async function determineChildrenForIdObject(
    idHashOrObj: SHA256IdHash | OneIdObjectTypes,
    iterateChildObjects = true
): Promise<ChildObject[]> {
    const childObjects = new Map<
        SHA256Hash<BLOB | CLOB | OneObjectTypes> | SHA256IdHash,
        ChildObject
    >();

    const idObj = typeof idHashOrObj === 'string' ? await getIdObject(idHashOrObj) : idHashOrObj;

    await iterateIdObject(
        idObj,
        {
            referenceToBlob(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'blob', hash: arg.value});
            },
            referenceToClob(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'clob', hash: arg.value});
            },
            referenceToId(arg) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'id', hash: arg.value});
            },
            referenceToObj(arg, _obj) {
                childObjects.delete(arg.value);
                childObjects.set(arg.value, {type: 'object', hash: arg.value});
            }
        },
        {iterateChildObjects}
    );

    return [...childObjects.values()];
}

/**
 * Parse and validate a JSON serialized ChildObject array.
 *
 * @param {unknown} data - string with JSON array of ChildObjects
 * @returns {ChildObject[]}
 */
export function parseChildren(data: unknown): ChildObject[] {
    if (typeof data !== 'string') {
        throw createError('DC-PC1', {data});
    }

    const childObjects = JSON.parse(data);

    if (!Array.isArray(childObjects)) {
        throw createError('DC-PC2', {data: childObjects});
    }

    for (const childObject of childObjects) {
        if (
            childObject.type !== 'blob' &&
            childObject.type !== 'clob' &&
            childObject.type !== 'id' &&
            childObject.type !== 'object'
        ) {
            throw createError('DC-PC3', {type: childObject.type});
        }

        if (!isHash(childObject.hash)) {
            throw createError('DC-PC4', {hash: childObject.hash});
        }
    }

    return childObjects as ChildObject[];
}
