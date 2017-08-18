// @flow
'use strict';

import type {OneObjectTypeNames, PersonObj, SHA256Hash, LinkObj} from './object-recipes';
import type {SystemReadStream, VersionedObjectResult} from './storage';

const MessageBus = require('./message-bus.js').create('chum-server'),
      Storage = require('./storage'),
      StorageAccess = require('./storage-access.js'),
      StorageBaseCommon = require('./storage-base-common.js'),
      StorageStreams = require('./system/storage-streams.js'),
      CRYPTO_HASH_RE = require('./storage-base-common.js').CRYPTO_HASH_RE;

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

/**
 *
 * @param personHash
 * @param personPassword
 * @return {Promise.<*>}
 */
module.exports.login = async function (personHash: SHA256Hash, personPassword: string): mixed {
    let storedPerson: VersionedObjectResult<PersonObj>;

    try {
        storedPerson = await Storage.getObjectByIdHash(personHash);

        if (storedPerson.obj.type !== 'Person') {
            return 'Supplyed personHash didn\'t lead to a person object.';
        }
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return 'FileNotFoundError';
        } else {
            MessageBus.send('error', err);
            return JSON.stringify(err);
        }
    }

    if (personPassword === storedPerson.obj.secret) {
        return true;
    }

    return 'Unauthorized';
};

/**
 *  The client sends a identity exchanged request and supplies its PersonObj as data.
 *  I would like to response with the server instance identity/person but how do i get it?
 * @param person: PersonObj the client identity.
 */
module.exports.identityExchange = function (person: PersonObj): PersonObj {
    return {
        type: 'Person',
        email: 'juergen.geck@googlemail.com',
        name: 'Juergen Geck',
        secret: 'hashedAndSaltedPassword'
    };
};

module.exports.listAccessibleObjects = async function (personIdHash: SHA256Hash): Promise<SHA256Hash[]> {

    let accessibleHashes: SHA256Hash[] = [];

    try {
        accessibleHashes = await StorageAccess.findAccessibleObjHashes(personIdHash);
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            MessageBus.send('info', 'No accessible objects found.');
        } else {
            MessageBus.send('error', err);
        }
    }

    return accessibleHashes;
};

module.exports.getObject = async function (personHash: SHA256Hash, path: string): Promise<string | ReadStream> {

    // Either one hash or a number of hashes separated by "-", with the access-granting
    // object (hash) in first position and the dependent/linked object or file (hash) linked
    // from the first object in last position, which is the one we are going to return.
    const parts: SHA256Hash[] = path.split('-');

    if (!parts.every((part: string) => CRYPTO_HASH_RE.test(part))) {
        return 'Bad request: Invalid hash(es)';
    }

    // The actual object the client wants.
    const objHash: SHA256Hash = parts[parts.length - 1];

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personHash, parts);
    } catch (err) {
        // Note: I used to send back FileNotFoundError if that occurred, but it reveals
        // information. A legitimate Chum client should only ask for hashes it received
        // through "/listObjects".
        MessageBus.send('error', err);
        return 'Internal error';
    }

    if (hasAccess) {
        let type: OneObjectTypeNames | 'BINARY';

        try {
            type = await StorageBaseCommon.getFileType(objHash);
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return err.name;
            } else {
                MessageBus.send('error', err);
                return 'Internal error';
            }
        }

        // No try/catch: If that file does not exist the getFileType() operation will
        // already have failed.
        const readableStream: SystemReadStream = StorageStreams.createReadStream(objHash);

        if (type !== 'BINARY') {
            readableStream.setEncoding('utf8');
        }

        return readableStream;
    }

    return 'Unauthorized';
};

module.exports.done = function (clientTransferList: Array<LinkObj>): Array<LinkObj> {
    if (Array.isArray(clientTransferList)) {
        return clientTransferList;
    } else {
        MessageBus.send('error','No transfer-list (or not an array)');
        return [];
    }
};
