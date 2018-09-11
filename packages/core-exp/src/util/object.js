// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    OneObjectTypes,
    OneVersionedIdObjectTypes,
    OneVersionedObjectTypes
} from '../core-types.js';

/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link module:object.findLinkedHashesInObject|`findLinkedHashesInObject`}, the Chum-sync modules using this type list
 * only those links that had to be transferred from the remote instance.
 * @global
 * @typedef {Object} LinkedObjectsList
 * @property {Array.<SHA256Hash>} references Array of Reference objects
 * @property {Array.<SHA256Hash>} idReferences Array of Reference objects
 * @property {Array.<SHA256Hash>} blobs Array of SHA-256 hashes of binary files
 * @property {Array.<SHA256Hash>} clobs Array of SHA-256 hashes of UTF-8 text files
 */
export type LinkedObjectsList = {|
    references: Array<SHA256Hash>,
    idReferences: Array<SHA256Hash>,
    blobs: Array<SHA256Hash>,
    clobs: Array<SHA256Hash>
|};

const CryptoHelpers = require('../system/crypto-helpers.js');
const ObjectToMicrodata = require('../object-to-microdata.js');
const TypeChecks = require('../type-checks.js');

const MICRODATA_START = '<span itemscope itemtype="http://gecko.io/';

module.exports.MICRODATA_START = MICRODATA_START;

/**
 * Given a ONE object in JS object notation, this function converts the object to microdata
 * format and then calculates and returns the crypto-hash over that string.
 * @param {OneObjectTypes} obj
 * @param {boolean} [makeIdObject] If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash.
 * @returns {Promise.<SHA256Hash>}
 */
module.exports.calculateHashOfObj = function (
    obj: OneObjectTypes,
    makeIdObject: boolean = false
): Promise<SHA256Hash> {
    // This function will do the TypeError throwing for us if the object is not a valid ONE object
    const microdata: string = ObjectToMicrodata.convert(obj, makeIdObject);
    return CryptoHelpers.createCryptoHash(microdata);
};

const calculateHashOfObj = module.exports.calculateHashOfObj;

/**
 * This function takes a ONE object in Javascript object representation, converts it into an
 * ID object (i.e. it only has fields defined as "ID fields in object-recipes.js for the given
 * type of ONE object), converts that into a microdata string, and then calculates the
 * crypto-hash of that string.
 * @param {OneVersionedObjectTypes} obj A versioned ONE object
 * @returns {Promise.<SHA256Hash>} ID hash of the given versioned ONE object
 */
module.exports.calculateIdHashOfObj = function (
    obj: OneVersionedObjectTypes | OneVersionedIdObjectTypes
): Promise<SHA256Hash> {
    return calculateHashOfObj(obj, true);
};

/**
 * @param {string} microdata
 * @returns {Promise.<OneObjectTypeNames>} The type string of the given object
 */
module.exports.getTypeFromMicrodata = function (microdata: string): OneObjectTypeNames {
    // Extracts the TYPE string from the opening span tag:
    // <span itemscope itemtype="http://gecko.io/TYPE">
    return TypeChecks.ensureValidObjectTypeName(
        microdata.slice(
            MICRODATA_START.length,  // from
            microdata.indexOf('">', MICRODATA_START.length)  // to
        )
    );
};

/**
 * These are pure value types, i.e. unlike a reference value pointing to an object guarding just
 * those values is sufficient to protect them from being mutated.
 * @private
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures}
 * @type {Set.<string>}
 */
const BASIC_TYPES = new Set(['boolean', 'number', 'string', 'symbol']);

/**
 * Creates a read-only object tracking the top-level properties of another object. The use case
 * is if you need an object that is read-write in one context but read-only in another. This is
 * not possible, but we can create an object with no setters and with getters that deliver the
 * values of the respective property of the original object, as a real-time and read-only copy
 * of the object.
 * @param {Object} obj An object whose top-level enumerable properties will be made available
 * through a new read-only object
 * @param {boolean} [includeMutableReferences=false] Only the basic types `number`, `boolean` and
 * `string` can be tracked read-only, because objects are reference values. By default we leave
 * them out of the tracking object because we cannot guarantee the read-only status.
 * @returns {Object} A read-only object whose top-level properties track the values of the
 * top-level properties of the given object
 */
module.exports.createReadonlyTrackingObj = function <T: Object> (
    obj: T,
    includeMutableReferences?: boolean = false
): $ReadOnly<T> {
    return Object.create(
        null,
        (Object.keys(obj).reduce((conf: Object, key: string) => {
            conf[key] = {
                enumerable: true,
                configurable: false,
                get: () => {
                    if (BASIC_TYPES.has(typeof obj[key]) || includeMutableReferences) {
                        return obj[key];
                    }

                    throw new Error(`Access to "${key}" denied: Reference to a mutable object`);
                },
                set: () => {
                    throw new Error(`Write access to "${key}" denied`);
                }
            };

            return conf;
        }, {}): Object)
    );
};
