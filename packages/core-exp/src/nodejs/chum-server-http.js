// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNames, OneObjectTypes, SHA256Hash, LinkObj} from '../object-recipes';
import type {SystemReadStream} from '../storage';

type paramsT = {
    user?: string,
    password?: string,
    object?: string,
    path?: string,
    token?: string
};

const fs = require('fs');

// Direct import of the used function because "path" already is a local variable at the location
// where this is used.
const pathJoin = require('path').join;

const koa = require('koa');

const MessageBus = require('../message-bus.js').create('chum-server-http');
const CryptoHelpers = require('./crypto-helpers.js');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageUnversionedObjects = require('../storage-unversioned-objects.js');
const StorageBase = require('./storage-base.js');
const StorageAccess = require('../storage-access.js');

const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

/**
 * The reason for using constants is 1) Easier editing of string constants used more than once,
 * 2) JS minifiers can reduce the size of variables but not of static strings.
 * Binary responses are for BLOB objects, plain text responses are for ONE microdata objects
 * and for error messages, JSON responses is to return structured data to the client.
 * @type {{BIN: 'application/octet-stream', PLAIN: 'text/plain', JSON: 'application/json'}}
 */
const CONTENT_TYPES = {
    BIN: 'application/octet-stream',
    PLAIN: 'text/plain; charset=utf-8',
    JSON: 'application/json; charset=utf-8'
};

/**
 * @type {{OK:number, BAD_REQUEST:number, UNAUTHORIZED:number, NOT_FOUND:number,
 *     INTERNAL_ERROR:number}}
 */
const STATUS_CODES = {
    OK: 200,
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    NOT_FOUND: 404,
    INTERNAL_ERROR: 500
};

module.exports.STATUS_CODES = STATUS_CODES;

/**
 * @type {{LOGGED_IN:'LOGGED IN', BAD_REQUEST:'BAD REQUEST', NOT_FOUND:'NOT FOUND',
 *     UNAUTHORIZED:'UNAUTHORIZED', DONE:'DONE', INTERNAL_ERROR:'INTERNAL ERROR'}}
 */
const MESSAGES = {
    LOGGED_IN: 'LOGGED IN',
    BAD_REQUEST: 'BAD REQUEST',
    NOT_FOUND: 'NOT FOUND',
    UNAUTHORIZED: 'UNAUTHORIZED',
    DONE: 'DONE',
    INTERNAL_ERROR: 'INTERNAL SERVER ERROR'
};

// The token is set by "/login". Every function other than "/ping" and "/login" has to
// present this exact random token string.
let originalToken: ?string;

/**
 * @param {SHA256Hash} personHash
 * @param {string} personPassword
 * @param {SHA256Hash} receivedPersonHash
 * @param {string} receivedPassword
 * @returns {Promise.<{status:number, body:(Object|string)}>} The returned promise never rejects,
 * instead it resolves with an appropriate HTTP error code.
 */
const loginFn = async function (
    personHash: SHA256Hash,
    personPassword: string,
    receivedPersonHash: ?string,
    receivedPassword: ?string
): Promise<{status: number, body: Object | string}> {
    try {
        const obj: OneObjectTypes = await StorageUnversionedObjects.getObjectAsObject(personHash);

        if (obj.type !== 'Person') {
            return {
                status: STATUS_CODES.NOT_FOUND,
                body: MESSAGES.NOT_FOUND
            };
        }
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return {
                status: STATUS_CODES.NOT_FOUND,
                body: MESSAGES.NOT_FOUND
            };
        } else {
            MessageBus.send('error', err);
            return {
                status: STATUS_CODES.INTERNAL_ERROR,
                body: MESSAGES.INTERNAL_ERROR
            };
        }
    }

    if (receivedPersonHash === personHash && receivedPassword === personPassword) {
        // Assign to an "instance variable" for persistence.
        originalToken = CryptoHelpers.createRandomHexString();

        return {
            status: STATUS_CODES.OK,
            body: {
                token: originalToken,
                message: MESSAGES.LOGGED_IN
            }
        };
    }

    return {
        status: STATUS_CODES.UNAUTHORIZED,
        body: MESSAGES.UNAUTHORIZED
    };
};

/**
 * @param {SHA256Hash} personIdHash
 * @param {string} token
 * @returns {Promise.<{status:number, body:(SHA256Hash[]|string)}>} The returned promise never
 * rejects, instead it resolves with an appropriate HTTP error code.
 */
