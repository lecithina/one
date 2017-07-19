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

/* eslint-disable no-console */

import type {ChumObj} from './object-recipes';
import type {VersionedObjectCreationResult, WriteStorageApiObj} from './storage';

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

const WebSocket = require('./system/websocket.js');
const MessageBus = require('./message-bus.js').create('chum-sync-websocket');
const ChumClient = require('./chum-client-websocket.js');
const ChumServer = require('./chum-server-websocket.js');

const clone = require('./clone-object.js').clone;

const MESSAGE_TYPES = require('./chum-base-websocket.js').MESSAGE_TYPES;
const STATUS_CODES = require('./chum-base-websocket.js').STATUS_CODES;

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {ChumObj} chumObj The Chum object to be used for the two-way synchronization.
 * @param {string} instanceName The name of the current ONE instance
 * @returns {Promise.<VersionedObjectCreationResult>} Resolves with the result of storing the new
 * Chum object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    chumObj: ChumObj,
    instanceName: string
): Promise<VersionedObjectCreationResult<ChumObj>> {

    const myInstanceIndex: number = instanceName === chumObj.instance[0] ?
        0 :
        1;

    // const partnerInstanceIndex: number = 1 - myInstanceIndex;

    if (instanceName !== chumObj.instance[myInstanceIndex]) {
        throw new Error(`Unable to find our instance name ${instanceName} in the Chum object`);
    }

    // TODO ?
    const url = `ws://${chumObj.host[myInstanceIndex]}:${chumObj.port[myInstanceIndex]}/communication-server`;
    const ws = WebSocket.create(url);

    // TODO (by MHA): This must happen here!
    // Reason: There can be only one function assigned to onopen, onmessage, onerror, onclose
    ws.onopen = (ev: Event) => {
        MessageBus.send('log', 'WebSocket Client Connected');

        // Register at communication server
        const registerMsg = {
            type: MESSAGE_TYPES.REGISTER,
            data: {
                chumName: chumObj.name,
                ownerPersonHash: chumObj.person[myInstanceIndex]
            }
        };

        ws.send(JSON.stringify(registerMsg));

        const loginMsg: WsMessage = {
            type: MESSAGE_TYPES.LOGIN_REQ,
            msg: {
                personHash: chumObj.person[myInstanceIndex],
                personPassword: chumObj.password[myInstanceIndex]
            }
        };

        ws.send(JSON.stringify(loginMsg));
    };

    ws.onclose = (ev: CloseEvent) => {
        console.log('disconnected');
    };

    // TODO (by MHA) suggestion: Use FSM (state machine) table and generic function using it to use
    // 1) last state, 2) input (incoming message type) to determine the next state and call the
    // corresponding function. Code is generic, the logic will be in the FSM table
    // https://en.wikipedia.org/wiki/State_transition_table


    //ws.onmessage = ChumClient.clientMessageProcessing;
    //ws.onmessage = (e) => {console.log(e.data);};
    /*
    ownerPersonHash: SHA256Hash,
    ownerPassword: string,
    instanceName: string,
    chumName: string
     */
    ChumClient.runChumClient(
        WriteStorage,
        ws,
        chumObj.person[myInstanceIndex],
        chumObj.password[myInstanceIndex],
        chumObj.instance[myInstanceIndex],
        chumObj.name
    );
    ChumServer.startChumServer(ws);

    // AFTER ALL IS DONE

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);
    console.log(chumObj);

    // ...

    return WriteStorage.storeVersionedObject(newChumObj);
};
