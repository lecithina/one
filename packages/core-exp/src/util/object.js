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

const CryptoHelpers = require('../system/crypto-helpers.js');
const ObjectRecipes = require('../object-recipes.js');
const ObjectToMicrodata = require('../object-to-microdata.js');

const MICRODATA_START = '<span itemscope itemtype="http://gecko.io/';

module.exports.MICRODATA_START = MICRODATA_START;

/**
 * Given a ONE object in JS object notation, this function converts the object to microdata
 * format and then calculates and returns the crypto-hash over that string.
 * @param {OneObjectTypes} obj
 * @param {boolean} [makeIdObject] If set to true only rules marked as ID-object rules are
 * used, so the resulting microdata can be used to calculate an ID hash.
 * @returns {Promise<SHA256Hash>}
 */
module.exports.calculateHashOfObj = function (
    obj: $ReadOnly<OneObjectTypes>,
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
 * @returns {Promise<SHA256Hash>} ID hash of the given versioned ONE object
 */
module.exports.calculateIdHashOfObj = function (
    obj: $ReadOnly<OneVersionedObjectTypes | OneVersionedIdObjectTypes>
): Promise<SHA256Hash> {
    return calculateHashOfObj(obj, true);
};

/**
 * This function extracts the ONE object type name string from the "itemtype" attribute of the
 * span tag surrounding ONE object data in its microdata HTML string representation.
 * @param {string} microdata
 * @returns {OneObjectTypeNames} The type string of the given object
 */
module.exports.getTypeFromMicrodata = function (microdata: string): OneObjectTypeNames {
    // Extracts the TYPE string from the opening span tag:
    // <span itemscope itemtype="http://gecko.io/TYPE">
    const type: string = microdata.slice(
        MICRODATA_START.length,  // from
        microdata.indexOf('">', MICRODATA_START.length)  // to
    );

    if (ObjectRecipes.hasRecipe(type)) {
        // Forced Flow type casting by going through "any"
        return ((type: any): OneObjectTypeNames);
    }

    throw new TypeError(`Detected type "${type}" is not in recipes`);
};

/**
 * These are pure value types, i.e. unlike a reference value pointing to an object guarding just
 * those values is sufficient to protect them from being mutated.
 * @private
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures}
 * @type {Set<string>}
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
    obj: $ReadOnly<T>,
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
