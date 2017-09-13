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

import type {ReferenceObjUnion, SHA256Hash} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {FileCreationResult} from './storage';

/**
 * Wrapper functions for {@link module:websocket-promisifier|websocket-promisifier} module's
 * `send` function, which has a `mixed` return type (we don't know what data we get from a
 * remote instance). These functions check the type of the data received from a remote instance
 * in response to a request sent through a WebSocket connection.
 * @typedef {Object} TypedWebSocketRequestFunctions
 * @property {function(SHA256Hash,string): Promise.<boolean>} sendAuthenticationRequest
 * @property {function(): Promise.<Array.<SHA256Hash>>} sendGetAccessibleObjectsListRequest
 * @property {function(string): Promise.<string>} sendGetRecipeAsMicrodataRequest
 * @property {function(Array.<SHA256Hash[]>): Promise.<string>} sendGetObjectAsMicrodataRequest
 * @property {function(Array.<SHA256Hash[]>): Promise.<Array.<string>>}
 *     sendGetIdObjectAsMicrodataRequest
 * @property {function(Array.<SHA256Hash[]>,?'base64'): Promise.<FileCreationResult>}
 *     sendGetBlobRequest
 * @property {function(Array.<{refs:ReferenceObjUnion[],hashes:SHA256Hash[]}>):
 *     Promise.<undefined>} sendDoneRequest
 */
export type TypedWebSocketRequestFunctions = {|
    sendAuthenticationRequest: (personIdHash: SHA256Hash, secret: string) => Promise<boolean>,
    sendGetAccessibleObjectsListRequest: () => Promise<SHA256Hash[]>,
    sendGetRecipeAsMicrodataRequest: (type: string) => Promise<string>,
    sendGetObjectAsMicrodataRequest: (path: Array<SHA256Hash>) => Promise<string>,
    sendGetIdObjectAsMicrodataRequest: (path: Array<SHA256Hash>) => Promise<Array<string>>,
    sendGetBlobRequest: (
        path: Array<SHA256Hash>,
        encoding?: 'base64'
    ) => Promise<FileCreationResult>,
    sendDoneRequest: (
        transferList: {|
            refs: Array<ReferenceObjUnion>,
            hashes: Array<SHA256Hash>
        |}
    ) => Promise<void>
|};

const StorageBaseCommon = require('./storage-base-common.js');
const ObjectHelpers = require('./object-helpers.js');

const MICRODATA_START = StorageBaseCommon.MICRODATA_START;
const FileCreationStatusValues = Object.values(StorageBaseCommon.CREATION_STATUS);

/**
 *
 * @type {{
 *   AUTHENTICATE: number,
 *   RECIPE: number,
 *   LIST_ACCESSIBLE_OBJECTS: number,
 *   GET_OBJECT: number,
 *   GET_ID_OBJECT: number,
 *   GET_BLOB: number,
 *   DONE: number
 * }}
 */
