// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    OneObjectTypes,
    RecipeObj,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {
    FileCreation,
    ObjectCreation,
    UnversionedObjectCreation,
    WriteStorageApiObj
} from './storage';

/**
 * Options object for Chum importer function
 * {@link module:chum-base.sendAccessibleObjectsEventsRequest|sendAccessibleObjectsEventsRequest}
 * @global
 * @typedef {Object} AccessibleObjectsRequestOptions
 * @property {number} [since] Numeric millisecond timestamp (since 1/1/1970) to only list
 * accessible objects created later than this
 * @property {boolean} [idObjectsLatestOnly=false] How to treat ID object links: If `true` only the
 * latest version of the linked object is visited, if `false` all versions are visited.
 * @property {boolean} [keepRunning=false] Triggers the sending of update events while the
 * websocket connection and the Chum exchange remain active, informing the Chum importer of any
 * newly created objects that it has access to (may overlap with the initial list of accessible
 * objects depending on millisecond timing - but the Chum importer has double-download prevention)
 */
export type AccessibleObjectsRequestOptions = {|
    since?: number,
    idObjectsLatestOnly?: boolean,
    keepRunning?: boolean
|};

/**
 * Array of hash and type string pairs. Type can be any ONE object type name or "BIN" for all
 * other types of files. This type is used by the {@link module:chum-exporter|chum-exporter} to
 * send events about accessible objects to the connected ONE instance's
 * {@link module:chum-importer|chum-importer}. The importer uses the type information to select
 * the right method to request the hash: ONE objects are transferred as microdata strings,
 * everything else (type "BIN") as a binary stream.
 * @global
 * @typedef {Array.<{hash:SHA256Hash,type:(OneObjectTypeNames|'BIN')}>} AccessibleObjectsEventData
 */
export type AccessibleObjectsEventData = Array<{|
    hash: SHA256Hash,
    type: OneObjectTypeNames | 'BIN'
|}>;

/**
 * Response object for Chum exporter function
 * {@link module:chum-exporter.createAccessibleObjectsEventsRequestFn|createAccessibleObjectsEventsRequestFn}
 *
 * Array of hash/boolean pairs, where each boolean value indicates whether the Chum importer needs
 * the object or not. This only serves to inform the exporter so that it can remove hashes marked
 * "needed:false" from its cache used to grant access when the importer tries to download that
 * particular object (identified by the hash). The actual downloads are performed in independent
 * requests. Hashes marked "needed:true" are kept in the cache created during graph-traversal to
 * find accessible objects and allow the exporter to recognize that the importer has access to that
 * object without having to check access rights (again).
 * @global
 * @typedef {Array.<{hash:SHA256Hash,needed:boolean}>} AccessibleObjectsEventResponse
 */
export type AccessibleObjectsEventResponse = Array<{|
    hash: SHA256Hash,
    needed: boolean
|}>;

/**
 * Chum exporter and importer both keep a log of all files sent or received. At the end of a
 * Chum synchronization those lists are written into the Chum object to get a permanent log of
 * what was exchanged. The Chum exporter log of each instance is sent to the respective other
 * instance, so that both sides can have the exact same log, and so that they can compare that
 * what was sent by one instance was successfully imported by the other. There are different
 * entries for different kinds of objects because in the Chum object links to ONE objects will
 * be written as "Reference".
 * @global
 * @typedef {Object} ChumListOfTransfers
 * @property {Array.<UnversionedReferenceObj | VersionedReferenceObj>} objects
 * @property {Array.<SHA256Hash>} hashes
 */
export type ChumListOfTransfers = {|
    objects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    hashes: Array<SHA256Hash>
|};

