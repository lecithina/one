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

import type {LinkObj, PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';

// const MessageBus = require('./message-bus.js').create('chum-server');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageAccess = require('./storage-access.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageStreams = require('./system/storage-streams.js');

/**
 * @param {SHA256Hash} personIdHash
 * @param {string} personPassword
 * @return {Promise.<boolean>}
 */
module.exports.authenticate = async function (
    personIdHash: SHA256Hash,
    personPassword: string
): Promise<boolean> {
    let storedPerson: PersonObj;

    try {
        storedPerson = await StorageVersionedObjects.getObjectByIdHash(personIdHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (storedPerson.type !== 'Person') {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Invalid hash ' + personIdHash + ' (not a Person object)');
    }

    return personPassword === storedPerson.secret;
};

/**
 * @param {SHA256Hash} personIdHash
 * @returns {Promise.<SHA256Hash[]>}
 */
module.exports.listAccessibleObjects = async function (
    personIdHash: SHA256Hash
): Promise<SHA256Hash[]> {
    let accessibleHashes: SHA256Hash[] = [];

    try {
        accessibleHashes = await StorageAccess.findAccessibleObjHashes(personIdHash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return accessibleHashes;
};

/**
 * @param {SHA256Hash} personIdHash
 * @param {string} path
 * @param {'base64'} [encoding]
 * @returns {Promise.<SimpleReadStream>}
 */
module.exports.getObject = async function (
    personIdHash: SHA256Hash,
    path: string,
    encoding?: 'base64'
): Promise<SimpleReadStream> {
    // Either one hash or a number of hashes separated by "-", with the access-granting object
    // (hash) in first position and the dependent/linked object or file (hash) linked from the
    // first object in last position, which is the one we are going to return.
    const parts: SHA256Hash[] = path.split('-');

    if (!parts.every((part: string) => StorageBaseCommon.CRYPTO_HASH_RE.test(part))) {
        throw new Error('Bad request: Invalid hash(es)');
    }

    // The actual object the client wants
    const objHash: SHA256Hash = parts[parts.length - 1];

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personIdHash, parts);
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
 * Creates a function that handles the final "done" post of the remote site, in which it sends
 * the transfer list it created of all the objects it successfully received and saved from us
 * @param {Function} serverPromiseResolve
 * @param {Function} serverPromiseRejecte
 * @returns {function(Array.<LinkObj>): undefined} Returns "done" handler function
 */
module.exports.createDoneFn = (
    serverPromiseResolve: Function,
    serverPromiseRejecte: Function
) => (clientTransferList: Array<LinkObj>): void => {
    if (Array.isArray(clientTransferList)) {
        serverPromiseResolve(clientTransferList);
    } else {
        serverPromiseRejecte(new Error('No transfer-list or not an array'));
    }
};