const MESSAGE_TYPES = {
    // Checks if the com. partner is known and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    AUTHENTICATE: 1,

    // Allows the remote instance to request a Recipe object for a ONE object type it has
    // received but for which it does not already have a recipe.
    RECIPE: 2,

    // Returns the list of directly accessible objects
    LIST_ACCESSIBLE_OBJECTS: 3,

    // Get ONE microdata (UTF-8 string) object with hash, path (path needed for the server to check
    // if the access is legit)
    GET_OBJECT: 4,

    // Get one or more ONE microdata (UTF-8 string) objects with an ID hash, path (path needed
    // for the server to check if the access is legit)
    GET_ID_OBJECT: 5,

    // Get BLOB with hash, path (path needed for the server to check if the access is legit)
    GET_BLOB: 6,

    // Signal the partner that there won't be any more requests from this side, and send the
    // list of objects successfully transferred to us
    DONE: 7
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;

/**
 * If we call the promisified WebSocket API function "send" we get a generic type "mixed" as
 * return value since the type checker cannot be sure what we get from a remote instance. For
 * better type checks we extract the send() calls and create individual typed functions.
 * @param {WebsocketPromisifierAPI} WebsocketApi API object created by websocket-promisifier
 * @param {'base64'} [encoding] This impacts non string (UTf-8) transfers. Leave undefined for
 * normal binary transfers (using ArrayBuffer), set to "base64" for base64 encoded binary
 * transfers. This is for React Native clients.
 * @returns {TypedWebSocketRequestFunctions} Returns object with Flow-typed request functions
 */
module.exports.createTypedWebsocketFunctions = function (
    WebsocketApi: WebsocketPromisifierAPI,
    encoding?: 'base64'
): TypedWebSocketRequestFunctions {
    /**
     * @param {SHA256Hash} personIdHash
     * @param {string} personPassword
     * @returns {Promise.<boolean>}
     */
    const sendAuthenticationRequest = async function (
        personIdHash: SHA256Hash,
        personPassword: string
    ): Promise<boolean> {
        let authenticated: mixed;

        try {
            // The silly-looking "await" enables the try/catch for this promise
            authenticated = await WebsocketApi.send(
                MESSAGE_TYPES.AUTHENTICATE,
                personIdHash,
                personPassword
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        const type: string = typeof authenticated;

        if (type === 'boolean') {
            return authenticated;
        } else {
            throw new TypeError('Expected boolean, got ' + type);
        }
    };

    /**
     * Array of hashes of all ONE objects directly accessible on the other system. Not
     * included are indirectly accessible objects, those included by the directly accessible
     * ones to which we have access through these parents.
     * Note: All directly accessible objects are ONE objects. Indirectly accessible objects
     * can include CLOB and BLOB files.
     * @returns {Promise.<SHA256Hash[]>}
     */
    const sendGetAccessibleObjectsListRequest = async function (): Promise<SHA256Hash[]> {
        let requestResult: mixed;

        try {
            requestResult = await WebsocketApi.send(
                MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            Array.isArray(requestResult) &&
            requestResult.every((result: mixed) => ObjectHelpers.isHash(result))
        ) {
            return requestResult;
        } else {
            throw new Error(
                'Expected array of SHA-256 hashes but got: ' + JSON.stringify(requestResult)
            );
        }
    };

    /**
     * Get a ONE Recipe object for a ONE object type that this instance does not yet know
     * @param {string} type Name of a ONE object type not yet known to this instance
     * @returns {Promise.<string>}
     */
    const sendGetRecipeAsMicrodataRequest = async function (type: string): Promise<string> {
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

        if (typeof microdata === 'string' && microdata.startsWith(MICRODATA_START + 'Recipe">')) {
            return microdata;
        } else {
            throw new TypeError(
                'Expected ONE Recipe object microdata string, got ' + String(microdata)
            );
        }

    };

    /**
     * @param {Array.<string>} path
     * @returns {Promise.<string>}
     */
    const sendGetObjectAsMicrodataRequest = async function (path: Array<string>): Promise<string> {
        let microdata: mixed;

        try {
            microdata = await WebsocketApi.send(
                MESSAGE_TYPES.GET_OBJECT,
                path
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof microdata === 'string' && microdata.startsWith(MICRODATA_START)) {
            return microdata;
        } else {
            throw new TypeError(
                'Expected ONE object microdata string, got ' + String(microdata)
            );
        }
    };

    /**
     * @param {Array.<string>} path
     * @param {('all'|'latest')} [policy='all']
     * @param {Array.<SHA256Hash>} [except]
     * @returns {Promise.<Array.<string>>}
     */
    const sendGetIdObjectAsMicrodataRequest = async function (
        path: Array<string>,
        policy?: 'all' | 'latest' = 'all',
        except?: Array<SHA256Hash>
    ): Promise<Array<string>> {
        let requestResult: mixed;

        try {
            requestResult = await WebsocketApi.send(
                MESSAGE_TYPES.GET_ID_OBJECT,
                path,
                policy,
                except
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            Array.isArray(requestResult) &&
            requestResult.every((result: mixed) => typeof result === 'string')
        ) {
            return requestResult;
        } else {
            throw new TypeError(
                'Expected array of ONE object microdata strings, got ' + String(requestResult)
            );
        }
    };

    /**
     * @param {Array.<string>} path
     * @param {'base64'} [encoding]
     * @returns {Promise.<FileCreationResult>}
     */
    const sendGetBlobRequest = async function (
        path: Array<string>,
        encoding?: 'base64'
    ): Promise<FileCreationResult> {
        let blobResult: mixed;

        try {
            // $FlowIssue - Flow does not understand the thorough type check below
            blobResult = await WebsocketApi.send(
                MESSAGE_TYPES.GET_BLOB,
                path,
                encoding
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            typeof blobResult === 'object' && blobResult !== null &&
            ObjectHelpers.isHash(blobResult.objHash) &&
            FileCreationStatusValues.includes(blobResult.status)
        ) {
            return blobResult;
        } else {
            throw new TypeError(
                'Expected FileCreationResult object, got ' + JSON.stringify(blobResult)
            );
        }
    };

    /**
     * @param {{refs: ReferenceObjUnion, hashes: SHA256Hash[]}} transferList
     * @returns {Promise.<void>}
     */
    const sendDoneRequest = async function (
        transferList: {|
            refs: Array<ReferenceObjUnion>,
            hashes: Array<SHA256Hash>
        |}
    ): Promise<void> {
        try {
            await WebsocketApi.send(
                MESSAGE_TYPES.DONE,
                transferList
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    };

    return {
        sendAuthenticationRequest,
        sendGetAccessibleObjectsListRequest,
        sendGetRecipeAsMicrodataRequest,
        sendGetObjectAsMicrodataRequest,
        sendGetIdObjectAsMicrodataRequest,
        sendGetBlobRequest,
        sendDoneRequest
    };
};
