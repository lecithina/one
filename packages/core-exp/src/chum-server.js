// @flow
'use strict';

/**
 * Functions in this module will be called by other (remote) ONE instances through WebSocket
 * connections (see module {@link module:websocket-promisifier|websocket-promisifier}.
 *
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNames, PersonObj, ReferenceObjUnion, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';

// const MessageBus = require('./message-bus.js').create('chum-server');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageAccess = require('./storage-access.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectHelpers = require('./object-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
const VersionMapQuery = require('./version-map-query.js');

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @param {OneObjectTypeNames} type The name of a ONE object type for which we have a Recipe object
 * @returns {string} Returns the Recipe object, itself a ONE object, as microdata
 */
module.exports.getRecipe = function (type: OneObjectTypeNames): string {
    return ObjectToMicrodata.convert(
        ObjectRecipes.getRecipe(type)
    );
};

/**
 * Creates a function that handles the authentication of the remote site
 * @param {Function} authenticatePromiseResolve
 * @param {Function} authenticatePromiseReject
 * @returns {function(SHA256Hash,string): Promise.<boolean>} Returns "authenticate" handler function
 */
module.exports.createAuthenticateFn = (
    authenticatePromiseResolve: Function,
    authenticatePromiseReject: Function
) => async (
    personIdHash: SHA256Hash,
    personSecret: string
): Promise<boolean> => {
    let storedPerson: PersonObj;

    if (!ObjectHelpers.isHash(personIdHash)) {
        authenticatePromiseReject(new Error('Unauthorized'));
        return false;
    }

    try {
        storedPerson = await StorageVersionedObjects.getObjectByIdHash(personIdHash);
    } catch (err) {
        authenticatePromiseReject(new Error('Unauthorized'));
        err.stack += (new Error()).stack;
        throw err;
    }

    if (storedPerson.type !== 'Person') {
        authenticatePromiseReject(new Error('Unauthorized'));
        return false;
    }

    const authenticated: boolean = personSecret === storedPerson.secret;

    if (authenticated) {
        authenticatePromiseResolve(personIdHash);
    } else {
        authenticatePromiseReject(new Error('Unauthorized'));
    }

    return authenticated;
};

/**
 * @returns {function(): Promise.<SHA256Hash[]>} Returns "listAccessibleObjects" handler function
 */
module.exports.createListAccessibleObjectsFn = (personIdHash: SHA256Hash) => async function (
    // No arguments
): Promise<SHA256Hash[]> {
    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await StorageAccess.findAccessibleObjHashes(personIdHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * This function may return <i>any</i> object, including ONE microdata objects, through a read
 * stream. Unlike in getObjectAsString where we make sure it can only be used to return ONE
 * object microdata, here we don't check that the file really is a BLOB. There is no technical
 * reason to prevent sending a ONE microdata object through a stream, so this should be up to
 * the client. The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @returns {function(string,?string): Promise.<SimpleReadStream>} Returns "getBLOB" handler
 * function
 */
module.exports.createGetBLOBFn = (personIdHash: SHA256Hash) => async function (
    path: Array<string>,
    encoding?: 'base64'
): Promise<SimpleReadStream> {
    if (!path.every((part: string) => ObjectHelpers.isHash(part))) {
        throw new Error('Bad request: Invalid hash(es)');
    }

    // The actual object the client wants
    const objHash: SHA256Hash = path[path.length - 1];

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personIdHash, path);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!hasAccess) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await StorageStreams.createFileReadStream(objHash, encoding);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * ONE microdata objects could be returned through a read stream using the getBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @returns {function(string,?string): Promise.<string>} Returns "getObjectAsString" handler
 * function
 */
module.exports.createGetObjectAsStringFn = (personIdHash: SHA256Hash) => async function (
    path: Array<string>
): Promise<string> {
    if (!path.every((part: string) => ObjectHelpers.isHash(part))) {
        throw new Error('Bad request: Invalid hash(es)');
    }

    // The actual object the client wants
    const objHash: SHA256Hash = path[path.length - 1];

    // Don't "await": Let this run in parallel with the access checks. We need to limit this
    // function to be used on ONE microdata objects: Imagine what would happen if a large binary
    // BLOB would be allowed to be returned...
    const getTypePromise: Promise<OneObjectTypeNames | 'BINARY'> = StorageBaseCommon.getFileType(
        objHash
    );

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personIdHash, path);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!hasAccess) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    let objectType: OneObjectTypeNames | 'BINARY';

    try {
        objectType = await getTypePromise;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (objectType === 'BINARY') {
        throw new Error('Requested file is not a ONE microdata object');
    }

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await StorageBase.readUTF8TextFile(objHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * ONE microdata objects could be returned through a read stream using the getBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @returns {function(string,?string): Promise.<string>} Returns "getObjectAsString" handler
 * function
 */
module.exports.createGetIdObjectAsStringsFn = (personIdHash: SHA256Hash) => async function (
    path: Array<string>,
    policy?: 'all' | 'latest' = 'all',
    except?: Array<SHA256Hash> = []
): Promise<Array<string>> {
    if (!path.every((part: string) => ObjectHelpers.isHash(part))) {
        throw new Error('Bad request: Invalid hash(es)');
    }

    // The actual ID object the client wants
    const idHash: SHA256Hash = path[path.length - 1];

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personIdHash, path);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!hasAccess) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    // All versions for the given ID hash, or only the latest version
    const versionMapEntries: Array<SHA256Hash> =
        policy === 'all' ?
            await VersionMapQuery.allObjHashes(idHash) :
            [await VersionMapQuery.getNthObjHash(idHash, -1)];

    // Don't send the versions listed in "except" - the other ONE instance already has those
    const objHashes: SHA256Hash[] = versionMapEntries.filter(
        (objHash: SHA256Hash) => except.includes(objHash)
    );

    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await Promise.all(
            objHashes.map((objHash: SHA256Hash): string =>
                StorageBase.readUTF8TextFile(objHash)
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Creates a function that handles the final "done" post of the remote site, in which it sends
 * the transfer list it created of all the objects it successfully received and saved from us
 * @param {Function} serverPromiseResolve
 * @param {Function} serverPromiseReject
 * @returns {function(Array.<LinkObj>): undefined} Returns "done" handler function
 */
module.exports.createDoneFn = (
    serverPromiseResolve: Function,
    serverPromiseReject: Function
) => (clientTransferList: {|
    refs: Array<ReferenceObjUnion>,
    hashes: Array<SHA256Hash>
|}): void => {
    if (
        typeof clientTransferList === 'object' &&
        clientTransferList !== null &&
        Array.isArray(clientTransferList.refs) &&
        Array.isArray(clientTransferList.hashes)
    ) {
        serverPromiseResolve(clientTransferList);
    } else {
        serverPromiseReject(new Error('No or wrong type transfer-list'));
    }
};
