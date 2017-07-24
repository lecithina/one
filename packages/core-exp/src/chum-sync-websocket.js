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
import type {ChumObj, PersonObj, SHA256Hash} from './object-recipes';

const MessageBus = require('./message-bus.js').create('chum-sync-websocket');
const ChumServer = require('./chum-server-websocket.js');
const WebsocketAbstractor = require('./websocket-abstractor');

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

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {ChumObj} chumObj The Chum object to be used for the two-way synchronization.
 * @param {string} instanceName The name of the current ONE instance
 * @param {string} groupSecret The secret needed to join a chum exchange group
 * @returns {Promise.<VersionedObjectCreationResult>} Resolves with the result of storing the new
 * Chum object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    chumObj: ChumObj,
    instanceName: string,
    groupSecret: string
): Promise<VersionedObjectCreationResult<ChumObj>> {

    const myInstanceIndex: number = instanceName === chumObj.instance[0] ?
        0 :
        1;

    if (instanceName !== chumObj.instance[myInstanceIndex]) {
        throw new Error(`Unable to find our instance name ${instanceName} in the Chum object`);
    }

    const url = `ws://${chumObj.host[myInstanceIndex]}:${chumObj.port[myInstanceIndex]}/communication-server`;

    const register = async function (personHash: SHA256Hash) {

        const registerResult = await ws.send(MESSAGE_TYPES.REGISTER , {chumName: chumObj.name}, {groupSecret: groupSecret});

        if (registerResult === true) {
            return true;
        } else {
            // is string -> is error
            MessageBus.send('alert', 'Received error on login: ' + registerResult);
        }
    };

    const ChumServerServices = {};
    ChumServerServices[MESSAGE_TYPES.REGISTER] = register;
    ChumServerServices[MESSAGE_TYPES.LOGIN] = ChumServer.login;
    ChumServerServices[MESSAGE_TYPES.IDENTITY_EXCHANGE] = ChumServer.identityExchange;
    ChumServerServices[MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS] = ChumServer.listAccessibleObjects;
    ChumServerServices[MESSAGE_TYPES.GET_OBJECT] = ChumServer.getObject;
    ChumServerServices[MESSAGE_TYPES.DONE] = ChumServer.done;

    const ws = await WebsocketAbstractor.connectAndRegisterServices(url, ChumServerServices);

    const login = async function (personHash: SHA256Hash, personPassword: string) {
        const loginResult: boolean | string = await ws.send(MESSAGE_TYPES.LOGIN, chumObj.person[myInstanceIndex], chumObj.password[myInstanceIndex]);

        if (loginResult === true) {
            return true;
        } else {
            // is string -> is error
            MessageBus.send('alert', 'Received error on login');
        }
    };

    // const identityExchange = function (person: PersonObj): PersonObj {};

    // const listAccessibleObjects = function (personHash: SHA256Hash): [SHA256Hash] {};

    // const getObject = function (objectHash: SHA256Hash, path: string): OneObjectTypes {};

    // const done = function (): boolean | string {};

    register(chumObj.person[myInstanceIndex]);

    // AFTER ALL IS DONE

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);

    // ...

    return WriteStorage.storeVersionedObject(newChumObj);
};
