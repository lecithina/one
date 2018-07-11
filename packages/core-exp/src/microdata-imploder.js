// @flow
'use strict';

/* eslint-disable no-await-in-loop */

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    ReferenceObjUnion,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './core-types.js';
import type {ValueAndPosition} from './microdata-to-object.js';
import type {ArrayValueMap} from './function-helpers.js';

/**
 * @global
 * @typedef {Object} ImploderOptions
 * @property {Set.<string>} [properties] An optional set of property names to implode. If
 * undefined all properties with Reference objects will be included.
 * @property {Set.<OneObjectTypeNames>} [types] An optional set of ONE object type names of
 * referenced objects to include. If undefined all referenced objects are included.
 * @property {function(SHA256Hash):Promise.<SHA256Hash>} [idReferenceCallback] If undefined ID
 * references are resolved by using the latest version. If defined this callback function is
 * given an ID hash and whatever hash it returns is included in the imploded object.
 */
export type ImploderOptions = {|
    properties?: Set<string>,
    types?: Set<OneObjectTypeNames>,
    idReferenceCallback?: (SHA256Hash) => SHA256Hash | Promise<SHA256Hash>
|};

/**
 * Type of the values returned by module {@link module:microdata-imploder|microdata-imploder's}
 * `findAllReferenceHashes` function.
 * @typedef {Object} ImploderSectionWithReference
 * @property {number} start
 * @property {number} end
 * @property {(UnversionedReferenceObj|VersionedReferenceObj)} reference
 */