const listObjectsFn = async function (
    personIdHash: SHA256Hash,
    token: ?string
): Promise<{status: number, body: SHA256Hash[] | string}> {
    // NOTE: The (!token) check forces the caller to provide *something*. This prevents a match
    // when no originalToken has been created yet (no call to /login) and the caller simply
    // leaves out the token, in which case the === comparison would succeed.
    if (typeof token !== 'string' || token !== originalToken) {
        return {
            status: STATUS_CODES.UNAUTHORIZED,
            body: MESSAGES.UNAUTHORIZED
        };
    }

    let accessibleHashes: SHA256Hash[];

    try {
        accessibleHashes = await StorageAccess.findAccessibleObjHashes(personIdHash);
    } catch (err) {
        MessageBus.send('error', err);
        return {
            status: STATUS_CODES.INTERNAL_ERROR,
            body: MESSAGES.INTERNAL_ERROR
        };
    }

    return {
        status: STATUS_CODES.OK,
        body: accessibleHashes
    };
};

/**
 * @param {SHA256Hash} personHash
 * @param {string} [token]
 * @param {string} [path=''] One or more SHA-256 hashes separated by "-"
 * @returns {Promise.<{status:number, body:string}>} The returned promise never rejects, instead
 * it resolves with an appropriate HTTP error code.
 */
const getObjectFn = async function (
    personHash: SHA256Hash,
    token: ?string,
    path: string = ''
): Promise<{status: number, body: string | SystemReadStream}> {
    if (token === undefined || token !== originalToken) {
        return {
            status: STATUS_CODES.UNAUTHORIZED,
            body: MESSAGES.UNAUTHORIZED
        };
    }

    // Either one hash or a number of hashes separated by "-", with the access-granting
    // object (hash) in first position and the dependent/linked object or file (hash) linked
    // from the first object in last position, which is the one we are going to return.
    const parts: SHA256Hash[] = path.split('-');

    if (!parts.every((part: string) => CRYPTO_HASH_RE.test(part))) {
        return {
            status: STATUS_CODES.BAD_REQUEST,
            body: MESSAGES.BAD_REQUEST + ': Invalid hash(es)'
        };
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
        return {
            status: STATUS_CODES.INTERNAL_ERROR,
            body: MESSAGES.INTERNAL_ERROR
        };
    }

    if (hasAccess) {
        let type: OneObjectTypeNames | 'BINARY';

        try {
            type = await StorageBaseCommon.getFileType(objHash);
        } catch (err) {
            if (err.name === 'FileNotFoundError') {
                return {
                    status: STATUS_CODES.NOT_FOUND,
                    body: MESSAGES.NOT_FOUND
                };
            } else {
                MessageBus.send('error', err);
                return {
                    status: STATUS_CODES.INTERNAL_ERROR,
                    body: MESSAGES.INTERNAL_ERROR
                };
            }
        }

        // No try/catch: If that file does not exist the getFileType() operation will
        // already have failed.
        const readableStream: fs.ReadStream = fs.createReadStream(
            pathJoin(StorageBase.STORAGE_DIR.objects, objHash)
        );

        if (type !== 'BINARY') {
            readableStream.setEncoding('utf8');
        }

        return {
            status: STATUS_CODES.OK,
            type: type === 'BINARY' ?
                CONTENT_TYPES.BIN :
                CONTENT_TYPES.PLAIN,
            body: readableStream
        };
    }

    return {
        status: STATUS_CODES.UNAUTHORIZED,
        body: MESSAGES.UNAUTHORIZED
    };
};

/**
 * @param {Object} request
 * @param {string} token
 * @returns {Promise.<{status:number, body:string, transferList:(OneObjectType[]|undefined)}>} The
 * returned
 * promise never rejects, instead it resolves with an appropriate HTTP error code.
 */
const closeFn = function (
    request: http$IncomingMessage,
    token: ?string
): Promise<{status: number, body: string, clientTransferList?: Array<LinkObj>}> {
    //noinspection FunctionWithInconsistentReturnsJS
    return new Promise(resolve => {
        if (token !== originalToken) {
            return resolve({
                status: STATUS_CODES.UNAUTHORIZED,
                body: MESSAGES.UNAUTHORIZED
            });
        }

        // Receiving POST data: UTF-8 string with JSON encoded array of Link objects.

        // Maximum POST data size : 64 MB (arbitrary, but better than not having a limit)
        const MAX_SIZE = 67108864;

        let rawPostData: string = '';

        // This ensures the chunks are UTF-8 strings (instead of Buffers).
        request.setEncoding('utf8');

        request.on('data', (chunk: string) => {
            if (rawPostData.length + chunk.length > MAX_SIZE) {
                MessageBus.send('alert', `More than ${MAX_SIZE} data in POST data`);
                resolve({
                    status: STATUS_CODES.BAD_REQUEST,
                    body: MESSAGES.BAD_REQUEST + `: More than ${MAX_SIZE} data in POST data`
                });
            } else {
                rawPostData += chunk;
            }
        });

        request.on('error', (err: Error) => {
            MessageBus.send('alert', `Error while receiving POST data: ${
                JSON.stringify(err, Reflect.ownKeys(err), 4)
                }`);
            resolve({
                status: STATUS_CODES.BAD_REQUEST,
                body: MESSAGES.BAD_REQUEST + ': Error while receiving POST data'
            });
        });

        request.on('end', () => {
            let data: Array<LinkObj>;

            try {
                data = JSON.parse(rawPostData);
            } catch (err) {
                MessageBus.send('alert', `Error JSON.parsing transfer list ${
                    JSON.stringify(err, Reflect.ownKeys(err), 4)
                    }`);
                resolve({
                    status: STATUS_CODES.BAD_REQUEST,
                    body: MESSAGES.BAD_REQUEST + ': Invalid JSON POST data'
                });
            }

            resolve({
                status: STATUS_CODES.OK,
                body: MESSAGES.DONE,
                clientTransferList: data
            });
        });
    });
};

