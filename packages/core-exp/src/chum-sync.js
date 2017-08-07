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
import type {ChumObj, LinkObj} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = require('./message-bus.js').create('chum-sync'),
      ChumClient = require('./chum-client'),
      ChumServer = require('./chum-server.js'),
      WebsocketPromisifier = require('./websocket-promisifier');

const clone = require('./clone-object.js').clone;
const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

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

    // Reference Server functions
    const ChumServerServices = new Map();
    ChumServerServices.set(MESSAGE_TYPES.LOGIN, ChumServer.login);
    ChumServerServices.set(MESSAGE_TYPES.IDENTITY_EXCHANGE, ChumServer.identityExchange);
    ChumServerServices.set(MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS, ChumServer.listAccessibleObjects);
    ChumServerServices.set(MESSAGE_TYPES.GET_OBJECT, ChumServer.getObject);
    ChumServerServices.set(MESSAGE_TYPES.DONE, ChumServer.done);

    let CommunicationApi: WebsocketPromisifierAPI;

    try {
        CommunicationApi = await WebsocketPromisifier.connectAndRegisterServices(
            url,
            'GROUP NAME FOR COMM.SERVER', // TODO
            ChumServerServices
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // The client has a few "expected errors" that we simply ignore.
    let clientList: Array<LinkObj>;

    try {
        clientList = await ChumClient.runChumClient(
            WriteStorage,
            CommunicationApi,
            chumObj.person[myInstanceIndex],
            chumObj.password[myInstanceIndex]
        );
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
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    newChumObj.atob = clientList;

    try {
        // The silly-looking "await" enables the try/catch for this promise
        const newChumResult = await WriteStorage.storeVersionedObject(newChumObj);
        CommunicationApi.close();

        return newChumResult;
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
