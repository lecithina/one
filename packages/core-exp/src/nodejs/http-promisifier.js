// @flow
'use strict';

/**
 * This module provides a "promisified" interface to node.js's `http.request` function.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {FileCreationResult} from '../storage';

/**
 * Options object for the {@link module:http-promisifier|http-promisifier} module's methods. The
 * options are passed to the node.js method
 * {@link https://nodejs.org/api/http.html#http_http_request_options_callback|`http.request()`}.
 * @global
 * @typedef {Object} RequestOptions
 * @property {string} hostname
 * @property {number} [port]
 * @property {string} path
 * @property {("GET"|"POST")} [method]
 * @property {Object} [headers]
 * @property {number} [timeout]
 * @property {http$Agent} [agent]
 */
export type RequestOptions = {|
    hostname: string,
    port?: number,
    path: string,
    method?: 'GET' | 'POST',
    headers?: Object,
    timeout?: number,
    agent?: http$Agent
|};

const http = require('http');

const StorageStreams = require('./storage-streams.js');

/**
 * @extends Error
 * @property {'ConnectError'} name
 */
class ConnectError extends Error {
    constructor (err: ErrnoError) {
        super(err);
        this.name = 'ConnectError';
    }
}

module.exports.ConnectError = ConnectError;

const ERRORS = {
    '400': 'BAD REQUEST',
    '401': 'UNAUTHORIZED',
    '404': 'NOT FOUND',
    '500': 'INTERNAL SERVER ERROR'
};

/**
 * @extends Error
 * @property {number} statusCode
 * @property {RequestOptions} options
 */
class HttpError extends Error {
    statusCode: number;
    options: RequestOptions;

    constructor (statusCode: number, options: RequestOptions) {
        super(ERRORS[statusCode.toString()] || 'Request failed');
        this.name = 'HttpError';
        this.statusCode = statusCode;
        this.options = options;
    }
}

module.exports.HttpError = HttpError;

const keepAliveAgent: http$Agent = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 5000,
    maxFreeSockets: 4,
    maxSockets: 4
});

/**
 * Perform a GET or a POST request to the location specified in the `options` object.
 * @param {RequestOptions} options This is passed to the node.js method
 * {@link https://nodejs.org/api/http.html#http_http_request_options_callback|`http.request()`}.
 * @param {Object} [postData] If this is non-empty the request method changes from GET to POST
 * and the value is JSON.stringify()-ed and POST-ed to the server.
 * @returns {Promise.<string|Object>}
 */
module.exports.request = function (options: RequestOptions, postData?: *): Promise<*> {
    return new Promise((resolve, reject): void => {
        options.timeout = options.timeout === undefined ? 4000 : options.timeout;
        options.agent = keepAliveAgent;

        if (postData !== undefined) {
            options.method = 'POST';
            options.headers = options.headers || {};
            options.headers['Content-Type'] = 'application/json; charset=utf-8';
        }

        const req: http$ClientRequest = http.request(options, (res: http$IncomingMessage): void => {
            // Possible values from a ONE Chum server:
            // 200 OK
            // 400 BAD REQUEST
            // 401 UNAUTHORIZED
            // 404 NOT FOUND
            // 500 INTERNAL SERVER ERROR
            if (res.statusCode === 200) {
                res.setEncoding('utf8');

                let rawData: string = '';

                res.on('data', (chunk: string): void => {
                    rawData += chunk;
                });

                res.on('end', (): void => {
                    resolve(
                        // Example: "application/json; charset=utf-8"
                        res.headers['content-type'].includes('application/json') ?
                            // NOTE: Because Javascript defines object property iteration to be
                            // done in insertion order the client parsing the JSON will get the
                            // exact same object with the same insertion order. This is
                            // important when we POST data that ends up in ONE object microdata.
                            JSON.parse(rawData) :
                            rawData
                    );
                });
            } else {
                // Consume response data to free up memory
                res.resume();

                reject(new HttpError(res.statusCode, options));
            }
        });

        req.on('error', (err: ErrnoError): void => {
            if (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED') {
                // The specific errors that can prevent the *establishment* of a connection get
                // their own error class. The reason is so that the caller can use the error
                // object type to see that a connection could not be established and not use any
                // node.js specific error object properties and/or values.
                return reject(new ConnectError(err));
            } else {
                // Any other errors including all those that can occur once the connection has
                // been established in the first place are just passed through. These errors
                // remain node.js specific, so the caller should not try to get any more out of
                // them apart from "there was an error, here is the message".
                return reject(err);
            }
        });

        if (postData !== undefined) {
            req.write(JSON.stringify(postData));
        }

        req.end();
    });
};

/**
 * Downloads a UTF-8 CLOB or a BLOB and stores the stream in storage under its contents-hash.
 * The hash and creation-status (new, exists) are returned as the result of the promise.
 * @param {RequestOptions} options This is passed to the node.js method
 * {@link https://nodejs.org/api/http.html#http_http_request_options_callback|`http.request()`}.
 * @returns {Promise.<FileCreationResult>}
 */
module.exports.download = function (options: RequestOptions): Promise<FileCreationResult> {
    return new Promise((resolve, reject): void => {
        options.timeout = options.timeout === undefined ? 4000 : options.timeout;
        options.agent = keepAliveAgent;

        const req: http$ClientRequest = http.request(options, (res: http$IncomingMessage): void => {
            // Possible values from a ONE Chum server:
            // 200 OK
            // 400 BAD REQUEST
            // 401 UNAUTHORIZED
            // 404 NOT FOUND
            // 500 INTERNAL SERVER ERROR
            if (res.statusCode === 200) {
                const writer: Promise<FileCreationResult> = StorageStreams.storeReadStreamToFile(
                    res
                );

                res.on('end', (): void => {
                    writer
                    .then(resolve)
                    .catch((err: Error): void => {
                        // A method to get a full stack trace from async. function calls (add
                        // each step)
                        err.stack += (new Error()).stack;

                        reject(err);
                    });
                });
            } else {
                // Consume response data to free up memory
                res.resume();

                reject(new HttpError(res.statusCode, options));
            }
        });

        req.on('error', (err: ErrnoError): void => {
            if (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED') {
                // The specific errors that can prevent the *establishment* of a connection get
                // their own error class. The reason is so that the caller can use the error
                // object type to see that a connection could not be established and not use any
                // node.js specific error object properties and/or values.
                return reject(new ConnectError(err));
            } else {
                // A method to get a full stack trace from async. function calls (add each step)
                err.stack += (new Error()).stack;

                // Any other errors including all those that can occur once the connection has
                // been established in the first place are just passed through. These errors
                // remain node.js specific, so the caller should not try to get any more out of
                // them apart from "there was an error, here is the message".
                return reject(err);
            }
        });

        req.end();
    });
};
