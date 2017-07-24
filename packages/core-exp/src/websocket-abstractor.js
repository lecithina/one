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
 * Use `send` to send requests. Assign a callback function to `onclose` that gets called when
 * the connection has been terminated.
 * @global
 * @typedef {Object} WebsocketAbstractor
 * @property {Function} send Function: `(type: string, ...args: Array<mixed>) => Promise<any>`
 * @property {Function} [onclose] Function: `(code: number, reason: string) => void`
 */
export type WebsocketAbstractor = {|
    send: (type: string, ...args: Array<mixed>) => Promise<any>,
    onclose: null | (code: number, reason: string) => {}
|};

const WebSocketfactory = require('./system/websocket');
const MessageBus = require('./message-bus.js').create('websocket-asbtractor');
const StorageRawFiles = require('./system/storage-raw-files.js');

const createBinaryMessageHandler = (
    requests: Map<number, [Function, Function]>,
    streams: Map<number, [string, WriteStream]>
) => (
    data: ArrayBuffer
): void => {
    // The request ID is expected to be in the first 8 bytes.
    // Check in "streams" for the ID:
    //   Exists:
    //     - Send received chunk to the existing write stream
    //   New:
    //     - Create a new write stream with a temporary filename,
    //     - Add the stream to Map "streams"
    //     - Send the chunk to the stream

};

const createJSONMessageHandler = (
    requests: Map<number, [Function, Function]>,
    streams: Map<number, [string, WriteStream]>
) => (
    data: string
): void => {
    // In the error cases below there is no way to find which request may have lead to the
    // response, so we can only make a note, but we cannot find a specific request whose promise
    // we could reject as failed. Such an error always is an error of the connection as a whole.

    let msg: mixed;

    try {
        msg = JSON.parse(data);
    } catch (err) {
        MessageBus.send('alert', 'Received unparsable message: ' + data);
    }

    if (typeof msg !== 'object' || msg === null || typeof msg.responseId !== 'number') {
        return MessageBus.send('alert', 'Received message is invalid: ' + data);
    }

    const responseId: number = msg.responseId;

    const pendingRequest = requests.get(responseId);

    if (pendingRequest) {
        if (msg.type === 'STREAM END') {
            const pendingStream: ?[string, WriteStream] = streams.get(responseId);

            if (pendingStream) {
                // TODO async: we need to wait
                pendingStream[1].end();
                // then (possibly check the hash):
                streams.delete(responseId);
            }

            // TODO What is the appropriate msg.response?
        }

        // Resolve the pending request promise
        pendingRequest[0](msg.response);
        requests.delete(responseId);
    } else {
        MessageBus.send('alert', 'Received response for non-existent request: ' + data);
    }
};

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

        // Binary messages always are (are should be) responses to requests we sent (instead of
        // requests we receive). The request ID is expected to be encoded as a 64 bit Javascript
        // number (IEEE 754 Double-precision floating-point format) in the first 8 bytes of the
        // binary chunk, using LE endianness. Binary streams may come in chunks and need to be
        // assembled. If there isn't an entry and therefore an existing write stream for a
        // previously received chunk a new one is created and added to this map. When a
        // (non-binary, JSON-encoded) message arrives for the same request ID telling us that we
        // received all chunks (websocket messages arrive here in-order, regardless of network
        // order) we can end the write stream and remove the entry from the Map.
        const streams: Map<number, [string, WriteStream]> = new Map();

        const ws: WebSocket = new WebSocketfactory.create(url);

        // Increased by 1 for each new message (= request) being sent (not for responses!). The
        // response should (i.e. will, unless improperly implemented) include this ID.
        let requestId: number = 0;

        // This works on node.js (both ws and uws) and browser when receiving a binary message.
        // - ws on node knows "nodebuffer" (Buffer), "arraybuffer" or "fragments"
        // - uws on node only knows "arraybuffer"
        // - browsers know "arraybuffer" and "blob"
        // - react-native knows...? TODO
        ws.binaryType = 'arraybuffer';

        const API: WebsocketAbstractor = {
            send: (type: string, ...args: Array<mixed>): Promise<any> => {
                return new Promise((resolve, reject): void => {
                    ws.send(
                        JSON.stringify({
                            requestId,
                            type,
                            args
                        })
                    );

                    // The promise is resolved when the onmessage handler receives a message (a
                    // response) with this ID. It is rejected if there is a communication error,
                    // which would prevent the promise from ever being resolved.
                    requests.set(requestId, [resolve, reject]);

                    // If we assume 1000 requests per second there will be duplicate and non-integer
                    // request IDs about every 285,616 years:
                    // Number.MAX_SAFE_INTEGER / (1000 * 60 * 60 * 24 * 365)
                    requestId += 1;
                });
            },

            onclose: null
        };

        ws.onopen = () => {
            resolve(API);
        };

        ws.onerror = (ev: Event) => {
            ws.close();

            // Promise-rejection is a pointless NOOP after the "onopen" event, of course. This
            // is meaningful only for errors occurring before the "onopen" event fires.
            reject(ev);
        };

        ws.onclose = async (ev: CloseEvent) => {
            Array.from(requests.values()).forEach(
                ([resolve, reject]: [Function, Function]): void => reject()
            );

            await Promise.all(
                Array.from(streams.values())
                .map(([filename, stream]: [string, WriteStream]): Promise<void> =>
                    // TODO this is not cross-system
                    // The filename is taken from stream.path (node.js case)
                    StorageRawFiles.cancelWriteStream(stream)
                )
            );

            if (typeof API.onclose === 'function') {
                API.onclose(ev.code, ev.reason);
            }
        };

        const handleBinaryMessage = createBinaryMessageHandler(requests, streams);
        const handleJSONMessage = createJSONMessageHandler(requests, streams);

        ws.onmessage = (ev: MessageEvent): void => {
            const data = ev.data;

            if (data instanceof ArrayBuffer) {
                handleBinaryMessage(data);
            } else if (typeof data === 'string') { // string
                handleJSONMessage(data);
            }
        };
    });
};
