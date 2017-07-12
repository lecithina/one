// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash, LinkObj, ChumObj} from './object-recipes';

const WebSocket = require('ws');
const MessageBus = require('./message-bus.js').create('app');
const Instance = require('./instance.js');
const Storage = require('./storage.js');
const ModuleImporter = require('./module-importer.js');
const StorageAccess = require('./storage-access.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageRawFiles = require('./system/storage-raw-files.js');
const CryptoHelpers = require('./system/crypto-helpers.js');

const CRYPTO_HASH_RE = StorageBaseCommon.CRYPTO_HASH_RE;

// Store a reference to the connection - ToDo there can be multiple
let Connection;
const msg1 = {
    command: 'REQ_PARTNER_DATA'
};
const msg2 = {
    command: 'IND_PARTNER_DATA',
    instanceName: 'someName',
    password: 'someSaltedAndHashedPasswort',
    personHash: 'someHash'
};
const msg3 = {
    command: 'CONF_PARTNER_DATA',
    instanceName: 'myName',
    password: 'mySaltedAndHashedPasswort',
    personHash: 'myHash'
};
const iAm = {};
let myChumObj = {}; //one per connection
let myFriend = {}; //com partner
/**
 * @param {SHA256Hash} personIdHash
 * @returns {Promise.<{status:number, body:(SHA256Hash[]|string)}>} The returned promise never
 * rejects, instead it resolves with an appropriate HTTP error code.
 */
const listObjectsFn = async function (
    personIdHash: SHA256Hash
): Promise<SHA256Hash[] | string> {
    let accessibleHashes: SHA256Hash[];

    try {
        accessibleHashes = await StorageAccess.findAccessibleObjHashes(personIdHash);
    } catch (err) {
        MessageBus.send('error', err);
        return 'INTERNAL ERROR';
    }

    return accessibleHashes;
};

/**
 * @param {SHA256Hash} personIdHash
 * @param {string} [path=''] One or more SHA-256 hashes separated by "-"
 * @returns {Promise.<{status:number, body:string}>} The returned promise never rejects, instead
 * it resolves with an appropriate HTTP error code.
 */
const getObjectFn = async function (
    personIdHash: SHA256Hash,
    path: string = ''
): Promise<string | stream$Readable> {
    // Either one hash or a number of hashes separated by "-", with the access-granting
    // object (hash) in first position and the dependent/linked object or file (hash) linked
    // from the first object in last position, which is the one we are going to return.
    const parts: SHA256Hash[] = path.split('-');

    if (!parts.every((part: string) => CRYPTO_HASH_RE.test(part))) {
        return 'BAD REQUEST: Invalid hash(es)';
    }

    // The actual object the client wants.
    const objHash: SHA256Hash = parts[parts.length - 1];

    let hasAccess: boolean;

    try {
        hasAccess = await StorageAccess.hasPathAccess(personIdHash, parts);
    } catch (err) {
        // Note: I used to send back FileNotFoundError if that occurred, but it reveals
        // information. A legitimate Chum client should only ask for hashes it received
        // through "/listObjects".
        MessageBus.send('error', err);
        return 'INTERNAL ERROR';
    }

    if (hasAccess) {
        let type: OneObjectTypeNames | 'BINARY';

        try {
            type = await StorageBaseCommon.getFileType(objHash);
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return 'NOT FOUND';
            } else {
                MessageBus.send('error', err);
                return 'INTERNAL ERROR';
            }
        }

        // No try/catch: If that file does not exist the getFileType() operation will
        // already have failed.
        const readableStream: stream$Readable = StorageRawFiles.getReadStream(objHash);

        if (type !== 'BINARY') {
            readableStream.setEncoding('utf8');
        }

        return readableStream;
    }

    return 'UNAUTHORIZED';
};

