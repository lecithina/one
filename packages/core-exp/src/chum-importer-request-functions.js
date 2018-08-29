// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, RecipeObj} from './core-types.js';
import type {LinkedObjectsList} from './object-helpers.js';
import type {
    AnyObjectCreation,
    FileCreation,
    VersionedObjectCreation,
    WriteStorageApi
} from './storage.js';
import type {AccessibleObjectsRequestOptions} from './chum-base.js';
import type {Void} from './type-checks.js';

/**
 * @typedef {Object} ImporterRequestFunctions
 * @property {function(AccessibleObjectsRequestOptions):Promise.<undefined>}
 *   sendAccessibleObjectsEventsRequest
 * @property {function(Array.<SHA256Hash>):Promise.<undefined>} sendAcknowledgement
 * @property {function(SHA256Hash,SHA256Hash):Promise.<undefined>} sendAuthenticationRequest
 * @property {function(string):Promise.<VersionedObjectCreation>} getRecipe
 * @property {function(SHA256Hash,?'base64'):Promise.<FileCreation>} getBLOB
 * @property {function(SHA256Hash):Promise.<ObjectCreation>} getObject
 */
export type ImporterRequestFunctions = {|
    sendAccessibleObjectsEventsRequest: (Void<AccessibleObjectsRequestOptions>) => Promise<void>,
    sendAcknowledgement: (Array<SHA256Hash>) => Promise<void>,
    sendAuthenticationRequest: (SHA256Hash, SHA256Hash) => Promise<void>,
    getBLOB: (SHA256Hash, Void<boolean>) => Promise<FileCreation>,
    getCLOB: (SHA256Hash) => Promise<FileCreation>,
    getObject: (SHA256Hash, Array<SHA256Hash>) => Promise<AnyObjectCreation>,
    getRecipe: (string) => Promise<VersionedObjectCreation<RecipeObj>>
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageStreams = require('./system/storage-streams.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isFileCreationResult = TypeChecks.isFileCreationResult;

/**
 * @param {WriteStorageApi} WriteStorage
 * @param {function(number,*):Promise<*>} wsSend
 * @returns {ImporterRequestFunctions}
 */
module.exports.createRequestFunctions = function (
    WriteStorage: WriteStorageApi,
    wsSend: (type: number, ...args: Array<mixed>) => Promise<mixed>
): ImporterRequestFunctions {

    /**
     * The Chum importer identifies itself to the Chum exporter.
     * @param {SHA256Hash} personIdHash
     * @param {SHA256Hash} personPasswordHash
     * @returns {Promise.<boolean>}
     */
    const sendAuthenticationRequest = async function (
        personIdHash: SHA256Hash,
        personPasswordHash: SHA256Hash
    ): Promise<void> {
        let response: mixed;

        try {
            response = await wsSend(
                MESSAGE_TYPES.AUTHENTICATE,
                personIdHash,
                personPasswordHash
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // It may seem excessive to check "nothing", but if we get something else this is worth
        // checking out, because whoever made the function return something probably assumes we
        // use that value. Since this network-crossing traffic of values cannot be caught by
        // static type checks we add a dynamic type check.
        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    };

    /**
     * Request an array of hashes of all ONE objects accessible to us on the other system.
     * @param {AccessibleObjectsRequestOptions} [options]
     * @returns {Promise.<undefined>} The current time on the remote instance as milliseconds since
     * 1/1/1970 timestamp.
     */
    const sendAccessibleObjectsEventsRequest = async function (
        options?: AccessibleObjectsRequestOptions
    ): Promise<void> {
        let response: mixed;

        try {
            response = await wsSend(
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                options
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    };

    /**
     * Get a ONE "Recipe" object for a ONE object type that this instance does not yet know.
     * @param {string} type Name of a ONE object type not yet known to this instance
     * @returns {Promise.<VersionedObjectCreation>}
     */
    const sendGetRecipeRequest = async function (
        type: string
    ): Promise<VersionedObjectCreation<RecipeObj>> {
        let microdata: mixed;

        try {
            microdata = await wsSend(
                MESSAGE_TYPES.RECIPE,
                type
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof microdata !== 'string') {
            throw new TypeError(
                'Expected ONE Recipe object microdata string, got ' + typeof microdata
            );
        }

        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const recipeObj: RecipeObj = MicrodataToObject.convert(microdata, 'Recipe');

        // The recipes won't be added to the instance until the end of the Chum.
        // TODO I did it to not have to create a new Instance object for every single new
        // recipe, but only when they are all here. Maybe that needs to change, maybe collect
        // recipe type name strings on the exporter and send them at the beginning, i.e. all
        // thus far collected by the iterator.
        ObjectRecipes.temporarilyAddRecipeToRuntime(recipeObj);

        try {
            return await WriteStorage.storeVersionedObject(recipeObj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    /**
     * Request a ONE object in UTF-8 microdata format by hash. The function waits until all
     * objects linked by the current object have been saved before saving it too. This avoids
     * broken links to non-existing objects should the transfers be interrupted before all have
     * been received and saved, and apps waiting for certain objects to be saved can be sure
     * that the complete subtree for which the current object is the root is available.
     * @param {SHA256Hash} hash
     * @param {Array.<SHA256Hash>} hashesForIdReferences
     * @returns {Promise.<ObjectCreation<*, *>>}
     */
    const sendGetObjectRequest = async function (
        hash: SHA256Hash,
        hashesForIdReferences: Array<SHA256Hash>
    ): Promise<AnyObjectCreation> {
        let microdata: mixed;

        try {
            microdata = await wsSend(
                MESSAGE_TYPES.GET_OBJECT,
                hash
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof microdata !== 'string') {
            throw new TypeError(
                'Expected ONE object microdata string, got ' + typeof microdata
            );
        }

        // We check that we were told the correct hash. We don't use the hash that we could get back
        // from the save-to-storage function because if the hash doesn't match we don't want to
        // write the object in the first place!
        const calculatedHash: SHA256Hash = await CryptoHelpers.createCryptoHash(microdata);

        if (calculatedHash !== hash) {
            throw new Error(
                `Microdata hash mismatch, expected: ${hash}, actual: ${calculatedHash}`
            );
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const obj: OneObjectTypes = MicrodataToObject.convert(microdata);

        // Find links:
        // const links: LinkedObjectsList = ObjectHelpers.findLinks(obj);

        try {
            // Once all referenced/linked sub-objects have been stored it is finally okay to store
            // the object. The silly-looking "await" enables the try/catch for this promise.
            return await WriteStorage.storeObject(obj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    /**
     * Request a BLOB file by hash.
     * @param {SHA256Hash} hash
     * @param {boolean} [clob=false]
     * @returns {Promise.<FileCreation>}
     */
    const sendGetBlobRequest = async function (
        hash: SHA256Hash,
        clob?: boolean = false
    ): Promise<FileCreation> {
        let blobResult: mixed;

        // Default: undefined, which leads to real binary streams (ArrayBuffer chunks)
        let encoding;

        // Requests for BLOBs: undefined (normal case) or base64 (React Native - on our side)
        if (!clob && StorageStreams.USE_BASE64) {
            encoding = 'base64';
        }

        // Requests for CLOBs: utf8
        if (clob) {
            encoding = 'utf8';
        }

        try {
            blobResult = await wsSend(
                MESSAGE_TYPES.GET_BLOB,
                hash,
                encoding
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (!isFileCreationResult(blobResult)) {
            throw new TypeError(
                'Expected FileCreation object, got ' + JSON.stringify(blobResult)
            );
        }

        if (blobResult.objHash !== hash) {
            // TODO: remove file?
            throw new Error(
                `Blob hash mismatch, expected: ${hash}, actual: ${blobResult.objHash}`
            );
        }

        // Flow type cast: Force Flow to accept that we checked the type (thoroughly). We only
        // did not check if there are additional properties - they don't matter.
        return ((blobResult: any): FileCreation);
    };

    /**
     * Request a CLOB (UTF-8) file by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise.<FileCreation>}
     */
    const sendGetClobRequest = function (hash: SHA256Hash): Promise<FileCreation> {
        return sendGetBlobRequest(hash, true);
    };

    /**
     * After they have been fully written to disk by the Chum importer use this function to
     * acknowledge receipt of ONE objects and BLOBs to the Chum exporter.
     * @param {Array.<SHA256Hash>} list
     * @returns {Promise.<void>}
     */
    const sendAcknowledgement = async function (list: Array<SHA256Hash>): Promise<void> {
        let response: mixed;

        try {
            // The silly-looking "await" enables the try/catch for this promise
            response = await wsSend(
                MESSAGE_TYPES.ACKNOWLEDGE,
                list
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // It may seem excessive to check "nothing", but if we get something else this is worth
        // reporting - there should not be any value.
        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    };

    return {
        sendAccessibleObjectsEventsRequest,
        sendAcknowledgement,
        sendAuthenticationRequest,
        getBLOB: FunctionHelpers.memoize(sendGetBlobRequest),
        getCLOB: FunctionHelpers.memoize(sendGetClobRequest),
        getObject: FunctionHelpers.memoize(sendGetObjectRequest),
        getRecipe: FunctionHelpers.memoize(sendGetRecipeRequest)
    };
};