/**
 * Wrapper functions for {@link module:websocket-promisifier|websocket-promisifier} module's
 * `send` function, which has a `mixed` return type (we don't know what data we get from a
 * remote instance). These functions check the type of the data received from a remote instance
 * in response to a request sent through a WebSocket connection.
 * @global
 * @typedef {Object} TypedWebSocketFunctions
 * @property {function(SHA256Hash,SHA256Hash):Promise.<undefined>} sendAuthenticationRequest
 * @property {function(AccessibleObjectsRequestOptions):Promise.<number>}
 *   sendAccessibleObjectsEventsRequest
 * @property {function(Error,string)} sendErrorEvent Errors occurring outside requests
 * @property {function(AccessibleObjectsEventData):Promise.<AccessibleObjectsEventResponse>}
 *   sendAccessibleObjectsEvent
 * @property {function(string):Promise.<UnversionedObjectCreation>} sendGetRecipeRequest
 * @property {function(SHA256Hash):Promise.<ObjectCreation>} sendGetObjectRequest
 * @property {function(SHA256Hash):Promise.<FileCreation>} sendGetBlobRequest
 * @property {function(Array.<SHA256Hash>):Promise.<undefined>} sendAcknowledgement
 */
export type TypedWebSocketFunctions = {|
    sendAuthenticationRequest: (personIdHash: SHA256Hash, secret: SHA256Hash) => Promise<void>,
    sendAccessibleObjectsEventsRequest: (options?: AccessibleObjectsRequestOptions) => Promise<number>,
    sendAccessibleObjectsEvent: (list: AccessibleObjectsEventData) => Promise<AccessibleObjectsEventResponse>,
    sendErrorEvent: (error: Error, msg: string) => void,
    sendGetRecipeRequest: (type: string) => Promise<UnversionedObjectCreation<RecipeObj>>,
    sendGetObjectRequest: (hash: SHA256Hash) => Promise<ObjectCreation<*, *>>,
    sendGetBlobRequest: (hash: SHA256Hash) => Promise<FileCreation>,
    sendAcknowledgement: (List: Array<SHA256Hash>) => Promise<void>
|};

