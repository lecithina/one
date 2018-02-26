// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, RecipeObj, SHA256Hash} from './object-recipes';
import type {
    FileCreation,
    ObjectCreation,
    UnversionedObjectCreation,
    WriteStorageApi
} from './storage';
import type {AccessibleObjectsRequestOptions} from './chum-base';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

/**
 * @typedef {Object} ImporterRequestFunctions
 * @property {function(AccessibleObjectsRequestOptions):Promise.<number>}
 *   sendAccessibleObjectsEventsRequest
 * @property {function(Array.<SHA256Hash>):Promise.<undefined>} sendAcknowledgement
 * @property {function(SHA256Hash,SHA256Hash):Promise.<undefined>} sendAuthenticationRequest
 * @property {function(string):Promise.<UnversionedObjectCreation>} getRecipe
 * @property {function(SHA256Hash):Promise.<FileCreation>} getBLOB
 * @property {function(SHA256Hash):Promise.<ObjectCreation>} getObject
 */
export type ImporterRequestFunctions = {|
    sendAccessibleObjectsEventsRequest: (options?: AccessibleObjectsRequestOptions) => Promise<number>,
    sendAcknowledgement: (list: Array<SHA256Hash>) => Promise<void>,
    sendAuthenticationRequest: (personIdHash: SHA256Hash, secret: SHA256Hash) => Promise<void>,
    getBLOB: (hash: SHA256Hash) => Promise<FileCreation>,
    getObject: (hash: SHA256Hash) => Promise<ObjectCreation<*, *>>,
    getRecipe: (type: string) => Promise<UnversionedObjectCreation<RecipeObj>>
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const FunctionHelpers = require('./function-helpers.js');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageBaseCommon = require('./storage-base-common.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * @param {WriteStorageApi} WriteStorage
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @returns {ImporterRequestFunctions}
 */
module.exports.createRequestFunctions = function (
    WriteStorage: WriteStorageApi,
    WebsocketObj: WebsocketPromisifierAPI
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
            response = await WebsocketObj.send(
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
     * @returns {Promise.<number>} The current time on the remote instance as milliseconds since
     * 1/1/1970 timestamp.
     */
    const sendAccessibleObjectsEventsRequest = async function (
        options?: AccessibleObjectsRequestOptions
    ): Promise<number> {
        let response: mixed;

        try {
            response = await WebsocketObj.send(
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                options
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof response === 'number') {
            return response;
        } else {
            throw new TypeError('Expected a timestamp, got ' + JSON.stringify(response));
        }
    };

    /**
     * Get a ONE "Recipe" object for a ONE object type that this instance does not yet know.
     * @param {string} type Name of a ONE object type not yet known to this instance
     * @returns {Promise.<UnversionedObjectCreation>}
     */
    const sendGetRecipeRequest = async function (
        type: string
    ): Promise<UnversionedObjectCreation<RecipeObj>> {
        let microdata: mixed;

        try {
            microdata = await WebsocketObj.send(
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

        try {
            return await WriteStorage.storeUnversionedObject(recipeObj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    /**
     * Request a ONE object in UTF-8 microdata format by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise.<ObjectCreation<*, *>>}
     */
    const sendGetObjectRequest = async function (
        hash: SHA256Hash
    ): Promise<ObjectCreation<*, *>> {
        let microdata: mixed;

        try {
            microdata = await WebsocketObj.send(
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
        const calculatedHash: SHA256Hash = CryptoHelpers.createCryptoHash(microdata);

        if (calculatedHash !== hash) {
            throw new Error(
                `Hash mismatch, expected: ${hash}, actual: ${calculatedHash}`
            );
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const obj: OneObjectTypes = MicrodataToObject.convert(microdata);

        try {
            // Once all referenced/linked sub-objects have been stored it is finally okay to store
            // the object. The silly-looking "await" enables the try/catch for this promise.
            return await (
                ObjectRecipes.isVersionedObjectType(obj.type) ?
                    WriteStorage.storeVersionedObject((obj: any)) :
                    WriteStorage.storeUnversionedObject((obj: any))
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    const FileCreationStatusValues: Array<string> = (
        (Object.values(StorageBaseCommon.CREATION_STATUS): any): Array<string>
    );

    /**
     * Request a BLOB file by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise.<FileCreation>}
     */
    const sendGetBlobRequest = async function (hash: SHA256Hash): Promise<FileCreation> {
        let blobResult: mixed;

        const encoding = 'base64';

        try {
            blobResult = await WebsocketObj.send(
                MESSAGE_TYPES.GET_BLOB,
                hash,
                encoding
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            typeof blobResult === 'object' &&
            blobResult !== null &&
            Object.keys(blobResult).length === 2 &&
            isHash(blobResult.objHash) &&
            FileCreationStatusValues.includes(blobResult.status)
        ) {
            if (blobResult.objHash !== hash) {
                // TODO: remove file?
                throw new Error(
                    `Hash mismatch, expected: ${hash}, actual: ${blobResult.objHash}`
                );
            }

            // Flow type cast: Force Flow to accept that we checked the type (thoroughly). We only
            // did not check if there are additional properties - they don't matter.
            return ((blobResult: any): FileCreation);
        } else {
            throw new TypeError(
                'Expected FileCreation object, got ' + JSON.stringify(blobResult)
            );
        }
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
            response = await WebsocketObj.send(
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
        getObject: FunctionHelpers.memoize(sendGetObjectRequest),
        getRecipe: FunctionHelpers.memoize(sendGetRecipeRequest)
    };
};
