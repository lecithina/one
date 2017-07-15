// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @typedef {Object} WsMessage
 * @property {string} type
 * @property {*} [msg]
 */
export type WsMessage = {
    type: string,
    msg?: any
};

/**
 * The message types used to indicate the state of the chum exchange.
 * all _REQ originate from a client and go to a server
 * all _RES originate from a server and go to a client.
 * @access package
 * @type {{REGISTER: string, LOGIN_REQ: string, LOGIN_RES: string, IDENTITY_REQ: string,
 * IDENTITY_RES: string, ACCESS_LIST_REQ: string, ACCESS_LIST_RES: string, GET_OBJECT_REQ: string,
 * GET_OBJECT_RES: string, BINARY_START_STREAM_REQ: string, BINARY_CHUNK_RES: string,
 * BINARY_STOP_STREAM_RES: string, DONE_REQ: string, ERROR: string}}
 */
module.exports.MESSAGE_TYPES = {
    // OneCommunication server. The rest is for ONE instance interaction.
    REGISTER: 'registerAtCommunicationServer',
    // Checks if the com. partner is know and if the passwords match
    LOGIN_REQ: 'loginReq',
    // Returns ok or error as data. Error example: password doesn't match, person not found.
    LOGIN_RES: 'loginRes',
    // Send on loginRes person not found
    IDENTITY_REQ: 'identityReq',
    // Ok if person could be added.
    IDENTITY_RES: 'identityRes',

    // Get the root "access" objects
    ACCESS_LIST_REQ: 'accessListReq',
    // Returns the root "access" objects
    // the getObject is a recursive process because it gets objects with linked objects and will
    // have to request new objects till it arrives at the leaf objects which don't contain any
    // links anymore.
    ACCESS_LIST_RES: 'accessListRes',
    // Get object witch hash, path (path needed for the server to check if the access is legit.
    GET_OBJECT_REQ: 'getObjectReq',
    // Returns the object if hasAccess is true
    GET_OBJECT_RES: 'getObjectRes',

    // Start a binary stream
    BINARY_START_STREAM_REQ: 'binaryStartStreamReq',
    // Contains a binary chunk. (think of QoS maybe give a receipt for chunk).
    BINARY_CHUNK_RES: 'binaryChunkRes',
    // Message for client state change so it knows the there aren't any chunks coming any more.
    // (THIS COULD BE AN ATTACK SURFACE MAYBE SOMEONE MANGES TO INPUT DATA WHILE THE CLIENT IS
    // IN STREAM MODE.) OK CLIENT JUST NEEDS TO VALIDATE THE HASH AGAIN BEFORE IT DOES ANYTHING
    // WITH THE OBJECT:
    BINARY_STOP_STREAM_RES: 'binaryStopStreamRes',
    // Found all objects connection can be closed.
    DONE_REQ: 'done',
    // If the message type is error the msg property contains a error message
    ERROR: 'error'
};

/**
 * @access package
 * @type {{OK: string, BAD_REQUEST: string, UNAUTHORIZED: string, NOT_FOUND: string,
 * INTERNAL_ERROR: string}}
 */
module.exports.STATUS_CODES = {
    OK: 'OK',
    BAD_REQUEST: 'BAD_REQUEST',
    UNAUTHORIZED: 'UNAUTHORIZED',
    NOT_FOUND: 'NOT_FOUND',
    INTERNAL_ERROR: 'INTERNAL_ERROR'
};