const CryptoHelpers = require('./system/crypto-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-base');
const MicrodataToObject = require('./microdata-to-object.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageBaseCommon = require('./storage-base-common.js');
const TypeChecks = require('./type-checks.js');

const FileCreationStatusValues = Object.values(StorageBaseCommon.CREATION_STATUS);

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * @type {{
 *   AUTHENTICATE: 1,
 *   ACCESSIBLE_OBJECTS_EVENTS_REQUEST: 2,
 *   ERROR_EVENT: 3,
 *   ACCESSIBLE_OBJECTS_EVENT: 4,
 *   RECIPE: 5,
 *   GET_OBJECT: 6,
 *   GET_BLOB: 8,
 *   ACKNOWLEDGE: 9
 * }}
 */
const MESSAGE_TYPES = {
    // Checks if the com. partner is known and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    AUTHENTICATE: 1,

    // Ask the exporter to send lists of accessible objects as events to the importer
    ACCESSIBLE_OBJECTS_EVENTS_REQUEST: 2,

    // EVENT: Send errors occurring in the exporter outside of requests to the importer of the
    // remote instance
    ERROR_EVENT: 3,

    // EVENT: Chum exporter sends a list of accessible object hashes to the Chum importer one or
    // more times during a Chum exchange
    ACCESSIBLE_OBJECTS_EVENT: 4,

    // Allows the remote instance to request a Recipe object for a ONE object type it has
    // received but for which it does not already have a recipe.
    RECIPE: 5,

    // Get ONE microdata (UTF-8 string) object with hash, path (path needed for the server to check
    // if the access is legit)
    GET_OBJECT: 6,

    // Get BLOB with hash, path (path needed for the server to check if the access is legit)
    GET_BLOB: 8,

    // Acknowledge reception of objects (after they have been saved locally)
    ACKNOWLEDGE: 9
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;

/**
 * If we call the promisified WebSocket API function "send" we get a generic type "mixed" as
 * return value since the type checker cannot be sure what we get from a remote instance. For
 * better type checks we extract the send() calls and create individual typed functions.
 *
 * If the connection is not open because there was an error and it was closed, but we are still
 * sending requests, the websocket-promisifier will reject the `send` request promises with
 * "'Connection is not open'" (see code for `sendFn` function in
 * {@link module:websocket-promisifier|websocket-promisifier.js}).
 *
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {WebsocketPromisifierAPI} WebsocketApi API object created by websocket-promisifier
 * @param {'base64'} [encoding] This impacts non string (UTf-8) transfers. Leave undefined for
 * normal binary transfers (using ArrayBuffer), set to "base64" for base64 encoded binary
 * transfers. This is for React Native clients.
 * @returns {TypedWebSocketFunctions} Returns object with Flow-typed request functions
 */
module.exports.createTypedWebsocketFunctions = function (
    WriteStorage: WriteStorageApiObj,
    WebsocketApi: WebsocketPromisifierAPI,
    encoding?: 'base64'
): TypedWebSocketFunctions {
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
            response = await WebsocketApi.send(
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
            response = await WebsocketApi.send(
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
     * <b>NOTE</b> the different communication direction for these EVENTS: Chum exporter => Chum
     * importer
     * @param {AccessibleObjectsEventData} lists Two lists of hashes of accessible objects, for ONE
     * objects and for BLOBs
     * @returns {Promise.<AccessibleObjectsEventResponse>}
     */
    const sendAccessibleObjectsEvent = async function (
        lists: AccessibleObjectsEventData
    ): Promise<AccessibleObjectsEventResponse> {
        let response: mixed;

        try {
            response = await WebsocketApi.send(
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
                lists
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            Array.isArray(response) &&
            response.every(item =>
                typeof item === 'object' && item !== null &&
                Object.keys(item).length === 2 &&
                isHash(item.hash) &&
                typeof item.needed === 'boolean')
        ) {
            // Flow type cast: type has been checked (Flow does not recognize this)
            return ((response: any): AccessibleObjectsEventResponse);
        } else {
            throw new TypeError(
                'Expected AccessibleObjectsEventResponse, got ' + JSON.stringify(response)
            );
        }
    };

    /**
     * <b>NOTE</b> that this function is synchronous and does not wait for confirmation of the
     * message. What would we do with an error while reporting an error?
     * @param {Error} error The original error object for internal logging
     * @param {string} msg Sanitized error message for the remote instance
     * @returns {undefined} There is no return value
     */
    const sendErrorEvent = function (
        error: Error,
        msg: string
    ): void {
        MessageBus.send('error', error);

        WebsocketApi.send(
            MESSAGE_TYPES.ERROR_EVENT,
            msg
        )
        // "Fire and forget"
        .catch(unused => undefined);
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
            microdata = await WebsocketApi.send(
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
            microdata = await WebsocketApi.send(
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

    /**
     * Request a BLOB file by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise.<FileCreation>}
     */
    const sendGetBlobRequest = async function (hash: SHA256Hash): Promise<FileCreation> {
        let blobResult: mixed;

        const encoding = 'base64';

        try {
            blobResult = await WebsocketApi.send(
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
     * After they have been fully written to disk by teh Chum importer use this function to
     * acknowledge receipt of ONE objects and BLOBs to the Chum exporter.
     * @param {Array.<SHA256Hash>} List
     * @returns {Promise.<void>}
     */
    const sendAcknowledgement = async function (List: Array<SHA256Hash>): Promise<void> {
        let response: mixed;

        try {
            // The silly-looking "await" enables the try/catch for this promise
            response = await WebsocketApi.send(
                MESSAGE_TYPES.ACKNOWLEDGE,
                List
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
        sendAuthenticationRequest,
        sendAccessibleObjectsEventsRequest,
        sendAccessibleObjectsEvent,
        sendErrorEvent,
        sendGetRecipeRequest: sendGetRecipeRequest,
        sendGetObjectRequest: sendGetObjectRequest,
        sendGetBlobRequest,
        sendAcknowledgement
    };
};
