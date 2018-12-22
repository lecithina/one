// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import type {ReferenceObj, ReferenceToIdObj} from './core-types.js';
import type {ValueAndPosition} from './microdata-to-object.js';
import type {Void} from './util/type-checks.js';
import type {ArrayValueMap} from './util/function.js';

/**
 * Type of the values returned by module {@link module:microdata-imploder|microdata-imploder's}
 * `findAllReferenceHashes` function.
 * @typedef {Object} ImploderSectionWithReference
 * @property {number} start
 * @property {number} end
 * @property {ReferenceObj} reference
 */
type ImploderSectionWithReference = {|
    start: number,
    end: number,
    reference: ReferenceObj | ReferenceToIdObj
|};

/**
 * Follow-up type after {@link ImploderSectionWithReference} sections have been processed and
 * the respective referenced objects loaded
 * @typedef {Object} ImploderSectionWithMicrodata
 * @property {number} start
 * @property {number} end
 * @property {string} microdata
 */
type ImploderSectionWithMicrodata = {|
    start: number,
    end: number,
    microdata: string
|};

import {ORDERED_BY} from './core-types.js';
import {createArrayValueMap} from './util/function.js';
import {parseHeader, parseInnerObject} from './microdata-to-object.js';
import {MICRODATA_START} from './util/object.js';
import {getRecipe} from './object-recipes.js';
import {maybeSortAndCreateString} from './object-to-microdata.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {isString} from './util/type-checks.js';
import {getNthEntry} from './version-map-query.js';

/**
 * Convenience constant to create only a single Set object when we tell microdata-to-object's
 * parseObject() function to expect a "Reference"
 * @private
 * @type {Set<'Reference','ReferenceToId'>}
 */
const REFERENCE = new Set(['Reference', 'ReferenceToId']);

/**
 * Begins with <span itemprop="propertyName" -- we don't know the property name but we try
 * to match beginning with the very first character we can be sure of, which is a '"' just
 * after the property name. This matches both types "Reference" and "ReferenceToId" but needs
 * extra code to ensure it is one of those two (an app could have defined types that too start
 * with "Reference...").
 * @private
 * @type {'" itemscope itemtype="http://refin.io/Reference'}
 */
const SEARCH_STR: string = '" itemscope itemtype="http://refin.io/Reference';

/**
 * @private
 * @type {47}
 */
const SEARCH_STR_LENGTH: number = SEARCH_STR.length;

/**
 * In a given string of microdata it finds all hashes that are of type "Reference". It parses a
 * ONE object microdata string and for each {@link ReferenceObj|"Reference" object} yields
 * the positions of the first and last character of the Reference object's microdata inside the
 * string as well as the Javascript object representation of the Reference object.
 * @static
 * @param {string} microdata
 * @returns {Map<string, Array<ImploderSectionWithReference>>} Returns a Map with "itemprop"
 * strings as key and arrays of {@link ImploderSectionWithReference} objects as values - one for
 * each Reference object it finds after applying the optional "properties" (inclusive) filter
 */
