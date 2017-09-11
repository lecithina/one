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

const MessageBus = require('./message-bus.js').create('chum-base');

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
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {SHA256Hash} personIdHash
 * @param {string} personPassword
 * @returns {Promise.<boolean>}
 */
module.exports.sendAuthenticationRequest = async function (
    WebsocketApi: WebsocketPromisifierAPI,
    personIdHash: SHA256Hash,
    personPassword: string
): Promise<boolean> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await WebsocketApi.send(
            MESSAGE_TYPES.AUTHENTICATE,
            personIdHash,
            personPassword
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Array of hashes of all ONE objects directly accessible on the other system. Not
 * included are indirectly accessible objects, those included by the directly accessible
 * ones to which we have access through these parents.
 * Note: All directly accessible objects are ONE objects. Indirectly accessible objects
 * can include CLOB and BLOB files.
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @returns {Promise.<SHA256Hash[]>}
 */
module.exports.sendGetAccessibleObjectsListRequest = async function (
    WebsocketApi: WebsocketPromisifierAPI
): Promise<SHA256Hash[]> {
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
        MessageBus.send('log', `Accessible objects: ${requestResult.toString()}`);
        return requestResult;
    } else {
        throw new Error(
            'Error getting list of accessible objects from sync partner: ' +
            JSON.stringify(requestResult)
        );
    }
};

/**
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {Array.<string>} path
 * @returns {Promise.<string>}
 */
module.exports.sendGetObjectAsMicrodataRequest = async function (
    WebsocketApi: WebsocketPromisifierAPI,
    path: Array<string>
): Promise<string> {
    try {
        return await WebsocketApi.send(
            MESSAGE_TYPES.GET_OBJECT,
            path
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {Array.<string>} path
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.sendGetBlobRequest = async function (
    WebsocketApi: WebsocketPromisifierAPI,
    path: Array<string>
): Promise<FileCreationResult> {
    try {
        return await WebsocketApi.send(
            MESSAGE_TYPES.GET_BLOB,
            path
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {Array.<LinkObj>} transferList
 * @returns {Promise.<void>}
 */
module.exports.sendDoneRequest = async function (
    WebsocketApi: WebsocketPromisifierAPI,
    transferList: Array<LinkObj>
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
