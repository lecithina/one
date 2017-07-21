// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license MIT License
 * @version 0.0.1
 */

/**
 * @global
 * @typedef {Object} WebsocketAbstractor
 * @property {Function} send Function to send requests to the communication
 * partner
 */
export type WebsocketAbstractor = {|
    send: (type: string, ...args: Array<mixed>) => Promise<any>
|};

const WebSocketfactory = require('./system/websocket');
const MessageBus = require('./message-bus.js').create('websocket-asbtractor');

/**
 *
 * @param {string} url The URL of the WebSocket communication server that allows two WebSocket
 * clients to talk to each other.
 * @param {Object.<string,Function>} services List of service functions available to the
 * communication partner by sending requests for the given service type string (the keys in this
 * object). The registered services are used only for this particular connection, not globally. That
 * means it is possible to offer different services to different communication partners.
 * @returns {Promise.<WebsocketAbstractor>} Returns a promise resolving with a
 * {@link WebsocketAbstractor} object
 */
module.exports.connectAndRegisterServices = function (
    url: string,
    services: {[string]: Function}
): Promise<WebsocketAbstractor> {
    return new Promise((resolve, reject): void => {
        MessageBus.send('log', 'Connect to ' + url);

        // The key, a number, is a numeric request ID. The value is a pair of functions: the send
        // request's promise's resolve() and reject() functions, respectively. The promise is
        // created when a request is sent. It can be resolved when a message with the same request
        // ID is received. It can be rejected if communication ends, either because of an error or
        // because it is shut down, so that we don't leave promises hanging.
        const requests: Map<number, [Function, Function]> = new Map();

        let requestId = 0;

        // Binary messages always are (are should be) responses to requests we sent (instead of
        // requests we receive). The request ID is expected to be encoded as a 64 bit Javascript
        // number (IEEE 754) in the first 8 bytes of the binary chunk, using LE endianness.
        // Binary streams may come in chunks and need to be assembled. If there isn't an entry and
        // therefore an existing write stream for a previously received chunk a new one is created
        // and added to this map. When a (non-binary, JSON-encoded) message arrives for the same
        // request ID telling us that we received all chunks (websocket messages arrive here
        // in-order, regardless of network order) we can end the write stream and remove the entry
        // from the Map.
        const streams: Map<number, stream$Writable> = new Map();

        const ws: WebSocket = new WebSocketfactory.create(url);

        // Without this we get a Buffer for binary messages from ws (always ArrayBuffer from uws)
        ws.binaryType = 'arraybuffer';

        const API: WebsocketAbstractor = {
            send: (type: string, ...args: Array<mixed>): Promise<any> => {
                return new Promise((resolve, reject): void => {
                    ws.send({
                        requestId,
                        type,
                        args
                    });

                    // The promise is resolved when the onmessage handler receives a message (a
                    // response) with this ID. It is rejected if there is a communication error,
                    // which would prevent the promise from ever being resolved.
                    requests.set(requestId, [resolve, reject]);

                    // If we assume 1000 requests per second there will be duplicate and non-integer
                    // request IDs about every 285,616 years:
                    // Number.MAX_SAFE_INTEGER / (1000 * 60 * 60 * 24 * 365)
                    requestId += 1;
                });
            }
        };

        ws.onopen = () => {
            resolve(API);
        };

        ws.onerror = (ev: Event) => {
            // TODO Cancel all open write streams in "streams"
            // TODO Reject all open request promises in "requests"
        };

        ws.onclose = () => {
            // TODO Cancel all open write streams in "streams"
            // TODO Reject all open request promises in "requests"
        };

        ws.onmessage = (ev: MessageEvent): void => {
            const data = ev.data;

            if (data instanceof ArrayBuffer) {
                // The request ID is expected to be in the first 8 bytes.
                // Check in "streams" for the ID:
                //   Exists:
                //     - Send received chunk to the existing write stream
                //   New:
                //     - Create a new write stream with a temporary filename,
                //     - Add the stream to Map "streams"
                //     - Send the chunk to the stream

            } else if (typeof data === 'string') { // string
                let msg: mixed;
                try {
                    msg = JSON.parse(data);
                } catch (err) {
                    MessageBus.send('alert', 'Received unparsable message: ' + data);
                }

                if (typeof msg === 'object' && msg !== null) {
                    if (typeof msg.responseId === 'number') {
                        // TODO: handle final message of binary streams

                        const pendingRequest = requests.get(msg.responseId);

                        if (pendingRequest) {
                            // Resolve the pending request promise
                            pendingRequest[0](msg.response);
                        } else {
                            MessageBus.send(
                                'alert',
                                'Received response for non-pexistent request:' + data
                            );
                        }
                    }
                } else {
                    MessageBus.send('alert', 'Received message should be an object: ' + data);
                }
            } else {
                MessageBus.send('alert', 'Received unepxected message type: ' + typeof data);
            }
        };
    });
};
