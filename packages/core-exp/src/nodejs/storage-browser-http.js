/* eslint-disable no-console */
// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from '../object-recipes';

type paramsT = {
    user?: string,
    password?: string,
    object?: string,
    path?: string,
    token?: string
};

const koa = require('koa');

const MessageBus = require('../message-bus.js').create('chum-server-http');
const StorageBase = require('./storage-base.js');
// const StorageBaseCommon = require('../storage-base-common.js');
// const StorageUnversionedObjects = require('../storage-unversioned-objects.js');
// const StorageStreams = require('./storage-streams.js');
//
// const CRYPTO_HASH_RE = require('../storage-base-common.js').CRYPTO_HASH_RE;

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

const errorFn = function (error: Error): {status: number, body: string} {
    return {
        status: STATUS_CODES.INTERNAL_ERROR,
        body: `Internal error: ${error.name} ${error.message}`
    };
};

const listObjectsFn = async function (): Promise<{status: number, body: string}> {
    let allHashes: SHA256Hash[];

    try {
        allHashes = await StorageBase.listAllObjectHashes();
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    return {
        status: STATUS_CODES.OK,
        body: JSON.stringify(allHashes)
    };
};

/**
 * The webserver listens on the given port for connections from a browser.
 * @param {number} port The local port to listen on for connections from the client
 * @returns {Promise.<undefined>}
 */
module.exports.runWebServer = function (port: number): Promise<void> {
    return new Promise((resolve, reject) => {
        /**
         * @type {(Application|EventEmitter)}
         */
        const app = new koa();

        app.on('error', (err: Error) => {
            reject(err);
        });

        MessageBus.send('log', `Starting webserver on port ${port}`);

        const server: net$Server = app.listen(port);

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

                case '/listObjects': {
                    const {status, body} = await listObjectsFn().catch(errorFn);
                    ctx.response.status = status;
                    ctx.response.type = CONTENT_TYPES.JSON;
                    ctx.response.body = body;
                    break;
                }

                case '/getObject': {
                    // const {status, body} = await getObjectFn(
                    //     personHash, params.token, params.path
                    // ).catch(errorFn);
                    // ctx.response.status = status;
                    // ctx.response.type = CONTENT_TYPES.PLAIN;
                    // ctx.response.body = body;
                    break;
                }

                case '/done': {
                    // Set header field: By default connections are "keep-alive". We want to
                    // close the connection after finishing this request though and shut down
                    // the web server.
                    ctx.set('Connection', 'close');

                    ctx.response.status = STATUS_CODES.OK;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = 'Connection closed, webserver is going to exit.';

                    // Asynchronous - All currently open connections including the one we
                    // are in here are finished before the server is actually shut down.
                    server.close(() => {
                        resolve();
                    });

                    break;
                }

                default:
                    ctx.response.status = STATUS_CODES.NOT_FOUND;
                    ctx.response.type = CONTENT_TYPES.PLAIN;
                    ctx.response.body = 'BAD REQUEST';
                    break;

            }
        });
    });
};
