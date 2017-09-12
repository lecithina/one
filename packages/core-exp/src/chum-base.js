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

import type {LinkObj, SHA256Hash} from './object-recipes';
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
 * @property {function(Array.<string>): Promise.<string>} sendGetObjectAsMicrodataRequest
 * @property {function(Array.<string>): Promise.<FileCreationResult>} sendGetBlobRequest
 * @property {function(Array.<LinkObj>): Promise.<undefined>} sendDoneRequest
 */
export type TypedWebSocketRequestFunctions = {|
    sendAuthenticationRequest: (personIdHash: SHA256Hash, secret: string) => Promise<boolean>,
    sendGetAccessibleObjectsListRequest: () => Promise<SHA256Hash[]>,
    sendGetObjectAsMicrodataRequest: (path: Array<string>) => Promise<string>,
    sendGetBlobRequest: (path: Array<string>) => Promise<FileCreationResult>,
    sendDoneRequest: (transferList: Array<LinkObj>) => Promise<void>
|};

const StorageBaseCommon = require('./storage-base-common.js');

const MICRODATA_START = StorageBaseCommon.MICRODATA_START;
const CRYPTO_HASH_RE = StorageBaseCommon.CRYPTO_HASH_RE;
const FileCreationStatusValues = Object.values(StorageBaseCommon.CREATION_STATUS);

/**
 * @type {{AUTHENTICATE: 1, LIST_ACCESSIBLE_OBJECTS: 2, GET_OBJECT: 3, DONE: 4}}
 */
const MESSAGE_TYPES = {
    // Checks if the com. partner is known and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    AUTHENTICATE: 1,

    // Returns the list of directly accessible objects
    LIST_ACCESSIBLE_OBJECTS: 2,

    // Get ONE microdata (UTF-8 string) object with hash, path (path needed for the server to check
    // if the access is legit)
    GET_OBJECT: 3,

    // Get BLOB with hash, path (path needed for the server to check if the access is legit)
    GET_BLOB: 4,

    // Signal the partner that there won't be any more requests from this side, and send the
    // list of objects successfully transferred to us
    DONE: 5
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;

/**
 * If we call the promisified WebSocket API function "send" we get a generic type "mixed" as
 * return value since the type checker cannot be sure what we get from a remote instance. For
 * better type checks we extract the send() calls and create individual typed functions.
 * @param {WebsocketPromisifierAPI} WebsocketApi API object created by websocket-promisifier
 * @returns {TypedWebSocketRequestFunctions} Returns object with Flow-typed request functions
 */
module.exports.createTypedWebsocketFunctions = function (
    WebsocketApi: WebsocketPromisifierAPI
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

        if (Array.isArray(requestResult)) {
            return requestResult;
        } else {
            throw new Error(
                'Error getting list of accessible objects from sync partner: ' +
                JSON.stringify(requestResult)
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
     * @returns {Promise.<FileCreationResult>}
     */
    const sendGetBlobRequest = async function (path: Array<string>): Promise<FileCreationResult> {
        let blobResult: mixed;

        try {
            // $FlowIssue - Flow does not understand the thorough type check below
            blobResult = await WebsocketApi.send(
                MESSAGE_TYPES.GET_BLOB,
                path
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (
            typeof blobResult === 'object' && blobResult !== null &&
            CRYPTO_HASH_RE.test(blobResult.objHash) &&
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
     * @param {Array.<LinkObj>} transferList
     * @returns {Promise.<void>}
     */
    const sendDoneRequest = async function (transferList: Array<LinkObj>): Promise<void> {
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
        sendGetObjectAsMicrodataRequest,
        sendGetBlobRequest,
        sendDoneRequest
    };
};
