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

import type {
    VersionedObjectCreation,
    WriteStorageApiObj
} from './storage';
import type {ChumObj, SHA256Hash} from './object-recipes';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {LinkedObjectsList} from './object-helpers';

const MessageBus = require('./message-bus.js').create('chum-sync');
const ChumClient = require('./chum-client.js');
const ChumServer = require('./chum-server.js');
const PromiseHelpers = require('./promise-helpers.js');
const WebsocketPromisifier = require('./websocket-promisifier.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * This function executes a Chum synchronization between two ONE instances and when done stores
 * a new Chum object with a log of what was exchanged.
 * @param {WriteStorageApiObj} WriteStorage Storage API object with write functions
 * @param {Object} obj
 * @param {string} obj.commServerUrl The WebSocket URL to connect to the communication server
 * @param {string} obj.commServerGroupName The communication server group name
 * @param {string} obj.localInstanceName The name of the local ONE instance
 * @param {string} obj.remoteInstanceName The name of the remote ONE instance
 * @param {SHA256Hash} obj.localPersonIdHash
 * @param {string} obj.localPersonSecret
 * @param {SHA256Hash} obj.remotePersonIdHash
 * @param {string} obj.remotePersonSecret
 * @returns {Promise.<VersionedObjectCreation>} Resolves with the result of storing the new Chum
 * object.
 */
module.exports.createObjects = async function (
    WriteStorage: WriteStorageApiObj,
    {
        commServerUrl,
        commServerGroupName,
        chumName,
        localInstanceName,
        remoteInstanceName,
        localPersonIdHash,
        localPersonSecret,
        remotePersonIdHash,
        remotePersonSecret
    }: {
        commServerUrl: string,
        commServerGroupName: string,
        chumName: string,
        localInstanceName: string,
        remoteInstanceName: string,
        localPersonIdHash: SHA256Hash,
        localPersonSecret: string,
        remotePersonIdHash: SHA256Hash,
        remotePersonSecret: string
    }
): Promise<VersionedObjectCreation<ChumObj>> {
    // Create passive "tracking promises" (see creation function for explanation) for the
    // server's "authenticate" and "done" functions.
    const {
        promise: authenticatePromise,
        resolve: authenticatePromiseResolve,
        reject: authenticatePromiseReject
    }: {
        promise: Promise<SHA256Hash>,
        resolve: Function,
        reject: Function
    } = PromiseHelpers.createTrackingPromise();

    const {
        promise: serverPromise,
        resolve: serverPromiseResolve,
        reject: serverPromiseReject
    }: {
        promise: Promise<LinkedObjectsList>,
        resolve: Function,
        reject: Function
    } = PromiseHelpers.createTrackingPromise();

    // These are the services we make available to remote ONE instances. Initially only the
    // "authenticate" service is available!
    const ChumServerServices: Map<number, Function> = new Map([
        [
            MESSAGE_TYPES.AUTHENTICATE,
            ChumServer.createAuthenticateFn(authenticatePromiseResolve, authenticatePromiseReject)
        ]
    ]);

    // The chum-sync partner is supposed to tell us at the end which files it successfully
    // received. This is because if we used the list of files we sent there may be errors on the
    // remote preventing it from saving them, or any other decisions, e.g. made by user
    // intervention, that they decide not to keep a file that was transferred during the sync.
    // Since we don't want to completely rely on what the sync partner tells us we still keep
    // our own log though.
    // TODO: actually use it
    const sentFilesLog: Set<SHA256Hash> = new Set();

    // No "await" - this server function should run in parallel and independent of anything else
    // here. Only after successful authentication enable the other Chum server functions, using
    // the personIdHash the remote instance proved it has access rights for.
    authenticatePromise
    .then((personIdHash: SHA256Hash) => {
        // The authentication service is no longer needed...
        ChumServerServices.delete(MESSAGE_TYPES.AUTHENTICATE);

        // ... instead, now provide the actual services.
        ChumServerServices.set(
            MESSAGE_TYPES.RECIPE,
            ChumServer.createGetRecipeFn(sentFilesLog)
        );
        ChumServerServices.set(
            MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS,
            ChumServer.createListAccessibleObjectsFn(personIdHash)
        );
        ChumServerServices.set(
            MESSAGE_TYPES.GET_OBJECT,
            ChumServer.createGetObjectAsStringFn(personIdHash, sentFilesLog)
        );
        ChumServerServices.set(
            MESSAGE_TYPES.GET_ID_OBJECT,
            ChumServer.createGetIdObjectHashesFn(personIdHash)
        );
        ChumServerServices.set(
            MESSAGE_TYPES.GET_BLOB,
            ChumServer.createGetBLOBFn(personIdHash, sentFilesLog)
        );
        ChumServerServices.set(
            MESSAGE_TYPES.DONE,
            ChumServer.createDoneFn(serverPromiseResolve, serverPromiseReject)
        );
    })
    .catch((err: Error) => {
        err.stack += (new Error()).stack;

        MessageBus.send('error', err);

        // Whatever the error actually is, since it happened during authentication we have to
        // assume authentication went wrong, which means there is no way we are going to provide
        // the server functionality to this client.
        serverPromiseReject(err);
    });

    let WebsocketApi: WebsocketPromisifierAPI;

    try {
        WebsocketApi = await WebsocketPromisifier.connectAndRegisterServices(
            commServerUrl, commServerGroupName, ChumServerServices
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // WHAT HAPPENS WHEN THE CONNECTION IS CLOSED PREMATURELY
    // Server: Nothing, the functions just don't get called any more
    // Client: All send() commands end with a rejected promise, so that all still open requests
    // are not going to be executed and rejected

    // "null" is going to indicate a failure
    let localTransferList: LinkedObjectsList;

    try {
        // The client's last action is to send the locally created transfer list to the remote
        // instance.
        localTransferList = await ChumClient.runChumClient(
            WriteStorage, WebsocketApi, remotePersonIdHash, remotePersonSecret
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // "null" means we failed to receive the transfer list from the remote ONE instance
    let remoteTransferList: LinkedObjectsList;

    try {
        // localTransferList is available - now wait for remoteTransferList (unless it's already
        // done)
        remoteTransferList = await serverPromise;
    } catch (err) {
        // TODO If there was an error we still have to write our local results?
        err.stack += (new Error()).stack;
        throw err;
    }

    const chumObj: ChumObj = {
        type: 'Chum',
        name: chumName,
        instance: [localInstanceName, remoteInstanceName],
        person: [localPersonIdHash, remotePersonIdHash],
        password: [localPersonSecret, remotePersonSecret],
        AtoBObjects: localTransferList ?
            [
                ...localTransferList.unversionedReferences,
                ...localTransferList.versionedReferences,
                ...localTransferList.idReferences
            ] :
            null,
        AtoBOther: localTransferList ? localTransferList.hashes : null,
        BtoAObjects: remoteTransferList ?
            [
                ...remoteTransferList.unversionedReferences,
                ...remoteTransferList.versionedReferences,
                ...remoteTransferList.idReferences
            ] :
            null,
        BtoAOther: remoteTransferList ? remoteTransferList.hashes : null
    };

    let newChumResult: VersionedObjectCreation<ChumObj>;

    try {
        newChumResult = await WriteStorage.storeVersionedObject(chumObj);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Errors are logged but ignored - the actual work is over at this point.
    await WebsocketApi.close().catch(
        (err: Error) => {
            err.stack += (new Error()).stack;
            MessageBus.send('error', err);
        }
    );

    return newChumResult;
};
