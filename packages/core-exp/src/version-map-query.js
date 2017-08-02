// @flow
'use strict';

/**
 * ```html
 * <span itemscope itemtype="http://gecko.io/VersionMap">
 * planHash,objectHash;planHash,objectHash;planHash,objectHash
 * !!!NO ENDING TAG </span>!!!
 * ```
 *
 * System-internal version maps for versioned objects are of type "VersionMap" and don't have
 * any metadata, just key/value pairs.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');

/**
 * Version maps start with these 54 characters:
 *
 * <span itemscope itemtype="http://gecko.io/VersionMap">
 *
 * They have no ending </span> or any other HTML tag.
 *
 * @type {54}
 */
const VERSION_DATA_START: number = 54;

/**
 * @private
 * @param {SHA256Hash} hash
 * @param {string} mapData
 * @throws {TypeError} Throws a TypeError if the given string does not start with a ONE
 * VersionMap object preamble
 */
const throwIfNotVersionMap = (hash: SHA256Hash, mapData: string): void => {
    if (!mapData.startsWith('<span itemscope itemtype="http://gecko.io/VersionMap">')) {
        throw new TypeError(`File ${hash} is not a ONE VersionMap object`);
    }
};

/**
 * Instead of searching through the map from the start this function simply returns whatever the
 * value(s) of the very last key is (are). The function performs a string search of the
 * microdata and does not convert the entire map to a Javascript object. This function only works
 * wih 1:1 maps (each key has exactly one value).
 * @param {SHA256Hash} hash The hash and file name of the map to be loaded
 * @returns {Promise.<*>} Returns the last value stored in the map regardless of the key. The
 * value is converted to the type stored in the map's `valueJsType` property.
 */
module.exports.getMostCurrentObjHash = async function (hash: SHA256Hash): Promise<*> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    throwIfNotVersionMap(hash, mapData);

    const objHash: SHA256Hash = mapData.substr(-64);

    if (StorageBaseCommon.CRYPTO_HASH_RE.test(objHash)) {
        return objHash;
    } else {
        throw new Error(
            `Error in version map ${hash}\nDid not end up with a valid hash as expected`
        );
    }
};

/**
 * The function performs a string search of the microdata and does not convert the entire map to
 * a Javascript object. It only works wih 1:1 maps (each key has exactly one value).
 * @param {SHA256Hash} hash The hash and file name of the map to be loaded
 * @param {number} index The integer index (0, 1,...) in the version map from which the object
 * hash should be returned
 * @returns {Promise.<SHA256Hash >} Returns the SHA-256 object hash stored for the given Plan
 * hash, or undefined.
 */
module.exports.getNthObjHash = async function (
    hash: SHA256Hash,
    index: number
): Promise<SHA256Hash> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    throwIfNotVersionMap(hash, mapData);

    // Each entry is "hash,hash;" where each SHA-256 hash is 64 (hexadecimal) characters
    // Total: 64 + 1 + 64 + 1 = 130 characters per entry
    // Skip the microdata in the first line and after finding the entry skip the Plan hash and
    // the ',' separating Plan and object hash (64 + 1 characters)
    const objHash: SHA256Hash = mapData.substr(VERSION_DATA_START + (130 * index) + 65, 64);

    if (StorageBaseCommon.CRYPTO_HASH_RE.test(objHash)) {
        return objHash;
    } else {
        throw new Error(
            `Error in version map ${hash}\nDid not end up with a valid hash as expected`
        );
    }
};

/**
 * Reads the version map with the given hash
 * @param {SHA256Hash} hash The hash and file name of the map to be loaded
 * @returns {Promise.<Array.<Array>>} Returns an array of [key,value] pairs
 */
module.exports.allEntries = async function (
    hash: SHA256Hash
): Promise<Array<[SHA256Hash, SHA256Hash]>> {
    let mapData: string;

    try {
        mapData = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    throwIfNotVersionMap(hash, mapData);

    return mapData
    .substr(VERSION_DATA_START)
    .split(';')
    .map((line: string) => {
        const planHash: SHA256Hash = line.substr(0, 64);
        const objHash: SHA256Hash = line.substr(-64);

        if (StorageBaseCommon.CRYPTO_HASH_RE.test(planHash) &&
            StorageBaseCommon.CRYPTO_HASH_RE.test(objHash)
        ) {
            return [planHash, objHash];
        } else {
            throw new Error(
                `Error in version map ${hash}\nDid not end up with a valid hash as expected`
            );
        }
    });
};
