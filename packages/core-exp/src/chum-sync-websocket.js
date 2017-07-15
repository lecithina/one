// @flow
/* eslint-disable no-console */
'use strict';
/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */


import type {ChumObj, LinkObj} from './object-recipes';
import type {VersionedObjectCreationResult, WriteStorageApiObj} from './storage';

const WebSocket = require('./system/websocket.js');
const MessageBus = require('./message-bus.js');
const ChumClient = require('./chum-client-websocket.js');
const ChumServer = require('./chum-server-websocket.js');

const clone = require('./clone-object.js').clone;

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {ChumObj} chumObj The Chum object to be used for the two-way synchronization.
 * @param {string} instanceName The name of the current ONE instance
 * @returns {Promise.<VersionedObjectCreationResult>} Resolves with the result of storing the new
 * Chum object.
 */
exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    chumObj: ChumObj,
    instanceName: string
): Promise<VersionedObjectCreationResult<ChumObj>> {

    const myInstanceIndex: number = instanceName === chumObj.instance[0] ?
        0 :
        1;

    const partnerInstanceIndex: number = 1 - myInstanceIndex;

    if (instanceName !== chumObj.instance[myInstanceIndex]) {
        throw new Error(`Unable to find our instance name ${instanceName} in the Chum object`);
    }

    // TODO
    const url = 'communication-server';

    const ws = WebSocket.create(url);

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);
    console.log(chumObj);

    const client: Promise<LinkObj[]> = ChumClient.runChumClient(
        WriteStorage,
        ws,
        chumObj.person[myInstanceIndex],
        chumObj.password[myInstanceIndex],
        chumObj.instance[myInstanceIndex],
        chumObj.name
    );

    // Now that *both*(!) have been started we can wait for the results, and it's now okay to do
    // so individually (two "await" statements vs. a single one plus Promise.all()). Both client
    // and server return a list of all transferred objects for their direction.
    /*
        const serverList: Array<LinkObj> = await server;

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
                MessageBus.send('alert', `Could not connect to ${chumObj.host[partnerInstanceIndex]}`);
                clientList = [];
            } else {
                throw err;
            }
        }

        // To get the same "atob" and "btoa" in both Chum objects created by the two
        // communicating parties, define "atob" as from the first position to the second, and
        // vice versa. That means the party in the first position always is "a" and the one in
        // the second position always is "b".
        if (myInstanceIndex === 0) {
            newChumObj.atob = serverList;
            newChumObj.btoa = clientList;
        } else {
            newChumObj.atob = clientList;
            newChumObj.btoa = serverList;
        }
    */
    return WriteStorage.storeVersionedObject(newChumObj);
};
