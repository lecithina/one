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

import type {VersionedObjectCreationResult, WriteStorageApiObj} from './storage';
import type {WebsocketAbstractor} from './websocket-abstractor';
import type {SHA256Hash} from './object-recipes';

const MessageBus = require('./message-bus.js').create('chum-sync-websocket');
const ChumServer = require('./chum-server-websocket.js');

const clone = require('./clone-object.js').clone;

const MESSAGE_TYPES = {
    // OneCommunication server. The rest is for ONE instance interaction.
    REGISTER: 'registerAtCommunicationServer',

    // Checks if the com. partner is know and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    LOGIN: 'login',

    // Send your personObj and receive com. partner personObj.
    IDENTITY_EXCHANGE: 'identityExchange',

    // Returns the root "access" objects
    LIST_ACCESSIBLE_OBJECTS: 'listAccessibleObjects',

    // Get object with hash, path (path needed for the server to check if the access is legit.
    GET_OBJECT: 'getObject',

    // Signal the partner that there won't be any more request form this side.
    DONE: 'done'
};
module.exports.MESSAGE_TYPES = MESSAGE_TYPES;

const loginSuccessful = async (loginResult): boolean => {

};
const neededObjects = async (accessibleObjects): SHA256Hash => {
};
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

    if (instanceName !== chumObj.instance[myInstanceIndex]) {
        throw new Error(`Unable to find our instance name ${instanceName} in the Chum object`);
    }

    const url = `ws://${chumObj.host[myInstanceIndex]}:${chumObj.port[myInstanceIndex]}/communication-server`;
    const ws = WebsocketAbstractor.connectAndRegisterServices(url, ChumServer.Services);

    // TODO: how do i send the register at communication server message?
    //await ws.send(MESSAGE_TYPES.REGISTER, ...)

    const loginResult = await ws.send(MESSAGE_TYPES.LOGIN, chumObj.person[myInstanceIndex], chumObj.password[myInstanceIndex]);
    // dummy code
    const loggedIn = await loginSuccessful(loginResult);
    if (loggedIn) {
        const accessibleObjects = await ws.send(MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS, chumObj.person[myInstanceIndex]);
        const objectsToGet = await neededObjects(accessibleObjects);
        if (objectsToGet.length > 0) {
            // and so on. and save in chumObj
            // TODO answer question: will there be a ping pong of ChumObjects ?
        }

    } else {
        // couldn't login
    }

    // AFTER ALL IS DONE

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);
    console.log(chumObj);

    // ...

    return WriteStorage.storeVersionedObject(newChumObj);
};
