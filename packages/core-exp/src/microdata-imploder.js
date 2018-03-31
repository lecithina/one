// @flow
'use strict';

/* eslint-disable no-await-in-loop */

import type {
    OneObjectTypeNames,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {Void} from './type-checks';
import type {ValueAndPosition} from './microdata-to-object';

/**
 * @global
 * @typedef {Object} ImploderOptions
 * @property {Array.<string>} properties An optional list of property names to implode. If
 * undefined all properties with Reference objects will be included.
 * @property {Array.<OneObjectTypeNames>} types An optional list of ONE object type names of
 * referenced objects to include. If undefined all referenced objects are included.
 * @property {function(SHA256Hash):SHA256Hash} [idReferenceCallback] If undefined ID references
 * are solved by using the latest version
 */
export type ImploderOptions = {|
    properties: Array<string>,
    types: Array<OneObjectTypeNames>,
    idReferenceCallback?: (SHA256Hash) => SHA256Hash
|};

/**
 * Type of the value yielded by the generator function `findAllReferenceHashes` in module
 * {@link module:microdata-imploder|microdata-imploder}.
 * @typedef {Object} StartEndReference
 * @property {number} start
 * @property {number} end
 * @property {string} itemprop
 * @property {(UnversionedReferenceObj|VersionedReferenceObj)} reference
 */
export type StartEndReference = {|
    start: number,
    end: number,
    itemprop: string,
    reference: UnversionedReferenceObj | VersionedReferenceObj
|};

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const MicrodataToObject = require('./microdata-to-object.js');
const StorageBase = require('./system/storage-base.js');
const VersionMapQuery = require('./version-map-query.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isFunction = TypeChecks.isFunction;

// Convenience constant to create only a single Set object when we tell microdata-to-object's
// parseObject() function to expect a "Reference"
const REFERENCE = new Set(['Reference']);

/**
 * Helper function: In a given string of microdata it finds all hashes that are of type "Reference".
 * It parses a ONE object microdata string and for each {@link ReferenceObjUnion|"Reference"
  * object} yields the positions of the first and last character of the Reference object's
 * microdata inside the string as well as the Javascript object representation of the Reference
 * object.
 * @param {string} microdata
 * @param {Set.<string>} [properties]
 * @returns {Generator} Returns a generator that produces a {@link StartEndReference} object for
 * each Reference object it finds, after applying the optional "properties" (inclusive) filter
 */
const findAllReferenceHashes = function* (
    microdata: string,
    properties: Set<string> = new Set()
): Generator<StartEndReference, void, void> {
    // Begins with <span itemprop="propertyName" -- we don't know the property name but we try
    // to match beginning with the very first character we can be sure of, which is a '"' just
    // after the property name.
    const startStr = '" itemscope itemtype="http://gecko.io/Reference">';

    // Character search position within "microdata".
    let position: number = 0;

    // Position is set by string method indexOf() which returns -1 when it does not find the
    // search string, which is our indication that there are no more included ONE microdata
    // objects ahead.
    // noinspection AssignmentResultUsedJS
    while ((position = microdata.indexOf(startStr, position)) > -1) {
        const itempropBegin = microdata.lastIndexOf('"', position - 1);
        const itemprop: string = microdata.substring(itempropBegin + 1, position);

        if (properties.size === 0 || properties.has(itemprop)) {
            position = itempropBegin - 15;  // '<span itemprop='.length

            const referenceObjAndPosition: ValueAndPosition = MicrodataToObject.parseObject(
                microdata,
                REFERENCE,
                position,
                itemprop
            );

            yield {
                start: position,
                end: referenceObjAndPosition.position,
                itemprop,
                reference: referenceObjAndPosition.value
            };

            position = referenceObjAndPosition.position;
        }
    }
};

module.exports.findAllReferenceHashes = findAllReferenceHashes;

/**
 * Takes microdata and returns microdata: Receives a ONE microdata object with (crypto-hash)
 * references to other ONE microdata objects. It gets the referenced ONE microdata objects
 * and replaces the references with the actual objects' microdata. It returns this version of
 * the original ONE microdata object that now includes all referenced objects inside itself.
 * Because it uses RECURSION and the recursion is based on returning microdata while the API for
 * implode() is based on receiving and returning a hash this recursible part is its own function.
 * @param {string} microdata ONE microdata object
 * @param {ImploderOptions} [options] Options to limit the properties and/or types that are imploded
 * @returns {Promise.<string>} Resolves with the imploded ONE microdata object
 */
const implodeMicrodata = async function (
    microdata: string,
    {
        properties = [],
        types = [],
        idReferenceCallback
    }: ImploderOptions = {}
): Promise<string> {
    // Sometimes this is better outside the promise - it depends on if such an error is
    // "development only" or if it can legitimately happen in deployed code. I think the
    // following check should never fail in production.
    if (microdata === undefined) {
        throw new TypeError('No microdata found to run implode()');
    }

    let lastPosition: number = 0;
    let implodedMicrodata: string = '';

    for (const o: StartEndReference of findAllReferenceHashes(microdata, new Set(properties))) {
        let hash: Void<SHA256Hash> = o.reference.hash;

        // ID object link - ID hash, no hash, links to all versions but we can only include one
        if (hash === undefined) {
            if (isFunction(idReferenceCallback)) {
                // $FlowExpectedError - id can be undefined
                hash = idReferenceCallback(o.reference.id);
            } else {
                // $FlowExpectedError - id can be undefined
                ({objHash: hash} = await VersionMapQuery.getNthEntry(o.reference.id));
            }
        }

        // Add everything from the last iteration to the where the currently processed Reference
        // object starts
        implodedMicrodata += microdata.substring(lastPosition, o.start);

        // Recursion: implode the included object itself before including it
        const subObjMicrodata: string = await implodeMicrodata(
            await StorageBase.readUTF8TextFile(hash),
            {properties, types, idReferenceCallback}
        );

        // Add the included object, but it needs a small change: INJECT the "itemprop" attribute
        // of the property with the reference. This changes the opening tag of the included ONE
        // object microdata from
        //   <span itemScope itemType="http://gecko.io/TYPE">...
        // to
        //   <span itemprop="ITEMPROP" itemScope itemType="http://gecko.io/TYPE">...
        implodedMicrodata +=
            subObjMicrodata.substring(0, 5) +  // "<span".length
            ' itemprop="' + o.itemprop + '"' +
            subObjMicrodata.substring(5);

        lastPosition = o.end;
    }

    implodedMicrodata += microdata.substring(lastPosition);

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
 * @param {SHA256Hash} hash SHA-256 hash of a ONE microdata object in storage
 * @param {ImploderOptions} [options] Options to limit the properties and/or types that are imploded
 * @returns {Promise.<string>} Resolves with the imploded ONE object as a microdata string. It will
 * be the same as the input object's microdata if no ONE objects are referenced in that object or if
 * the options filtered out the existing references.
 */
module.exports.implode = async function (
    hash: SHA256Hash,
    options?: ImploderOptions
): Promise<string> {
    try {
        const microdata: string = await StorageBase.readUTF8TextFile(hash);

        // The silly-looking "await" enables the try/catch for the promise
        return await implodeMicrodata(microdata, options);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
