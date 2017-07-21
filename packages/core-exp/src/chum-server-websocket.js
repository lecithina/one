// @flow
'use strict';

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */
const MESSAGE_TYPES = require('./chum-sync-websocket').MESSAGE_TYPES;

const Services = {};


Services[MESSAGE_TYPES.LOGIN] = function (personHash: SHA256Hash, personPassword: string): boolean | string {/* code*/};

Services[MESSAGE_TYPES.IDENTITY_EXCHANGE] = function (person: personObj): personObj {/* code*/};

Services[MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS] = function (personHash: SHA256Hash): [SHA256Hash] {/* code*/};

Services[MESSAGE_TYPES.GET_OBJECT] = function (objectHash: SHA256Hash, path: string): OneObjectTypes {/* code*/};

Services[MESSAGE_TYPES.DONE] = function (): boolean | string {/* code*/};

module.exports.Services = Services;

/* eslint-disable no-console */
/*
import type {WsMessage} from './chum-sync-websocket';

const MESSAGE_TYPES = require('./chum-base-websocket.js').MESSAGE_TYPES;
const STATUS_CODES = require('./chum-base-websocket.js').STATUS_CODES;

module.exports.startChumServer = function (
    ws: WebSocket
) {
    /!**
     * checks the supplied person, password against the saved person, password.
     * @private
     * @param wsMsg contains a msg property with a personHash, personPassword properties.
     * @returns {Promise.<void>}
     *!/
    const loginFn = (wsMsg: WsMessage) => {
        console.log('loginFn');
        // TODO load personObj from ONE store
        // TODO error distinction: not found, others
        // TODO check passwords if successful response with OK
        const loginRes = {
            type: MESSAGE_TYPES.LOGIN_RES,
            msg: STATUS_CODES.OK
        };
        console.log('send: ', loginRes);
        ws.send(JSON.stringify(loginRes));
    };

    /!**
     * checks if the connected instance has access to stored ONE objects.
     * @private
     * @param wsMsg contains a msg property with a personHash, personPassword properties.
     * @returns {Promise.<void>}
     *!/
    const accessListFn = (wsMsg: WsMessage) => {
        console.log('accessListFn');
        // TODO need to save com partner somewhere
        // TODO get accessible hashes.
        // TODO to test the ONE tree structure i need an example object with reference to other
        // objects.
        const accessListRes = {
            type: MESSAGE_TYPES.ACCESS_LIST_RES,
            msg: ['4b3f27826781c7c9c53a08a667bbff71bb827459e49996475827a8d5b6e34ec9']
        };
        ws.send(JSON.stringify(accessListRes));
    };

    /!**
     * @private
     * @param wsMsg
     * @returns {Promise.<void>}
     *!/
    const getObjectFn = (wsMsg: WsMessage) => {
        console.log('getObjectFn');
        // TODO get object from One and send it. to send it as microdata is more efficient
        // TODO send and receive streams.
        // TODO should probably be implemented for multiple objects which makes the streaming a bit
        // more challenging.
        console.log(wsMsg);
        const exampleOneMicrodata = 'blablalbalbalblablabla';
        const getObjectRes = {
            type: MESSAGE_TYPES.GET_OBJECT_RES,
            msg: exampleOneMicrodata
        };
        ws.send(JSON.stringify(getObjectRes));
    };

    /!**
     * gets webSocket messages and does the client part.
     * always listens on messages at messages ending on REQ and always answers with messages ending
     * on RES.
     * @param {MessageEvent} msg A webSocket message
     * @returns {Promise.<void>}
     *!/
    const serverMessageProcessing = async (msg: MessageEvent) => {
        console.log('serverMessageProcessing');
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

    ws.onmessage = (ev) => {
        serverMessageProcessing(ev);
    };
};*/