export function findAllReferenceHashes (
    microdata: string
): ArrayValueMap<string, ImploderSectionWithReference> {
    const returns: ArrayValueMap<string, ImploderSectionWithReference> = createArrayValueMap();

    // Character search position within "microdata".
    let position: number = 0;

    // When indexOf() does not find the search string it is our indication that there are no
    // more included ONE microdata objects ahead.
    // noinspection AssignmentResultUsedJS
    while ((position = microdata.indexOf(SEARCH_STR, position)) > -1) {
        // Since we can only match for the beginning of the type name being "Reference" we have
        // to make sure that the type string indeed either is "Reference" or "ReferenceToId",
        // since we want to find both references to concrete objects as well as references to ID
        // objects.
        const endOfMatchedString: number = position + SEARCH_STR_LENGTH;

        // The type string must be "Reference" or "ReferenceToId". "Reference" already is part
        // of the search string.
        if (
            microdata.substr(endOfMatchedString, 2) !== '">' &&
            microdata.substr(endOfMatchedString, 6) !== 'ToId">'
        ) {
            // Not a reference. This cannot happen with core ONE types, but any app could
            // register a type that starts with "Reference...".
            continue;
        }

        // The search string includes the closing quotation mark of the itemprop attribute.
        // Going to the next one further left gets us to the start of the itemprop string.
        const itempropBegin = microdata.lastIndexOf('"', position - 1);
        const itemprop: string = microdata.substring(itempropBegin + 1, position);

        const parsed: ValueAndPosition<Void<ReferenceObj | ReferenceToIdObj>> = parseInnerObject(
            microdata,
            REFERENCE,
            itempropBegin - 15,  // '<span itemprop='.length
            itemprop
        );

        if (parsed.value === undefined) {
            throw new Error(
                `Parsing of included object at itemprop "${itemprop}" (${itempropBegin - 15}) failed`
            );
        }

        // New position: End of this Reference object
        position = parsed.position;

        returns.add(
            itemprop,
            {
                start: itempropBegin - 15,
                end: position,
                reference: parsed.value
            }
        );
    }

    return returns;
}

/**
 * References to ID objects need to be resolved into a concrete version of the object. If the
 * caller does not specify their own ID reference resolution callback we use this function and
 * get the hash of the latest version of the object.
 * @private
 * @param {SHA256Hash} idHash
 * @returns {Promise<SHA256Hash>}
 */