type ImploderSectionWithReference = {|
    start: number,
    end: number,
    reference: UnversionedReferenceObj | VersionedReferenceObj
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

const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const StorageBase = require('./system/storage-base.js');
const TypeChecks = require('./type-checks.js');
const VersionMapQuery = require('./version-map-query.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isString = TypeChecks.isString;

// Convenience constant to create only a single Set object when we tell microdata-to-object's
// parseObject() function to expect a "Reference"
const REFERENCE = new Set(['Reference']);

// Begins with <span itemprop="propertyName" -- we don't know the property name but we try
// to match beginning with the very first character we can be sure of, which is a '"' just
// after the property name.
const SEARCH_STR = '" itemscope itemtype="http://gecko.io/Reference">';

/**
 * In a given string of microdata it finds all hashes that are of type "Reference". It parses a
 * ONE object microdata string and for each {@link ReferenceObjUnion|"Reference" object} yields
 * the positions of the first and last character of the Reference object's microdata inside the
 * string as well as the Javascript object representation of the Reference object.
 * @param {string} microdata
 * @param {Set.<string>} [properties]
 * @returns {Map<string, Array.<ImploderSectionWithReference>>} Returns a Map with "itemprop" strings as
 * key and arrays of {@link ImploderSectionWithReference} objects as values - one for each Reference object
 * it finds after applying the optional "properties" (inclusive) filter
 */
module.exports.findAllReferenceHashes = function (
    microdata: string,
    properties?: Set<string> = new Set()
): ArrayValueMap<string, ImploderSectionWithReference> {
    const returns: ArrayValueMap<string, ImploderSectionWithReference> = FunctionHelpers.createArrayValueMap();

    // Character search position within "microdata".
    let position: number = 0;

    // Position is set by string method indexOf() which returns -1 when it does not find the
    // search string, which is our indication that there are no more included ONE microdata
    // objects ahead.
    // noinspection AssignmentResultUsedJS
    while ((position = microdata.indexOf(SEARCH_STR, position)) > -1) {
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

            returns.add(
                itemprop,
                {
                    start: position,
                    end: referenceObjAndPosition.position,
                    reference: referenceObjAndPosition.value
                }
            );

            position = referenceObjAndPosition.position;
        }
    }

    return returns;
};

const findAllReferenceHashes = module.exports.findAllReferenceHashes;

/**
 * References to ID objects need to be resolved into a concrete version of the object. If the
 * caller does not specify their own ID reference resolution callback we use this function and
 * get the hash of the latest version of the object.
 * @private
 * @param {SHA256Hash} idHash
 * @returns {Promise.<SHA256Hash>}
 */
const defaultIdReferenceCallback = async function (idHash: SHA256Hash): Promise<SHA256Hash> {
    try {
        const {objHash} = await VersionMapQuery.getNthEntry(idHash);
        return objHash;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Creates an asynchronous  function that given an `itemprop` string and a Reference object
 * loads the referenced object's microdata and inserts the itemprop string in the surrounding
 * top-level span tag in preparation of insertion of this object to take the place of the
 * reference object in the parent object.
 * @private
 * @param {Set.<string>>} properties
 * @param {Set} types
 * @param idReferenceCallback
 * @returns {function(string,ReferenceObjUnion):Promise.<string>}
 */
const createGetFile = (
    {
        properties = new Set(),
        types = new Set(),
        idReferenceCallback = defaultIdReferenceCallback
    }: ImploderOptions
) => async (
    itemprop: string,
    reference: ReferenceObjUnion
): Promise<string> => {
    // ID reference or reference to a concrete object?
    const hash: SHA256Hash = reference.hash === undefined ?
        await idReferenceCallback(reference.id) :
        reference.hash;

    let microdata: string = await StorageBase.readUTF8TextFile(hash);

    const {value: referencedType} = MicrodataToObject.parseType(microdata, null, 0);

    if (types.size === 0 || types.has(referencedType)) {
        // Recursion: implode the included object itself before including it
        microdata = await implodeMicrodata(
            microdata,
            {properties, types, idReferenceCallback}
        );

        // INJECT the "itemprop"
        // attribute of the property with the reference. This changes the opening tag of
        // the included ONE object microdata from
        //   <span itemscope itemType="http://gecko.io/TYPE">...
        // to
        //   <span itemprop="ITEMPROP" itemScope itemType="http://gecko.io/TYPE">...
        return `${microdata.substring(0, 5)} itemprop="${itemprop}"${microdata.substring(5)}`;
    }

    return '';
};

/**
 * Creates an asynchronous  function to map an included Reference object to the referenced object's
 * microdata string
 * @private
 * @param {string} objType
 * @param {function(string,ReferenceObjUnion):Promise<string>} getFile
 * @returns {function(string,Array<ImploderSectionWithReference>):ImploderSectionWithMicrodata}
 */
const createMapFn = (
    objType: string,
    getFile: (string, ReferenceObjUnion) => Promise<string>
) => async (
    itemprop: string,
    values: Array<ImploderSectionWithReference>
): Promise<ImploderSectionWithMicrodata> => {
    const rule = ObjectRecipes.getRecipe(objType).rule.find(
        rule => rule.itemprop === itemprop
    );

    if (rule === undefined) {
        throw new Error(`No rule for "${itemprop}" found in recipe for "${objType}"`);
    }

    return {
        start: values[0].start,
        end: values[values.length - 1].end,
        microdata: ObjectToMicrodata.maybeSortAndCreateString(
            await Promise.all(
                values.map((v: ImploderSectionWithReference) => getFile(itemprop, v.reference))
            ),
            rule.list !== ObjectRecipes.LIST_OPTIONS.ORDERED_BY_APP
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
 * @param {string} microdata ONE microdata object
 * @param {ImploderOptions} options Options to limit the properties and/or types that are imploded
 * @returns {Promise.<string>} Resolves with the imploded ONE microdata object
 */
const implodeMicrodata = async function (
    microdata: string,
    options: ImploderOptions
): Promise<string> {
    if (!isString(microdata) || !microdata.startsWith(ObjectHelpers.MICRODATA_START)) {
        throw new Error('The given parameter does not contain a ONE object');
    }


    // Key: itemprop (string) of an included Reference object
    // Value: location of the Reference object
    const refs: ArrayValueMap<string, ImploderSectionWithReference> = findAllReferenceHashes(
        microdata,
        options.properties
    );

    const {value: objType} = MicrodataToObject.parseType(microdata, null, 0);

    const getFile = createGetFile(options);
    const mapFn = createMapFn(objType, getFile);

    const loadedRefs: Map<string, ImploderSectionWithMicrodata> = await refs.asyncMap(
        mapFn
    );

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
};

/**
 * Reads a ONE microdata file identified by its crypto-hash and recursively replaces all
 * references to other ONE objects by those objects themselves. The result is a single
 * ONE object microdata string that contains the original object and all its references.
 *
 * The imploded object is not written to storage! If the object is a versioned object It would
 * become the latest version of the object before implosion (same Object-ID, so it would just
 * add a new entry Object map). Imploded microdata is not meant to be stored but for whatever
 * processing and external communication an app wants to perform.
 * @param {SHA256Hash} hash SHA-256 hash of a ONE microdata object in storage
 * @param {ImploderOptions} [options] Options to limit the properties and/or types that are imploded
 * @returns {Promise.<string>} Resolves with the imploded ONE object as a microdata string. It will
 * be the same as the input object's microdata if no ONE objects are referenced in that object or if
 * the options filtered out the existing references.
 */
module.exports.implode = async function (
    hash: SHA256Hash,
    {
        properties = new Set(),
        types = new Set(),
        idReferenceCallback = defaultIdReferenceCallback
    }: ImploderOptions = {}
): Promise<string> {
    try {
        const microdata: string = await StorageBase.readUTF8TextFile(hash);

        // The silly-looking "await" enables the try/catch for the promise
        return await implodeMicrodata(
            microdata,
            {properties, types, idReferenceCallback}
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
