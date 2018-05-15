// @flow
'use strict';

import type {SimpleReadStream} from './storage-base-common';
import type {ObjectMessageHandler} from './websocket-response-handler';
import type {Void} from './type-checks';

type ReadStreamHandler = (msg: Object, stream: SimpleReadStream) => void;

/**
 * This module handles Websocket messages that are requests to us (we did not ask the other side
 * for those messages).
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const MessageBus = require('./message-bus.js').create('websocket-request-handler');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isSimpleReadStream = TypeChecks.isSimpleReadStream;

/**
 * Create a function that handles requests that result in a SimpleReadStream. The handler
 * function receives the Websocket and a reference to the per-Websocket Map of streams in its
 * outer lexical scope. The returned handler function is called for each response on this
 * websocket that requires sending a read stream response to the other party, either as utf8
 * or base64 encoded string chunks or as binary chunks.
 * @param {WebSocket} ws MUTATED! (i.e. used)
 * @param {Map.<number,SimpleReadStream>} streams MUTATED! Entries are added and removed.
 * @returns {function(Object,SimpleReadStream)} Returns a handler for SimpleReadStream results.
 */
const createReadStreamHandler = (
    ws: WebSocket,
    streams: Map<number, SimpleReadStream>
): ReadStreamHandler => (
    msg: Object,
    stream: SimpleReadStream
): void => {
    const resumeWhenBufferDrained = (): void => {
        if (ws.bufferedAmount < 8192) {
            stream.resume();
        } else {
            setTimeout(resumeWhenBufferDrained, 100);
        }
    };

    streams.set(msg.requestId, stream);

    // For string streams: The encoding needs to be sent only in the very first stream response
    // message, because that is when the recipient creates the corresponding write stream
    let encodingSent: boolean = false;

    stream.ondata = (chunk: string | ArrayBuffer) => {
        if (ws.bufferedAmount > 262144) {  // 256 kBytes
            stream.pause();
            setTimeout(resumeWhenBufferDrained, 100);
        }

        if (typeof chunk === 'string') {
            ws.send(
                JSON.stringify({
                    responseId: msg.requestId,
                    encoding: encodingSent ?
                        undefined :
                        // "Overly clever code" - use comma expression to set the flag only once
                        (encodingSent = true, stream.encoding),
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

    stream.promise.catch((err: Error) => {
        err.stack += (new Error()).stack;

        MessageBus.send('error', err);

        ws.send(
            JSON.stringify({
                responseId: msg.requestId,
                error: 'Error while reading the file stream'
            })
        );
    });

    stream.promise.then(() => {
        streams.delete(msg.requestId);

        ws.send(
            JSON.stringify({
                responseId: msg.requestId,
                chunk: null
            })
        );
    });
};

/**
 * Create a handler function for received messages that are requests sent to us
 * @param {function(number):Function} getServiceById A function that maps the requested service
 * ID (integer) to a function that is executed. The result of the function execution is returned
 * to the communication partner. If the result is a promise we wait for the promise to resolve
 * (or reject).
 * @param {WebSocket} ws The connection to send results to
 * @returns {RequestHandler} Returns a {@link RequestHandler} function
 */
module.exports.createHandler = (
    getServiceById: (id: number) => Void<Function>,
    ws: WebSocket
): ObjectMessageHandler => {
    // Keep a Map of all ongoing streams in case we have to cancel one
    const streams: Map<number, SimpleReadStream> = new Map();

    const readStreamHandler: ReadStreamHandler = createReadStreamHandler(ws, streams);

    return (msg: Object): void => {
        // This reports an error on the remote instance in a stream the remote requested from us
        // and that we are in the process of sending. It means the remote has an error that
        // prevents it from handling our response and that we should stop the stream for the
        // given requestId. This message will have been created by websocket-response-handler's
        // createAndRegisterWriteStream function, and in it the stream.onerror handler.
        if (msg.error) {
            // By common consent: this special message type uses "requestId"
            const stream: Void<SimpleReadStream> = streams.get(msg.requestId);

            if (stream) {
                stream.close();
                stream.ondata = null;
                streams.delete(msg.requestId);
            }
        }

        const fn: Void<Function> = getServiceById(msg.type);

        if (typeof fn !== 'function') {
            return ws.send(
                JSON.stringify({
                    responseId: msg.requestId,
                    error: 'Unknown service ' + msg.type +
                    (typeof msg.type === 'number' ?
                        '' :
                        ', expected "type" to be a number but it is "' + typeof msg.type + '"')
                })
            );
        }

        // Wrap in a promise to ensure that it always is a promise (NOOP if it already is one)
        const result: Promise<mixed> = Promise.resolve(fn(...msg.args));

        // This is an event handler: Errors must be handled right here, completely.
        result
        .then((data: mixed): void => {
            // We interpret this to mean that this is a SimpleReadStream
            if (isSimpleReadStream(data)) {
                // I tried all tricks from the list of tricks in the Github issues of Flow
                // to implement a function that is accepted for type refinements, but Flow does
                // not accept it. I give up and use a brute force type cast through "any".
                readStreamHandler(msg, ((data: any): SimpleReadStream));
            } else if (data instanceof ArrayBuffer) {
                // Is this necessary? Try to catch what could be(come) a common developer error
                MessageBus.send(
                    'error',
                    'Found "ArrayBuffer": Binary data must be sent from a SimpleReadStream;' +
                    ' Request: ' + JSON.stringify(msg)
                );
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
};
