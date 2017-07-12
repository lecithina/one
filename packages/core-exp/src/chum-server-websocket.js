// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash, LinkObj} from './object-recipes';
//import type {VersionedObjectResult} from './storage';

export type WSChumServer = {|
    nrConnected: () => number,
    onerror: null | (err: Error) => void,
    close: () => void
|};

// See https://github.com/uWebSockets/bindings/blob/master/nodejs/src/uws.js#L397
type VerifyClientInfo = {|
    origin: string,
    secure: boolean,
    req: http$IncomingMessage
|};

const WebSocketServer = require('ws');

const MessageBus = require('./message-bus.js').create('chum-server-websocket');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageRawFiles = require('./system/storage-raw-files.js');
const StorageAccess = require('./storage-access.js');

const CRYPTO_HASH_RE = StorageBaseCommon.CRYPTO_HASH_RE;

// Store a pointer to the WebSocketServer instance - there can be only one
let WssGlobal;

/**
 * @param {string} receivedPersonHash
 * @param {string} receivedPassword
 * @returns {Promise.<string>} The returned promise never rejects,
 * instead it resolves with an appropriate HTTP error code.
 */
const loginFn = async function (
    receivedPersonHash: ?SHA256Hash,
    receivedPassword: ?string
): Promise<string> {
    if (receivedPersonHash && CRYPTO_HASH_RE.test(receivedPersonHash)) {
        try {
            const obj: OneObjectTypes = await StorageUnversionedObjects.getObjectAsObject(
                receivedPersonHash
            );
            if (obj.type !== 'Person') {
                return 'NOT FOUND';
            }
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return 'NOT FOUND';
            } else {
                MessageBus.send('error', err);
                return 'INTERNAL ERROR';
            }
        }

        if (receivedPassword === 'FIXME') {
            return 'LOGGED IN';
        }
    }

    return 'UNAUTHORIZED';
};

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

/**
 * @param {Object} request
 * @returns {Promise.<{status:number, body:string, transferList:(OneObjectType[]|undefined)}>} The
 * returned
 * promise never rejects, instead it resolves with an appropriate HTTP error code.
 */
const closeFn = function (
    request: http$IncomingMessage
): Promise<string | Array<LinkObj>> {
    //noinspection FunctionWithInconsistentReturnsJS
    return new Promise(resolve => {
        // Receiving POST data: UTF-8 string with JSON encoded array of Link objects.

        // Maximum POST data size : 64 MB (arbitrary, but better than not having a limit)
        const MAX_SIZE = 67108864;

        let rawPostData: string = '';

        // This ensures the chunks are UTF-8 strings (instead of Buffers).
        request.setEncoding('utf8');

        request.on('data', (chunk: string) => {
            if (rawPostData.length + chunk.length > MAX_SIZE) {
                MessageBus.send('alert', `More than ${MAX_SIZE} data in POST data`);
                resolve(`BAD REQUEST: More than ${MAX_SIZE} data in POST data`);
            } else {
                rawPostData += chunk;
            }
        });

        request.on('error', (err: Error) => {
            MessageBus.send('alert', `Error while receiving POST data: ${
                JSON.stringify(err, Reflect.ownKeys(err), 4)
                }`);
            resolve('BAD REQUEST: Error while receiving POST data');
        });

        request.on('end', () => {
            let data: Array<LinkObj>;

            try {
                data = JSON.parse(rawPostData);
                resolve(data);
            } catch (err) {
                MessageBus.send('alert', `Error JSON.parsing transfer list ${
                    JSON.stringify(err, Reflect.ownKeys(err), 4)
                    }`);
                resolve('BAD REQUEST : Invalid JSON POST data');
            }
        });
    });
};

const getMessageFn = (ws: WebSocket, state: Object) => (ev: MessageEvent): void => {
    const message: mixed = ev.data;

    if (state.loggedIn) {
        // We expect either
        // 1) a string with a command or a ONE object as a UTF-8 microdata string, or
        // 2) an ArrayBuffer as part of a binary stream that we need to assemble

    } else if (typeof message === 'string') {
        // Expect login data
        const loginResult = loginFn(message);
    } else {
        state.invalidRequestsCount += 1;
        ws.send('INVALID');
        if (state.invalidRequestsCount > 3) {
            // Enough is enough
            ws.close();
        }
    }
};

/**
 * The Chum server listens on the given port for connections from Chum clients. Upon connecting
 * the client should supply the ID (hash) and the password for the user it is connecting as. The
 * Chum server is going to locate all objects that that user (ID) has been granted access to,
 * send this list to the client and send those files that the client actually requests. Those
 * requests will also be for files accessible <i>indirectly</i> through the top-level objects to
 * which they have access because they reference them (this is recursive, several levels of
 * indirection are possible). The server checks the access rights before sending files to the
 * client.
 * @param {number} port The local port to listen on for connections from the client
 * @param {string} localInstanceName
 * @returns {WSChumServer}
 */
module.exports.startChumServer = function (
    port: number,
    localInstanceName: string
): WSChumServer {
    // EventEmitter plus broadcast(), close(), clients
    // noinspection JSUnusedGlobalSymbols
    WssGlobal = new WebSocketServer.Server({
        verifyClient: (info: VerifyClientInfo): boolean => {
            //console.log('VERIFY', JSON.stringify(info.req.headers), info.req.method,
            // info.req.url);
            return true;
        },
        maxPayload: Infinity,
        port
    });

    // Just some statistics, in case the GUI wants to show this value. TODO We might want to add
    // WHO is actually connected. The user can then decide if they want to force-close a
    // connection, or if they want to shutdown the server depending on who and/or how many still
    // are connected.
    let connectionCount = 0;

    // noinspection JSUnusedGlobalSymbols
    const apiObj: WSChumServer = {
        nrConnected: () => connectionCount,
        onerror: null,  // Placeholder: The caller can attach a callback
        close: () => WssGlobal.close()
    };

    WssGlobal.on('connection', (ws: WebSocket) => {
        connectionCount += 1;

        // A per-connection-global object that is available to all the connection's callbacks.
        // Through this Map we can maintain server-side state between the various requests
        // belonging to this connection. The equivalent for an HTTP webserver could be a storage
        // storing server-side state data for each connection cookie.
        // Also set an initial logged-in state.
        const state = {
            loggedIn: false
        };

        // WS: external, onmessage, onclose, onping, onpong, onopen, onerror,
        // OPEN, CLOSED, readyState, ping(), terminate(), send(), close()
        ws.onclose = () => {
            MessageBus.send('log', `Connection ${connectionCount} closed`);
            connectionCount -= 1;
        };
        ws.onmessage = getMessageFn(ws, state);
        ws.onerror = (err: Event): void => {
            ws.close();
            MessageBus.send('error', err);
            if (typeof apiObj.onerror === 'function') {
                // Flow workaround
                apiObj.onerror(((err: any): Error));
            }
        };
    });

    WssGlobal.on('error', (err: Error) => {
        MessageBus.send('error', err);
        if (typeof apiObj.onerror === 'function') {
            apiObj.onerror(err);
        }
    });

    return apiObj;
};