const onMessage = async data => {
    //some times we get buffers support later.
    if (typeof data === 'string'){
        data = JSON.parse(data);
    }

    if (data.type === 'utf8') {
        console.log('Received: \'' + data.utf8Data + '\'');
    }
    if (data.command === msg1.command) {
        console.log('received command to send data');
        const tmpMe = Object.assign({}, iAm);
        console.log(tmpMe);
        tmpMe.command = msg2.command;
        Connection.send(JSON.stringify(tmpMe));
    }
    if (data.command === msg2.command) {
        console.log('received partner data');

        myFriend = data;
        // now build chum object
        const initialChumObj: ChumObj = {
            type: 'Chum',
            name: iAm.chumName,
            instance: [
                iAm.instanceName,
                myFriend.instanceName
            ],
            person: [
                iAm.personHash,
                myFriend.personHash
            ],
            password: [
                iAm.personPassword,
                myFriend.personPassword
            ],
            host: [
                '127.0.0.1',
                '127.0.0.1'
            ],
            port: [
                8080,
                8080
            ]
        };
        try {
            const chumObjResult = await Storage.createSingleObjectThroughPlan({module: 'lib/identity'},
                initialChumObj);
            Connection.send(JSON.stringify(chumObjResult.obj));
        } catch (err) {
            console.log("one error");
            console.log("error");
        };
        /*
        const syncResult: VersionedObjectResult<ChumObj> = (await Storage.createSingleObjectThroughPlan(
            {module: '@module/chum-sync'},
            chumObjResult.obj,
            iAm.instanceName,
            // Dummy: We want a new object being written each time because a Chum object has an
            // implicit dependency on the time when it is run.
            Date.now()
        ): VersionedObjectCreateResult<ChumObj>);

        MessageBus.send('log', `New Chum object result: ${JSON.stringify(syncResult, null, 4)}`);
        */

    }

    if (data.type === 'Chum') {
        console.log('got chum object');
        data.person.forEach(personHash => {
            if(personHash !== iAm.personHash){
                listObjectsFn(personHash)
                .then(accessibleHashes => {
                    console.log(accessibleHashes);
                }).catch(err => console.log(err));
            }
        });
    }
};


/**
 * The Chum-server listens on the given port for connections from a Chum-client. Upon connecting
 * the client should supply the ID (hash) and the password for the user it is connecting as. The
 * Chum server is going to locate all objects that that user (ID) has been granted access to.
 * 1) Login to server
 * 2) Get list of accessible objects
 * 3) For each object
 *    - Check if it already exists, if not
 *    - Retrieve the object
 *    - Retrieve all objects pointed to or referenced by this object
 *
 * <b>Coding Style:</b>
 * This function provides a lexical per-function scope for an entire Chum client (vs. module
 * scope, or no scope and everything is given to individual functions as parameters). Also see
 * comment "GLOBAL VARIABLE ALERT" inside the function.
 * @param {string} host The remote server to connect to
 * @param {number} port The remote port to connect to on the server
 * @param {SHA256Hash} personHash
 * @param {string} personPassword
 * @param {string} remoteInstanceName
 * @returns {Promise.<LinkObj[]>}
 */
module.exports.runChumClient = function (
    chumName: string,
    host: string,
    instanceName: string,
    ownerPersonHash: SHA256Hash,
    ownerPassword: string,
    port: number
) {
    iAm.chumName = chumName;
    iAm.instanceName = instanceName;
    iAm.personHash = ownerPersonHash;
    iAm.personPassword = ownerPassword;
    console.log('I am' + JSON.stringify(iAm));

    const ws = new WebSocket(`ws://localhost:8080/One`);

    ws.on('open', function open() {
        console.log('WebSocket Client Connected');
        Connection = ws;

        //register at communication server
        ws.send(chumName + ';' + ownerPersonHash);

        //request partner data.
        ws.send(JSON.stringify(msg1));
    });

    ws.on('close', function close() {
        console.log('disconnected');
    });

    ws.on('message', onMessage);
};
