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

import type {VersionedObjectCreationResult, WriteStorageApiObj} from './storage';
import type {ChumObj, LinkObj, SHA256Hash} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = require('./message-bus.js').create('chum-sync');
const ChumClient = require('./chum-client.js');
const ChumServer = require('./chum-server.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {string} commServerGroupName The communication server group name
 * @param {string} localInstanceName The name of the local ONE instance
 * @param {string} remoteInstanceName The name of the remote ONE instance
 * @param {string} commServerUrl The WebSocket URL to connect to the communication server
 * @param {SHA256Hash} remotePersonHash
 * @param {string} remotePersonSecret
 * @returns {Promise.<VersionedObjectCreationResult>} Resolves with the result of storing the new
 * Chum object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    commServerGroupName: string,
    localInstanceName: string,
    remoteInstanceName: string,
    remotePersonHash: SHA256Hash,
    remotePersonSecret: string,
    commServerUrl: string
): Promise<VersionedObjectCreationResult<ChumObj>> {
    // These are the services we make available to remote ONE instances
    const ChumServerServices = new Map([
        [MESSAGE_TYPES.LOGIN, ChumServer.login],
        [MESSAGE_TYPES.IDENTITY_EXCHANGE, ChumServer.identityExchange],
        [MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS, ChumServer.listAccessibleObjects],
        [MESSAGE_TYPES.GET_OBJECT, ChumServer.getObject],
        [MESSAGE_TYPES.DONE, ChumServer.done]
    ]);

    let WebsocketApi: WebsocketPromisifierAPI;

    try {
        WebsocketApi = await WebsocketPromisifier.connectAndRegisterServices(
            commServerUrl, commServerGroupName, ChumServerServices
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    let clientList: Array<LinkObj>;

    try {
        clientList = await ChumClient.runChumClient(
            WriteStorage, WebsocketApi, remotePersonHash, remotePersonSecret
        );
    } catch (err) {
        if (err.name === 'PersonNotFoundError') {
            MessageBus.send('alert', `Server does not have a person ${err.personHash}`);
            clientList = [];
        } else if (err.name === 'LoginError') {
            MessageBus.send('alert', `Could not login as person ${err.personHash}`);
            clientList = [];
        } else if (err.name === 'ConnectError') {
            MessageBus.send('alert', `Could not connect to ${commServerUrl}`);
            clientList = [];
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    const chumObj: ChumObj = {
        type: 'Chum',
        name: '',
        person: ['', ''],
        instance: ['', ''],
        password: ['', ''],
        host: ['', ''],
        port: [0, 0],
        atob: clientList,
        btoa: []
    };

    try {
        // The silly-looking "await" enables the try/catch for this promise
        const newChumResult = await WriteStorage.storeVersionedObject(chumObj);

        // TODO Deal with an error: An error during closing should not have influence on how the
        // exchange went, so no need to reject the entire Chum promise
        await WebsocketApi.close();

        return newChumResult;
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
