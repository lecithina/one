/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Helper functions for (ONE) objects. Most of them are only useful for ONE objects, except for
 * `createReadonlyTrackingObj()` which works for any Javascript object.
 * @module
 */

import {
    AnyObject,
    OneObjectTypes,
    OneIdObjectTypes,
    OneVersionedObjectTypes,
    SHA256Hash
} from '@OneCoreTypes';
import {createError} from '../errors';
import {createCryptoHash} from '../system/crypto-helpers';
import {BINARY} from '../object-recipes';
import {convertObjToMicrodata} from '../object-to-microdata';

/**
 * A string constant containing the string any ONE microdata object would start with.
 * @static
 * @type {'<span itemscope itemtype="http://refin.io/'}
 */
export const MICRODATA_START = '<span itemscope itemtype="http://refin.io/';

// SPECIAL CASE: OneIdObjectTypes are allowed only when explicitly told to create the hash of an
// ID object. That is the only case when we allow an ID object as input. The reason is that there
// may be properties that are required on the actual object but are no ID properties, but when
// calculating an ID hash they should be optional. However, when not calculating an ID hash the
// given object should have all required properties and allowing an ID object would be a mistake.
export function calculateHashOfObj(
    obj: Readonly<OneObjectTypes | OneIdObjectTypes>,
    makeIdObject: true
): Promise<SHA256Hash>;
export function calculateHashOfObj(
    obj: Readonly<OneObjectTypes>,
    makeIdObject?: false
): Promise<SHA256Hash>;

/**
 * Given a ONE object in JS object notation, this function converts the object to microdata
 * format and then calculates and returns the crypto-hash over that string.
 * @static
 * @async
 * @param {OneObjectTypes} obj - A ONE object in Javascript object format (if it was microdata
 * format one could calculate the hash directly). If `makeIdObject` is `true` the given object
 * can also be of type {@link OneIdObjectTypes}.
 * @param {boolean} [makeIdObject] - If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash.
 * @returns {Promise<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash
 */
export function calculateHashOfObj(
    obj: Readonly<OneObjectTypes | OneIdObjectTypes>,
    makeIdObject: boolean = false
): Promise<SHA256Hash> {
    // This function will do the Error throwing for us if the object is not a valid ONE object
    const microdata = convertObjToMicrodata(obj, makeIdObject);
    return createCryptoHash(microdata);
}

/**
 * This function takes a ONE object in Javascript object representation, converts it into an
 * ID object (i.e. it only has fields defined as "ID fields in object-recipes.js for the given
 * type of ONE object), converts that into a microdata string, and then calculates the
 * crypto-hash of that string.
 * @static
 * @async
 * @param {(OneVersionedObjectTypes|OneIdObjectTypes)} obj - A versioned ONE object or an ID
 * object for such an object
 * @returns {Promise<SHA256Hash>} ID hash of the given versioned ONE object
 */
export function calculateIdHashOfObj(
    obj: OneVersionedObjectTypes | OneIdObjectTypes
): Promise<SHA256Hash> {
    return calculateHashOfObj(obj, true);
}

/**
 * This function extracts the ONE object type name string from the "itemtype" attribute of the
 * span tag surrounding ONE object data in its microdata HTML string representation.
 * The function does <i>not</i> check if the type has a known recipe in the current runtime! That
 * is why the return type only is `string` and not the much stronger `OneObjectTypeNames`.
 * @static
 * @param {string} microdata - A ONE microdata object, or the part of it at the beginning. Only
 * the full opening <span> tag up to and including its ">" closing character are needed and used.
 * @returns {(string|'BINARY')} The type string of the given microdata object, or 'BINARY' if the
 * given string does not look like ONE object microdata
 */
export function getTypeFromMicrodata(microdata: string): string | 'BINARY' {
    if (!microdata.startsWith(MICRODATA_START)) {
        return BINARY;
    }

    // Extracts the TYPE string from the opening span tag:
    // <span itemscope itemtype="http://refin.io/TYPE">
    const type = microdata.slice(
        MICRODATA_START.length, // from
        microdata.indexOf('">', MICRODATA_START.length) // to
    );

    // This is not a core responsibility of this function, but if this happens then something is
    // wrong with this microdata and we report it anyway even if it isn't our job.
    if (type === '') {
        throw createError(`No type detected in ${microdata}`);
    }

    return type;
}

/**
 * A Set object containing the strings 'boolean', 'number', 'string', 'symbol'.
 *
 * These are pure value types, i.e. unlike a reference value pointing to an object guarding just
 * those values is sufficient to protect them from being mutated.
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures}
 * @private
 * @typedef {Set<string>} BASIC_TYPES
 */
const BASIC_TYPES = new Set(['boolean', 'number', 'string', 'symbol']);

/**
 * Creates a read-only object tracking the top-level properties of another object. The use case
 * is if you need an object that is read-write in one context but read-only in another. This is
 * not possible, but we can create an object with no setters and with getters that deliver the
 * values of the respective property of the original object, as a real-time and read-only copy
 * of the object.
 * @static
 * @param {object} obj - An object whose top-level enumerable properties will be made available
 * through a new read-only object
 * @param {boolean} [includeMutableReferences=false] - Only the basic types `number`, `boolean` and
 * `string` can be tracked read-only, because objects are reference values. By default we leave
 * them out of the tracking object because we cannot guarantee the read-only status.
 * @returns {object} A read-only object whose top-level properties track the values of the
 * top-level properties of the given object
 */
export function createReadonlyTrackingObj<T extends any>(
    obj: Readonly<T>,
    includeMutableReferences: boolean = false
): Readonly<T> {
    return Object.create(
        Object.prototype,
        Object.keys(obj).reduce(
            (conf, key) => {
                conf[key] = {
                    enumerable: true,
                    configurable: false,
                    get: () => {
                        if (BASIC_TYPES.has(typeof obj[key]) || includeMutableReferences) {
                            return obj[key];
                        }

                        throw createError(
                            `Access to "${key}" denied: Reference to a mutable object`
                        );
                    },
                    set: () => {
                        throw createError(`Write access to "${key}" denied`);
                    }
                };

                return conf;
            },
            {} as AnyObject
        )
    );
}
