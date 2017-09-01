// @flow
'use strict';

/**
 * This is a module that is used with a Plan creation function.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {ChumObj, LinkObj} from '../object-recipes';
import type {VersionedObjectCreationResult, WriteStorageApiObj} from '../storage';

const MessageBus = require('../message-bus.js').create('chum-sync-http');
const ChumServer = require('./chum-server-http.js');
const ChumClient = require('./chum-client-http.js');

const clone = require('../clone-object.js').clone;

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
    const serverIndex: number = instanceName === chumObj.instance[0] ?
        0 :
        1;

    const clientIndex: number = 1 - serverIndex;

    if (instanceName !== chumObj.instance[serverIndex]) {
        throw new Error(`Unable to find our instance name ${instanceName} in the Chum object`);
    }

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);

    // NOTE: server and client are not "await"-ed but left as promises to be able to run in
    // parallel. We "await" them both only after having started both.

    const server: Promise<Array<LinkObj>> = ChumServer.runChumServer(
        chumObj.host[serverIndex],
        chumObj.port[serverIndex],
        chumObj.person[serverIndex],
        chumObj.password[serverIndex],
        chumObj.instance[serverIndex]
    );

    const client: Promise<LinkObj[]> = ChumClient.runChumClient(
        WriteStorage,
        chumObj.host[clientIndex],
        chumObj.port[clientIndex],
        chumObj.person[clientIndex],
        chumObj.password[clientIndex],
        chumObj.instance[clientIndex]
    );

    // Now that *both*(!) have been started we can wait for the results, and it's now okay to do
    // so individually (two "await" statements vs. a single one plus Promise.all()). Both client
    // and server return a list of all transferred objects for their direction.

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
            MessageBus.send('alert', `Could not connect to ${chumObj.host[clientIndex]}`);
            clientList = [];
        } else {
            throw err;
        }
    }

    // To get the same "atob" and "btoa" in both Chum objects created by the two
    // communicating parties, define "atob" as from the first position to the second, and
    // vice versa. That means the party in the first position always is "a" and the one in
    // the second position always is "b".
    if (serverIndex === 0) {
        newChumObj.atob = serverList;
        newChumObj.btoa = clientList;
    } else {
        newChumObj.atob = clientList;
        newChumObj.btoa = serverList;
    }

    return WriteStorage.storeVersionedObject(newChumObj);
};