/**
 * The Chum-server listens on the given port for connections from a Chum-client. Upon connecting
 * the client should supply the ID (hash) and the password for the user it is connecting as. The
 * Chum server is going to locate all objects that that user (ID) has been granted access to.
 * @param {string} host The remote client to accept connections from
 * @param {number} port The local port to listen on for connections from the client
 * @param {SHA256Hash} personHash
 * @param {string} personPassword
 * @param {string} localInstanceName
 * @returns {Promise.<LinkObj[]>}
 */
module.exports.runChumServer = function (
    host: string,
    port: number,
    personHash: SHA256Hash,
    personPassword: string,
    localInstanceName: string
): Promise<Array<LinkObj>> {
    return new Promise((resolve, reject) => {
        /**
         * @type {(Application|EventEmitter)}
         */
        const app = new koa();

        app.on('error', (err: Error) => {
            reject(err);
        });

        MessageBus.send('log', `Starting Chum server on port ${port}`);

        const server: net$Server = app.listen(port);

        //noinspection FunctionWithInconsistentReturnsJS
        app.use(async (ctx, next) => {
            const params: paramsT = ctx.request.query;

            MessageBus.send('log', `HTTP ${ctx.request.path}, ${JSON.stringify(params)}`);

            // request.query  Get parsed query-string, returning an empty object when no
            //     query-string is present. Example: {"password":"pass","user":"myself"}
            // request.path Example: "/foobar"
            // response.body=  Set response body to one of the following:
            //     string written
            //     Buffer written
            //     Stream piped
            // response.type=      Set response Content-Type via mime string or file extension.
            //     this.type = 'text/plain; charset=utf-8';
            //     this.type = 'blob'

            switch (ctx.request.path) {

                case '/ping': {
                    ctx.response.status = STATUS_CODES.OK;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = localInstanceName;
                    break;
                }

                case '/login': {
                    const {status, body} = await loginFn(
                        personHash,
                        personPassword,
                        params.user,
                        params.password
                    );

                    ctx.response.status = status;
                    ctx.response.type = CONTENT_TYPES.JSON;
                    ctx.response.body = JSON.stringify(body);

                    if (status === STATUS_CODES.NOT_FOUND || status === STATUS_CODES.INTERNAL_ERROR) {
                        // Set header field: By default connections are "keep-alive". We want to
                        // close the connection after finishing this request though and shut down
                        // the web server.
                        ctx.set('Connection', 'close');

                        // Asynchronous - All currently open connections including the one we
                        // are in here are finished before the server is actually shut down.
                        server.close(() => {
                            resolve([]);
                        });
                    }
                    break;
                }

                case '/listObjects': {
                    const {status, body} = await listObjectsFn(personHash, params.token);
                    ctx.response.status = status;
                    ctx.response.type = CONTENT_TYPES.JSON;
                    ctx.response.body = JSON.stringify(body);
                    break;
                }

                case '/getObject': {
                    const {status, body} = await getObjectFn(personHash, params.token, params.path);
                    ctx.response.status = status;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = body;
                    break;
                }

                case '/done': {
                    const {status, body, clientTransferList} = await closeFn(
                        ctx.req,
                        params.token
                    );

                    // Set header field: By default connections are "keep-alive". We want to
                    // close the connection after finishing this request though and shut down
                    // the web server.
                    ctx.set('Connection', 'close');

                    ctx.response.status = status;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = body;

                    if (status === STATUS_CODES.OK) {
                        // Asynchronous - All currently open connections including the one we
                        // are in here are finished before the server is actually shut down.
                        server.close(() => {
                            if (Array.isArray(clientTransferList)) {
                                resolve(clientTransferList);
                            } else {
                                reject(new Error('No transfer-list (or not an array)'));
                            }
                        });
                    }
                    break;
                }

                default:
                    ctx.response.status = STATUS_CODES.NOT_FOUND;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = MESSAGES.BAD_REQUEST;
                    break;

            }
        });
    });
};
