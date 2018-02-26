// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';

const StorageBase = require('./system/storage-base.js');

const ensureHash = require('./type-checks.js').ensureHash;

/**
 * Helper function: In a given string of microdata it finds all hashes that are of type "Reference".
 * @param {string} microdata
 * @returns {SHA256Hash[]} Array of hashes
 */
const findAllReferenceHashes = function (microdata: string): Array<SHA256Hash> {
    // Between startStr and endStr is a crypto-hash. The string excludes the beginning
    // <span itemprop="[NAME]" because the name is not fixed (obviously) and it is not necessary
    // for matching - this is not a check of validity of the microdata, which is checked by the
    // microdata-to-object.js only. Note: having this inside the function vs. outside balances
    // two extremely minor issues of memory vs. speed of variable access.
    const startStr = ' itemscope itemtype="http://gecko.io/Reference"><a itemprop="hash" href="';
    const startStrLen = startStr.length + 66;  // + {hash}"> = 64 + 2
    const endStr = '</a></span>';

    // Collect all hashes of included ONE microdata references
    const hashes: SHA256Hash[] = [];

    // Character search position within "microdata".
    let position: number = 0;

    // Position is set by string method indexOf() which returns -1 when it does not find the
    // search string, which is our indication that there are no more included ONE microdata
    // objects ahead.
    while (position > -1) {
        // Forward the position to the startStr - this is -1 if it is not found, which also is
        // the signal to leave the loop, so the next step of advancing the position even further
        // cannot be done here.
        position = microdata.indexOf(startStr, position);

        if (position > -1) {
            // Shift the position to the end of startStr, because this is how far we have
            // searched the string. For flexibility I don't make assumptions about the length of
            // the crypto hash string.
            position += startStrLen;

            const value: string = microdata.substring(
                position,  // from
                microdata.indexOf(endStr, position)  // to
            );

            hashes.push(
                // Throws an error if this is not a SHA-256 hex string
                ensureHash(value)
            );
        }
    }

    return hashes;
};

/**
 * Takes microdata and returns microdata: Receives a ONE microdata object with (crypto-hash)
 * references to other ONE microdata objects. It gets the referenced ONE microdata objects
 * and replaces the references with the actual objects' microdata. It returns this version of
 * the original ONE microdata object that now includes all referenced objects inside itself.
 * Because it uses RECURSION and the recursion is based on returning microdata while the API for
 * implode() is based on receiving and returning a hash this recursible part is its own function.
 * @param {string} microdata ONE microdata object
 * @returns {Promise.<string>} Resolves with the imploded ONE microdata object
 */
const implodeMicrodata = async function (microdata: string): Promise<string> {
    // Sometimes this is better outside the promise - it depends on if such an error is
    // "development only" or if it can legitimately happen in deployed code. I think the
    // following check should never fail in production.
    if (microdata === undefined) {
        throw new TypeError('No microdata found to run implode()');
    }

    // Search for all occurrences (without whitespace!) of
    //   <span itemprop="to" itemscope itemtype="http://gecko.io/Reference">
    //       <span itemprop="hash">CRYPTO-HASH</span>
    //   </span>
    // Then load the ONE microdata objects for theses hashes, and then replace the references
    // with the microdata they reference.

    const hashes: SHA256Hash[] = findAllReferenceHashes(microdata);

    // TODO: Reference objects have changed and are of variable length now
    const matches: string[] = hashes.map((hash: SHA256Hash): string => [
        // NOTE: The match string starts _after_ <span itemprop="..."
        'itemscope itemtype="http://gecko.io/Reference">',
        `<a itemprop="hash" href="${hash}">${hash}</a>`,
        '</span>'
    ].join(''));

    // Retrieve the ONE microdata objects for all hashes in parallel. The result is an array of
    // all microdata objects in the same order as the hashes (this is guaranteed).
    let microdataArray: string[];
    let microdataArrayImploded: string[];

    try {
        microdataArray = await Promise.all(
            hashes.map((hash: SHA256Hash): Promise<string> => StorageBase.readUTF8TextFile(hash))
        );

        // Recursion
        microdataArrayImploded = await Promise.all(
            microdataArray.map((str: string) => implodeMicrodata(str))
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    let implodedMicrodata: string = microdata;

    // Repeatedly replace each reference - minus its start string of
    // <span itemprop="[SOME NAME]" - by the ONE microdata object that it references.
    microdataArrayImploded.forEach((item: string, index: number): void => {
        implodedMicrodata = implodedMicrodata.replace(
            // The match string begins _after_ <span itemprop="..."
            matches[index],
            // ...and the replacement string has the start of the span tag removed, so
            // that the <span itemprop="..." remain in place. Otherwise it would be
            // deleted, or we would have to jump through hoops to insert the itemprop
            // and its value into the replacement string.
            microdataArray[index].substring('<span '.length)
        );
    });

    // If there were no references in the microdata the original string is returned.
    return implodedMicrodata;
};

/**
 * Takes a hash of a real object (i.e. not an ID-object!) and returns a string: Reads a ONE
 * microdata file identified by its crypto-hash and then calls implode(). It writes the
 * resulting ONE microdata object to storage and return just its crypto-hash.
 * The imploded object is not written to storage! It would become the latest version of the
 * object before implosion (same Object-ID, so it would just add a new entry Object map).
 * Imploded microdata is not meant to be stored but for whatever processing and external
 * communication an app wants to perform.
 * @param {SHA256Hash} hash A crypto-hash of a ONE microdata file
 * @returns {Promise.<string>} Resolves with the imploded ONE microdata object. It will be the
 * same as the input object's microdata, if no ONE objects are referenced in that object.
 */
exports.implode = async function (hash: SHA256Hash): Promise<string> {
    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);

        // The silly-looking "await" enables the try/catch for the promise
        return await implodeMicrodata(microdata);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