async function defaultReferenceToIdCallback (idHash: SHA256Hash): Promise<SHA256Hash> {
    try {
        const {hash} = await getNthEntry(idHash);
        return hash;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}

/**
 * Creates an asynchronous  function that given an `itemprop` string and a Reference object
 * loads the referenced object's microdata and inserts the itemprop string in the surrounding
 * top-level span tag in preparation of insertion of this object to take the place of the
 * reference object in the parent object.
 * @private
 * @param {Function(SHA256Hash):SHA256Hash} idReferenceCallback
 * @returns {function(string,ReferenceObj):Promise<null|string>}
 */
const createGetFile = (
    idReferenceCallback: (SHA256Hash) => SHA256Hash | Promise<SHA256Hash>
) => async (
    itemprop: string,
    reference: $ReadOnly<ReferenceObj | ReferenceToIdObj>
): Promise<string> => {
    // If it is an ID reference one concrete version has to be chosen
    const hash: SHA256Hash = reference.idHash === undefined ?
        reference.hash :
        await idReferenceCallback(reference.idHash);

    let microdata: string = await readUTF8TextFile(hash);

    // Recursion: implode the included object itself before including it
    microdata = await implodeMicrodata(microdata, idReferenceCallback);

    // INJECT the "itemprop" and also attribute(s) with the Reference hash
    // attribute of the property with the reference. This changes the opening tag of
    // the included ONE object microdata from
    //   <span itemscope itemType="http://refin.io/TYPE">...
    // to
    //   <span itemprop="ITEMPROP" data-hash="..." itemScope itemType="http://refin.io/TYPE">...
    return microdata.substring(0, 5) +
        ` itemprop="${itemprop}"` +
        ` data-hash="${hash}"` +
        (reference.idHash === undefined ? '' : ` data-id-hash="${reference.idHash}"`) +
        microdata.substring(5);
};

/**
 * Creates an asynchronous  function to map an included Reference object to the referenced object's
 * microdata string
 * @private
 * @param {string} objType
 * @param {string} microdata
 * @param {function(string,ReferenceObj):Promise<string>} getFile
 * @returns {function(string,Array<ImploderSectionWithReference>):ImploderSectionWithMicrodata}
 */
const createMapFn = (
    objType: string,
    microdata: string,
    getFile: (string, ReferenceObj | ReferenceToIdObj) => Promise<string>
) => async (
    itemprop: string,
    values: $ReadOnlyArray<ImploderSectionWithReference>
): Promise<ImploderSectionWithMicrodata> => {
    const rule = getRecipe(objType).rule.find(
        rule => rule.itemprop === itemprop
    );

    if (rule === undefined) {
        throw new Error(`No rule for "${itemprop}" found in recipe for "${objType}"`);
    }

    return {
        start: values[0].start,
        end: values[values.length - 1].end,
        microdata: maybeSortAndCreateString(
            await Promise.all(
                values.map((v: ImploderSectionWithReference) => getFile(itemprop, v.reference))
            ),
            rule.list !== ORDERED_BY.APP
        )
    };
};

/**
 * Takes microdata and returns microdata: Receives a ONE microdata object with (crypto-hash)
 * references to other ONE microdata objects. It gets the referenced ONE microdata objects
 * and replaces the references with the actual objects' microdata. It returns this version of
 * the original ONE microdata object that now includes all referenced objects inside itself.
 * Because it uses RECURSION and the recursion is based on returning microdata while the API for
 * implode() is based on receiving and returning a hash this recursible part is its own function.
 * @private
 * @param {string} microdata ONE microdata object
 * @param {Function(SHA256Hash):SHA256Hash} idReferenceCallback
 * @returns {Promise<string>} Resolves with the imploded ONE microdata object
 */
async function implodeMicrodata (
    microdata: string,
    idReferenceCallback: (SHA256Hash) => SHA256Hash | Promise<SHA256Hash>
): Promise<string> {
    if (!isString(microdata) || !microdata.startsWith(MICRODATA_START)) {
        throw new Error('The given parameter does not contain a ONE object');
    }


    // Key: itemprop (string) of an included Reference object
    // Value: location of the Reference object
    const refs: ArrayValueMap<string, ImploderSectionWithReference> = findAllReferenceHashes(
        microdata
    );

    const {value: objType} = parseHeader(microdata);

    const getFile = createGetFile(idReferenceCallback);
    const mapFn = createMapFn(objType, microdata, getFile);

    const loadedRefs: Map<string, ImploderSectionWithMicrodata> = await refs.asyncMap(mapFn);

    let imploadedMicrodata: string = '';
    let lastPosition: number = 0;

    loadedRefs.forEach((o: ImploderSectionWithMicrodata, key: string): void => {
        imploadedMicrodata += microdata.substring(lastPosition, o.start);
        imploadedMicrodata += o.microdata;
        lastPosition = o.end;
    });

    imploadedMicrodata += microdata.substring(lastPosition);

    // If there were no references in the microdata the original string is returned.
    return imploadedMicrodata === '' ? microdata : imploadedMicrodata;
}

/**
 * Reads a ONE microdata file identified by its crypto-hash and recursively replaces all
 * references to other ONE objects by those objects themselves. The result is a single
 * ONE object microdata string that contains the original object and all its references.
 *
 * The imploded object is not written to storage! If the object is a versioned object It would
 * become the latest version of the object before implosion (same Object-ID, so it would just
 * add a new entry Object map). Imploded microdata is not meant to be stored but for whatever
 * processing and external communication an app wants to perform.
 * @static
 * @param {SHA256Hash} hash SHA-256 hash of a ONE microdata object in storage
 * @param {Function(SHA256Hash):SHA256Hash} [idReferenceCallback]
 * Promise<SHA256Hash>
 * @returns {Promise<string>} Resolves with the imploded ONE object as a microdata string. It will
 * be the same as the input object's microdata if no ONE objects are referenced in that object or if
 * the options filtered out the existing references.
 */
export async function implode (
    hash: SHA256Hash,
    idReferenceCallback?: (SHA256Hash) => SHA256Hash | Promise<SHA256Hash> = defaultReferenceToIdCallback
): Promise<string> {
    try {
        const microdata: string = await readUTF8TextFile(hash);

        // The "await" enables the try/catch for the promise
        return await implodeMicrodata(microdata, idReferenceCallback);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
}
