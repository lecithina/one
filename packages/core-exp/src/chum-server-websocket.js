// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable no-console */

//region types
/* The message types used to indicate the state of the chum exchange.
 * all _REQ originate from a client and go to a server
 * all _RES originate from a server and go to a client.
 */
const MESSAGE_TYPES = {
    REGISTER: 'registerAtCommunicationServer', //OneCommunication server. the rest is for ONE
    // instance interaction.
    LOGIN_REQ: 'loginReq', //Checks if the com. partner is know and if the passwords match.
    LOGIN_RES: 'loginRes', //returns ok or error as data. Error example: password doesn't match,
    // person not found.
    IDENTITY_REQ: 'identityReq', //send on loginRes person not found
    IDENTITY_RES: 'identityRes', //ok if person could be added.

    ACCESS_LIST_REQ: 'accessListReq', //get the root "access" objects
    ACCESS_LIST_RES: 'accessListRes', //returns the root "access" objects
    //the getObject is a recursive process because it gets objects with linked objects and will
    // have to request new objects till it arrives at the leaf objects which don't contain any
    // links anymore.
    GET_OBJECT_REQ: 'getObjectReq', //get object witch hash, path (path needed for the server to
    // check if the access is legit.
    GET_OBJECT_RES: 'getObjectRes', //returns the object if hasAccess is true

    BINARY_START_STREAM_REQ: 'binaryStartStreamReq', //start a binary stream
    BINARY_CHUNK_RES: 'binaryChunkRes', // contains a binary chunk. (think of QoS maybe give a
    // receipt
    // for chunk).
    BINARY_STOP_STREAM_RES: 'binaryStopStreamRes', //message for client state change so it knows the
    // there aren't any chunks coming any more. (THIS COULD BE AN ATTACK SURFACE MAYBE SOMEONE
    // MANGES TO INPUT DATA WHILE THE CLIENT IS IN STREAM MODE.) OK CLIENT JUST NEEDS TO
    // VALIDATE THE HASH AGAIN BEFORE IT DOES ANYTHING WITH THE OBJECT:
    DONE_REQ: 'done', //found all objects connection can be closed.
    ERROR: 'error' //if the message type is error the msg property contains a error message
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;
const STATUS_CODES = {
    OK: 'OK',
    BAD_REQUEST: 'BAD_REQUEST',
    UNAUTHORIZED: 'UNAUTHORIZED',
    NOT_FOUND: 'NOT_FOUND',
    INTERNAL_ERROR: 'INTERNAL_ERROR'
};
module.exports.STATUS_CODES = STATUS_CODES;
export type WsMessage = {
    type: string,
    msg?: any
};
//endregion

module.exports.startChumServer = function (
    ws: WebSocket,
    instanceInformation: Object
) {
    //let ServerInstanceInformation = {};

    /**
     * checks the supplied person, password against the saved person, password.
     * @private
     * @param wsMsg contains a msg property with a personHash, personPassword properties.
     * @returns {Promise.<void>}
     */
    const loginFn = async (wsMsg: WsMessage) => {
        console.log('loginFn');
        //ToDo load personObj from ONE store
        //ToDo error distinction: not found, others
        //ToDo check passwords if successful response with OK
        const loginRes = {
            type: MESSAGE_TYPES.LOGIN_RES,
            msg: STATUS_CODES.OK
        };
        ws.send(JSON.stringify(loginRes));
    };

    /**
     * checks if the connected instance has access to stored ONE objects.
     * @private
     * @param wsMsg contains a msg property with a personHash, personPassword properties.
     * @returns {Promise.<void>}
     */
    const accessListFn = async (wsMsg: WsMessage) => {
        console.log('accessListFn');
        //ToDo need to save com partner somewhere
        //ToDo get accessible hashes.
        //ToDo to test the ONE tree structure i need an example object with reference to other
        // objects.
        const accessListRes = {
            type: MESSAGE_TYPES.ACCESS_LIST_RES,
            msg: ['4b3f27826781c7c9c53a08a667bbff71bb827459e49996475827a8d5b6e34ec9']
        };
        ws.send(JSON.stringify(accessListRes));
    };

    /**
     * @private
     * @param wsMsg
     * @returns {Promise.<void>}
     */
    const getObjectFn = async (wsMsg: WsMessage) => {
        console.log('getObjectFn');
        //ToDo get object from One and send it. to send it as microdata is more efficient
        //ToDo send and receive streams.
        //ToDo should probably be implemented for multiple objects which makes the streaming a bit
        //more challenging.
        console.log(wsMsg);
        const exampleOneMicrodata = 'blablalbalbalblablabla';
        const getObjectRes = {
            type: MESSAGE_TYPES.GET_OBJECT_RES,
            msg: exampleOneMicrodata
        };
        ws.send(JSON.stringify(getObjectRes));
    };

    /**
     * gets webSocket messages and does the client part.
     * always listens on messages at messages ending on REQ and always answers with messages ending
     * on RES.
     * @private
     * @param {MessageEvent} msg A webSocket message
     * @returns {Promise.<void>}
     */
    const ServerMessageProcessing = async (msg: MessageEvent) => {
        try {
            if (typeof msg.data === 'string') {
                const data = JSON.parse(msg.data);
                switch (data.type) {
                    case MESSAGE_TYPES.LOGIN_REQ: {
                        await loginFn(data);
                        break;
                    }
                    case MESSAGE_TYPES.ACCESS_LIST_REQ: {
                        accessListFn(data);
                        break;
                    }
                    case MESSAGE_TYPES.GET_OBJECT_REQ: {
                        getObjectFn(data);
                        break;
                    }
                    default: {
                        //console.log('Unknows message type');
                    }
                }
            }
        } catch (err) {
            const errorMsg = {
                type: MESSAGE_TYPES.ERROR,
                msg: err
            };
            ws.send(JSON.stringify(errorMsg));
        }
    };

    //ServerInstanceInformation = instanceInformation;

    ws.onmessage = ServerMessageProcessing;
};
