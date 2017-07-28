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
import type {ChumObj, SHA256Hash, LinkObj} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = require('./message-bus.js').create('chum-sync-websocket'),
      ChumClient = require('./chum-client-websocket'),
      ChumServer = require('./chum-server-websocket.js'),
      WsAbstractor = require('./websocket-promisifier');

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

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);

    const url = `ws://${chumObj.host[myInstanceIndex]}:${chumObj.port[myInstanceIndex]}/communication-server`;

    const register = async function (personHash: SHA256Hash) {

        const registerResult = await WsApi.send(MESSAGE_TYPES.REGISTER , {chumName: chumObj.name});

        if (registerResult === true) {
            return true;
        } else {
            // is string -> is error
            MessageBus.send('debug', 'Received error on register: ' + registerResult);
            return false;
        }
    };

    // Reference Server functions
    const ChumServerServices = {};
    ChumServerServices[MESSAGE_TYPES.REGISTER] = register;
    ChumServerServices[MESSAGE_TYPES.LOGIN] = ChumServer.login;
    ChumServerServices[MESSAGE_TYPES.IDENTITY_EXCHANGE] = ChumServer.identityExchange;
    ChumServerServices[MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS] = ChumServer.listAccessibleObjects;
    ChumServerServices[MESSAGE_TYPES.GET_OBJECT] = ChumServer.getObject;
    ChumServerServices[MESSAGE_TYPES.DONE] = ChumServer.done;

    const WsApi: WebsocketPromisifierAPI = await WsAbstractor.connectAndRegisterServices(
        url,
        'GROUP NAME FOR COMM.SERVER', // TODO
        ChumServerServices
    );

    const registerd = await register(chumObj.person[myInstanceIndex]);
    console.log(registerd);

    if (registerd) {
        const client: Promise<LinkObj[]> = ChumClient.runChumClient(
            WriteStorage,
            WsApi,
            chumObj.person[myInstanceIndex],
            chumObj.password[myInstanceIndex]
        );

        // The client has a few "expected errors" that we simply ignore.
        let clientList: Array<LinkObj>;

        try {
            clientList = await client;
        } catch (err) {
            if (err.name === 'PersonNotFoundError') {
                MessageBus.send('alert', `Server does not have a person ${err.personHash}`);
                clientList = [];
            } else if (err.name === 'LoginError') {
                MessageBus.send('alert', `Could not login as person ${err.personHash}`);
                clientList = [];
            } else if (err.name === 'ConnectError') {
                MessageBus.send('alert', `Could not connect to ${chumObj.host[myInstanceIndex]}`);
                clientList = [];
            } else {
                throw err;
            }
        }

        newChumObj.atob = clientList;

        return WriteStorage.storeVersionedObject(newChumObj);
    } else {
        MessageBus.send('error', 'Couldn\'t register at server');
        return WriteStorage.storeVersionedObject(newChumObj);
    }
};

