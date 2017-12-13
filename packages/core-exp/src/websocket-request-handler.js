// @flow
'use strict';

import type {SimpleReadStream} from './storage-base-common';
import type {JsonMessageHandler} from './websocket-response-handler';

/**
 * This module handles Websocket messages that are requests to us (we did not ask the other side
 * for those messages).
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license MIT License
 * @version 0.0.1
 */

const MessageBus = require('./message-bus.js').create('websocket-request-handler');
// const StorageStreams = require('./system/storage-streams.js');

/**
 * Create a handler function for received messages that are requests sent to us
 * @param {Map.<number,Function>} services The locally available services and their functions
 * @param {WebSocket} ws The connection to send results to
 * @returns {RequestHandler} Returns a {@link RequestHandler} function
 */
module.exports.createHandler = (
    services: Map<number, Function>,
    ws: WebSocket
): JsonMessageHandler => (msg: Object): void => {
    // Keep a Map of all ongoing streams in case we have to cancel one
    const streams: Map<number, SimpleReadStream> = new Map();

    // This reports an error on the remote instance in a stream the remote requested from us and
    // that we are in the process of sending. It means the remote has an error that prevents it
    // from handling our response and that we should stop the stream for the given requestId.
    // This message will have been created by websocket-response-handler's createAndRegisterWriteStream
    // function, and in it the stream.onerror handler.
    if (msg.error) {
        // By common consent: this special message type uses "requestId"
        const stream: ?SimpleReadStream = streams.get(msg.requestId);

        if (stream) {
            stream.close();

            stream.ondata = null;
            stream.onerror = null;
            stream.onfinished = null;

            streams.delete(msg.requestId);
        }
    }

    const fn = services.get(msg.type);

    if (!fn) {
        return ws.send(
            JSON.stringify({
                responseId: msg.requestId,
                error: 'Unknown service "' + msg.type + '"'
            })
        );
    }

    // Wrap in a promise to ensure that it always is a promise (NOOP if it already is one)
    const result: Promise<*> = Promise.resolve(fn(...msg.args));

    result
    .then((data: mixed): void => {
        // We interpret this to mean that this is a SimpleReadStream
        if (
            typeof data === 'object' &&
            data !== null &&
            typeof data.close === 'function' &&
            // The event handler hooks are initially set to null until we override them
            data.ondata === null &&
            data.onerror === null &&
            data.onfinished === null
        ) {
            // For Flow which otherwise throws up its hands and does nothing even if we were to
            // misuse the SimpleReadStream object, and maybe this also adds a tiny bit more
            // readability too.
            const stream: SimpleReadStream = ((data: any): SimpleReadStream);

            streams.set(msg.requestId, stream);

            const resumeWhenBufferDrained = (): void => {
                if (ws.bufferedAmount < 8192) {
                    stream.resume();
                } else {
                    setTimeout(resumeWhenBufferDrained, 100);
                }
            };

            stream.ondata = (chunk: string | ArrayBuffer) => {
                if (ws.bufferedAmount > 262144) {  // 256 kBytes
                    stream.pause();
                    setTimeout(resumeWhenBufferDrained, 100);
                }

                if (typeof chunk === 'string') {
                    // ASSUMPTION: our string-based streams should be base64 encoded
                    ws.send(
                        JSON.stringify({
                            responseId: msg.requestId,
                            chunk
                        })
                    );
                } else {
                    // We need to add the requestId so that the client knows which request the
                    // message belongs to. The client needs to extract the actual data of which
                    // these prepended 8 bytes are not a part of.

                    // Create a new buffer larger by 8 bytes - enough to add the requestId
                    const buf = new ArrayBuffer(8 + chunk.byteLength);

                    // Add the 64 bit Javascript number requestId at the start of the buffer
                    const requestIdBytes = new Float64Array(buf, 0, 1);
                    requestIdBytes.set([msg.requestId]);

                    // Copy the data into the new buffer
                    const dataBytes = new Uint8Array(buf, 8);
                    dataBytes.set(new Uint8Array(chunk));

                    ws.send(buf);
                }
            };

            stream.onerror = (err: Error) => {
                err.stack += (new Error()).stack;

                MessageBus.send('error', err);

                ws.send(
                    JSON.stringify({
                        responseId: msg.requestId,
                        error: 'Error while reading the file stream'
                    })
                );
            };

            stream.onfinished = () => {
                streams.delete(msg.requestId);

                ws.send(
                    JSON.stringify({
                        responseId: msg.requestId,
                        chunk: null
                    })
                );
            };
        } else if (data instanceof ArrayBuffer) {
            ws.send(
                JSON.stringify({
                    responseId: msg.requestId,
                    error: 'INTERNAL ERROR: Binary data must be sent from a SimpleReadStream'
                })
            );
        } else {
            ws.send(
                JSON.stringify({
                    responseId: msg.requestId,
                    data
                })
            );
        }
    })
    .catch((err: Error): void => {
        err.stack += (new Error()).stack;

        MessageBus.send('error', err);

        ws.send(
            JSON.stringify({
                responseId: msg.requestId,
                // We don't reveal any details to strangers
                error: 'ERROR'
            })
        );
    });
};
