// @flow
'use strict';

/**
 * <b>THIS MODULE IS ONLY AVAILABLE ON NODE.JS</b>
 *
 * Example usage:
 *
 * Create a new project that includes the ONE package. Create a main application `.js` file:
 *
 * ```javascript
 * 'use strict';
 *
 * // This module captures log messages from the MessageBus and writes them to the console
 * require('One/lib/logger.js').start();
 *
 * const MessageBus = require('One/lib/message-bus.js').create('main');
 * const Instance = require('One/lib/instance.js');
 * const JSONServer = require('One/lib/system/json-server.js');
 *
 * const run = async function () {
 *     await Instance.init({
 *         email: 'user@bar.com',
 *         instanceName: 'MyONEApp',
 *         directory: '/path/to/my/ONE/storage'
 *     });
 *     await JSONServer.runJSONServer();
 * };
 *
 * run()
 * .catch(err =>
 *     MessageBus.send('error', err)
 * );
 * ```
 *
 * This module implements a <a href="http://koajs.com/">koa</a> based node.js server that responds
 * to requests for ONE objects addressed by their SHA-256 by converting the microdata of the object
 * to JSON
 * (a direct string-to-string conversion) and returning this as response.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypeNamesAndBinary, SHA256Hash} from '../object-recipes';

const fs = require('fs');

// Direct import of the used function because "path" already is a local variable at the location
// where this is used.
const pathJoin = require('path').join;

const koa = require('koa');

const MessageBus = require('../message-bus.js').create('json-server');
const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');
const MicrodataToJSON = require('../microdata-to-json.js');

const BINARY = require('../object-recipes.js').BINARY;

const ensureHash = require('../type-checks.js').ensureHash;

// The reason for using constants is 1) Easier editing of string constants used more than once,
// 2) JS minifiers can reduce the size of variables but not of static strings.
// Binary responses are for BLOB objects, plain text responses are for ONE microdata objects
// and for error messages, JSON responses is to return structured data to the client.
const CONTENT_TYPES = {
    BIN: 'application/octet-stream',
    PLAIN: 'text/plain; charset=utf-8',
    JSON: 'application/json; charset=utf-8'
};

const STATUS_CODES = {
    OK: 200,
    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    NOT_FOUND: 404,
    INTERNAL_ERROR: 500
};

module.exports.STATUS_CODES = STATUS_CODES;

const MESSAGES = {
    LOGGED_IN: 'LOGGED IN',
    BAD_REQUEST: 'BAD REQUEST',
    NOT_FOUND: 'NOT FOUND',
    UNAUTHORIZED: 'UNAUTHORIZED',
    DONE: 'DONE',
    INTERNAL_ERROR: 'INTERNAL SERVER ERROR'
};

type paramsT = {
    user?: string,
    password?: string,
    object?: string,
    path?: string,
    token?: string
};

/**
 * The Chum-server listens on the given port for connections from a Chum-client. Upon connecting
 * the client should supply the ID (hash) and the password for the user it is connecting as. The
 * Chum server is going to locate all objects that that user (ID) has been granted access to.
 * @param {number} [port=8000] The local port to listen on for connections from the client
 * @returns {Promise.<undefined>} Returns a promise that resolves when the server is closed.
 */
module.exports.runJSONServer = function (
    port: number = 8000
): Promise<void> {
    /**
     * @param {SHA256Hash} objHash
     * @returns {Promise.<{status:number, body:string}>} The returned promise never rejects, instead
     * it resolves with an appropriate HTTP error code.
     */
    const getObjectFn = async function (
        objHash: SHA256Hash
    ): Promise<{status: number, body: string | fs.ReadStream}> {
        let type: OneObjectTypeNamesAndBinary;

        try {
            type = await StorageBaseCommon.getFileType(objHash);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (type === BINARY) {
            return {
                status: STATUS_CODES.OK,
                type: CONTENT_TYPES.BIN,
                body: fs.createReadStream(
                    pathJoin(StorageBase.STORAGE_DIR.objects, objHash)
                )
            };
        } else {
            let microdata: string;

            try {
                microdata = await StorageBase.readUTF8TextFile(objHash);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }

            return {
                status: STATUS_CODES.OK,
                type: CONTENT_TYPES.JSON,
                body: MicrodataToJSON.convert(microdata)
            };

        }
    };

    return new Promise((resolve, reject): void => {
        /**
         * @type {(Application|EventEmitter)}
         */
        const app = new koa();

        app.on('error', (err: Error): void => {
            reject(err);
        });

        MessageBus.send('log', `Starting Chum server on port ${port}`);

        const server: net$Server = app.listen(port);

        //noinspection FunctionWithInconsistentReturnsJS
        app.use(async (ctx, next): Promise<void> => {
            const params: paramsT = ctx.request.query;

            MessageBus.send('log', `HTTP ${ctx.request.path}`, params);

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

                case '/getObject.json':
                    try {
                        const hash: SHA256Hash = ensureHash(params.path);
                        const {status, body} = await getObjectFn(hash);
                        ctx.response.status = status;
                        ctx.response.type = CONTENT_TYPES.JSON;
                        ctx.response.body = body;
                    } catch (err) {
                        MessageBus.send('error', err);
                        ctx.response.status = STATUS_CODES.INTERNAL_ERROR;
                        ctx.response.type = CONTENT_TYPES.JSON;
                        ctx.response.body = MESSAGES.INTERNAL_ERROR;
                    }

                    break;

                case '/done': {
                    // Set header field: By default connections are "keep-alive". We want to
                    // close the connection after finishing this request though and shut down
                    // the web server.
                    ctx.set('Connection', 'close');
                    ctx.response.status = STATUS_CODES.OK;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = 'DONE';

                    // Asynchronous - All currently open connections including the one we
                    // are in here are finished before the server is actually shut down.
                    server.close((): void => {
                        resolve();
                    });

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
