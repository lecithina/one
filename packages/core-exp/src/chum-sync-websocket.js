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
import type {LinkedObjectsTreeObj, LinkedObjectsTypes} from './object-helpers';
import type {WebsocketAbstractor} from './websocket-abstractor';

const MessageBus = require('./message-bus.js').create('chum-sync-websocket'),
    ChumServer = require('./chum-server-websocket.js'),
    WsAbstractor = require('./websocket-abstractor'),
    StorageBase = require('./system/storage-base.js'),
    ObjectRecipes = require('./object-recipes.js'),
    ObjectHelpers = require('./object-helpers.js'),
    clone = require('./clone-object.js').clone;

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

    const url = `ws://${chumObj.host[myInstanceIndex]}:${chumObj.port[myInstanceIndex]}/communication-server`;

    const register = async function (personHash: SHA256Hash) {

        const registerResult = await wsApi.send(MESSAGE_TYPES.REGISTER , {chumName: chumObj.name});

        console.log('########################');
        console.log(registerResult);
        console.log('########################');

        if (registerResult === true) {
            return true;
        } else {
            // is string -> is error
            MessageBus.send('debug', 'Received error on login: ' + registerResult);
            return false;
        }
    };

    const ChumServerServices = {};
    ChumServerServices[MESSAGE_TYPES.REGISTER] = register;
    ChumServerServices[MESSAGE_TYPES.LOGIN] = ChumServer.login;
    ChumServerServices[MESSAGE_TYPES.IDENTITY_EXCHANGE] = ChumServer.identityExchange;
    ChumServerServices[MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS] = ChumServer.listAccessibleObjects;
    ChumServerServices[MESSAGE_TYPES.GET_OBJECT] = ChumServer.getObject;
    ChumServerServices[MESSAGE_TYPES.DONE] = ChumServer.done;

    const wsApi: WebsocketAbstractor = await WsAbstractor.connectAndRegisterServices(url, ChumServerServices);


    // const identityExchange = function (person: PersonObj): PersonObj {};

    // const listAccessibleObjects = function (personHash: SHA256Hash): [SHA256Hash] {};

    // const getObject = function (objectHash: SHA256Hash, path: string): OneObjectTypes {};

    // const done = function (): boolean | string {};
    const registerd = await register(chumObj.person[myInstanceIndex]);

    if (registerd) {
        const loggedIn = await login(wsApi, chumObj.person[myInstanceIndex], chumObj.password[myInstanceIndex]);

        if (loggedIn) {
            const accessibleObjects = await listAccessibleObjects(wsApi, chumObj.person[myInstanceIndex]);
            await getAllObjects(wsApi, accessibleObjects);
        }
    }

    // AFTER ALL IS DONE

    // To ensure that a) the object doesn't ever change under our feet during the asynchronous
    // part of this function, and b) that we don't change it either when we write the result at
    // the end:
    const newChumObj: ChumObj = clone(chumObj);

    // ...

    return WriteStorage.storeVersionedObject(newChumObj);
};

const getAllObjects = function (
    wsApi: WebsocketAbstractor,
    accessibleObjects: SHA256Hash[]
): Array<LinkObj | Error> {
    return [new Error('dummy')];
    // Prevent multiple requests for the same object: Before starting a request we can check
    // this map if there already is a request for this same object (identified by hash). Objects
    // can be
    //  - a versioned object (VersionedObjectCreationResult),
    //  - an unversioned object (UnversionedObjectCreationResult), or
    //  - a UTF-8 CLOB or BLOB (FileCreationResult).
    // Key: Hash of an object to be retrieved from the server
    // Value: Promise of the request retrieving the object

    // const linkObjTransferRequestCache: Map<SHA256Hash, Promise<LinkObj>> = new Map();
    // const blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>> = new Map();




};

/**
 * Finds all hashes linking to another object (Link object), UTF-8 CLOB (hash), BLOB (hash).
 * Uses recursion when it finds an included (not just linked!) object.
 * @param {OneObjectTypes} obj A ONE object.
 * @param {SHA256Hash[]} path
 * @returns {Promise.<LinkedObjectsTreeObj>}
 */
const getLinkedObjects = async function (
    obj: OneObjectTypes,
    path: SHA256Hash[] = [],
    wsApi: WebsocketAbstractor
): Promise<LinkedObjectsTreeObj> {
    // If we have a recipe for such a type we accept it. We check the string against RECIPES as
    // a more complete test: The type string can be anything at this point given how we still
    // have to look for the two characters ">
    if (!ObjectRecipes.hasType(obj.type)) {
        throw new Error(`Object type "${obj.type}" not found in recipes`);
    }

    const linkLists: {[LinkedObjectsTypes]: SHA256Hash[]} = ObjectHelpers.findLinks(obj);

    // We will filter out and ignore any objects that we already have.
    // NOTE: We deliberately don't "await" any promises for I/O parallelism.
    const existsChecks: {[LinkedObjectsTypes]: Promise<boolean[]>} =
        Object.keys(linkLists).reduce(
            (obj, prop: LinkedObjectsTypes) => {
                obj[prop] = Promise.all(
                    linkLists[prop].map(StorageBase.exists)
                );
                return obj;
            },
            {}  // This is the starter-object being filled.
        );

    // Map helper to select the right function to request objects:
    // Versioned-object, Versioned-or-unversioned-object, CLOB and BLOB.
    const FN_MAP: {[LinkedObjectsTypes]: Function} = {
        // Objects linked through a Reference object *must* be versioned objects. Tell
        // getObject() to check if it is (if not the recipes both sides use may be
        // different), by setting the 2nd parameter "mustBeVersioned" to true.
        'refs': getVersionedObject,
        // Simple hash-links can point to versioned or unversioned objects, this function
        // accepts either and stores as either versioned or unversioned according to our
        // recipes.
        'objs': getObject,
        // Everything else:
        'clobs': getBLOB,
        'blobs': getBLOB
    };

    // NOTE: We deliberately don't "await" any promises for I/O parallelism (now for the
    // getVersionedObjectByHash() calls).
    const transfers: {[LinkedObjectsTypes]: Promise<*>} = Object.keys(linkLists).reduce(
        (obj, prop: LinkedObjectsTypes) => {
            // THE CORE PART, called once for each component (refs, objs, clobs, blobs)
            obj[prop] = existsChecks[prop].then((exist: boolean[]) =>
                Promise.all(
                    linkLists[prop]
                    .filter((hash: SHA256Hash, index: number) => !exist[index])
                    .map(
                        (hash: SHA256Hash) => FN_MAP[prop](wsApi, path.concat(hash))
                    )
                )
            );
            // END OF THE CORE PART
            return obj;
        },
        {}  // This is the starter-object being filled.
    );

    // If - and only if! - all transfers of linked objects and (CLOB, BLOB) items succeeded
    // return the lists of their respective hashes. A single failure will result in a
    // rejected promise, which will cause the linking parent object not to be written. This
    // will leave the successfully transferred files as orphans though.
    const [refs, objs, clobs, blobs] = await Promise.all(
        [transfers.refs, transfers.objs, transfers.clobs, transfers.blobs]
    );

    return {
        refs: refs,
        objs: objs,
        clobs: clobs,
        blobs: blobs
    };
};

/**
 * checks if a string is a possible SHA 256.
 * @param hash
 * @return {boolean}
 */
const isSHA256 = function (hash: string): boolean {
    // {64} checks if its 64 chars long
    // contains these characters 0-9 A-F a-f
    return /^[0-9A-Fa-f]{64}$/.test(hash);
};

const listAccessibleObjects = async function (
    wsApi: WebsocketAbstractor,
    personHash: SHA256Hash
): Promise<SHA256Hash[]> {
    const accessibleObjects = await wsApi.send(
        MESSAGE_TYPES.LIST_ACCESSIBLE_OBJECTS,
        personHash
    );

    if (Array.isArray(accessibleObjects)) {
        if (accessibleObjects.length > 0) {
            accessibleObjects.forEach(hash => {
                if (!isSHA256(hash)) {
                    throw new Error(
                        'Error got unvalid SHA256from sync partner: ' +
                        JSON.stringify(accessibleObjects)
                    );
                }
            });

        }
        MessageBus.send('log', `Accessible objects: ${accessibleObjects.toString()}`);
        return accessibleObjects;

    } else {
        throw new Error(
            'Error getting list of accessible objects from sync partner: ' +
            JSON.stringify(accessibleObjects)
        );
    }
};

const login = async function (
    wsApi: WebsocketAbstractor,
    personHash: SHA256Hash,
    personPassword: string
): Promise<boolean> {
    const loginResult: boolean | string = await wsApi.send(
        MESSAGE_TYPES.LOGIN,
        personHash,
        personPassword
    );

    if (loginResult === true) {
        return true;
    } else {
        // is string -> is error
        MessageBus.send('alert', 'Received error on login');
        return false;
    }
};
