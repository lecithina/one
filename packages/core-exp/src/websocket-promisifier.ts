'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module provides an API for a websocket connection with channels for independent use
 * of the same connection by different modules, services provided by one side that can be
 * called by the other through a promisified cross-network function (service) call, and use of a
 * communication server as middleman so that clients that themselves cannot provide a network
 * service can act as service providers through the middleman.
 *
 * The communication server middleman allows the construction of groups of more than two
 * participating clients at the same time.
 *
 * Receiving events from the communication partner(s) is possible by providing an
 * event-message receiving service on the client's side.
 *
 * ONE.core uses this modules for its {@link module:chum-sync|chum-sync} module. The entire
 * module, or channels of an existing connection, can be used by apps using the one.core library
 * on both sides to provide cross-client communication.
 * @module
 */

import {AnyFunction, Null, Void} from './core-types.js';
import {PromiseRejectCb, PromiseResolveCb, TrackingPromiseObj} from './util/promise.js';
import {MessageBusObj} from './message-bus.js';
import {WebsocketRequestHandler} from './websocket-request-handler.js';
import {WebsocketResponseHandler} from './websocket-response-handler.js';
import {WriteStorageApi} from './storage.js';

/**
 * The numbers are without network overhead. The number of sent requests always includes the
 * connect request, so after communication finished both parties will have sent one more request
 * than they themselves received, since the connect request is to the communication server!
 * @typedef {Object} WebsocketStatistics
 * @property {number} sent Total number of application bytes sent thus far
 * @property {number} received Total number of application bytes received thus far
 * @property {number} requestsSentTotal Total number of requests made thus far
 * @property {number} requestsReceivedTotal Total number of requests received thus far
 * @property {number} requestsReceivedInvalid Total number of requests received that had to be
 * ignored because they were either unparsable (invalid JSON) or otherwise unusable
 */
export interface WebsocketStatistics {
    sent: number;
    received: number;
    requestsSentTotal: number;
    requestsReceivedTotal: number;
    requestsReceivedInvalid: number;
}

/**
 * The API assumes that all communication goes through a communication server that forwards
 * messages between clients that usually could not connect directly to one another. Client code
 * receives the API object of this type once at least one other client has connected to the same
 * group on the same communication server, so that an end-to-end connection exists. Therefore,
 * the only methods in the API object are for sending and for closing the connection, and an
 * event callback hook for normal and abnormal close events.
 *
 * Use `send()` to send requests, use `close()` to end the connection. The final close status
 * consisting of code and reason from the WebSocket's CloseEvent (see
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent}) are available
 * directly through the `promise`. If the CloseEvent was the result of calling
 * `close()` as either a resolved promise if the code was 1000 (`NORMAL`), or a rejected
 * promise with an Error object with code and reason in the Error's `message` string property.
 *
 * The possible close codes and reasons are described at
 * {@link module:websocket-promisifier~CLOSE_CODES|websocket-promisifier~CLOSE_CODES}
 *
 * Note that none of the API functions need to be bound (they don't use `this`).
 * @typedef {Object} WebsocketPromisifierAPI
 * @property {Promise<{code:number,reason:string}>} promise Promise tracking the websocket state
 * @property {function(string,string,number=):Promise<undefined>} connect Params: URL, group name
 * @property {function(number,...*)} send 1st param: Service ID, rest: params for service function
 * @property {function()} close Initiate connection shutdown, results are in `promise`
 * @property {WebsocketStatistics} stats Read-only access to sent/received bytes statistics
 */
export interface WebsocketPromisifierAPI {
    promise: Promise<WebsocketStatistics>;
    addService: (channel: number, id: number, fn: AnyFunction) => void;
    removeService: (channel: number, id: number) => void;
    clearServices: (channel: number) => void;
    connect: (
        commServerUrl: string,
        commServerGroupName: string,
        timeout?: number
    ) => Promise<void>;
    send: (type: number, ...args: ReadonlyArray<unknown>) => Promise<unknown>;
    close: () => void;
    stats: Readonly<WebsocketStatistics>;
}

/**
 * @typedef {Object} MsgResponseObject
 * @property {number} channel - Mandatory, default channel after the initial connect has id 0
 * @property {number} responseId Request-response property (same ID as in the request) which
 * resolves the promise created on the sender side when the request was sent
 * @property {*} [data] Request-response property Response data generated by the service
 * function selected by the numeric `type` property in the request
 * @property {(null|string)} [chunk] Request-response property (base64-based streams and stream-end)
 * @property {('base64'|'utf8')} [encoding] In string based streams with a "chunk" property this
 * is the encoding of the string chunk
 * @property {string} [error] Request-response property present if there was an error
 */
export interface MsgResponseObject {
    // Always present
    channel: number;
    // Only present in responses to requests (same integer ID as the request)
    responseId: number;
    // Either "data" or "chunk" exists in responses. The former is for responses containing a
    // JSON encoded Javascript object.
    data?: unknown;
    // If it's a binary response there is no MsgResponseObject, only a binary Buffer. "null" is
    // used to signal the end of a stream (both binary and string-encoded binary), "string" is used
    // for the chunks of a binary stream encoded as base64.
    chunk?: Null<string>;
    // If "chunk" is present and a string this tells the recipient how the chunk string is
    // encoded. This only needs to be set in the very first chunk of a string-encoded binary
    // stream because that is when the recipient creates a corresponding write stream.
    encoding?: Void<'base64' | 'utf8'>;
    // If this exists it is interpreted as error. With the exception of errors of our local write
    // streams for received file stream responses the error property is only set in responses to
    // the other party signaling that a request they made could not be fulfilled.
    error?: string;
}

/**
 * @private
 * @param {*} thing
 * @returns {boolean}
 */
function isMsgResponseObject (thing: unknown): thing is MsgResponseObject {
    return isObject(thing) &&
        isNumber(thing.channel) &&
        isNumber(thing.responseId);
}

/**
 * @typedef {Object} MsgRequestObject
 * @property {number} channel Mandatory, default channel after the initial connect has id 0
 * @property {number} requestId Request property The ID is increased by 1 for each new request
 * @property {number} type Request property The type is used to select the service function on
 * the side receiving the request, whose result is then sent as response
 * @property {Array<*>} [args] Request property Arguments for the request service function on
 * the remote side
 * @property {string} [error] Request-response property present if there was an error
 */
export interface MsgRequestObject {
    // Always present
    channel: number;
    // Only present in requests: A strictly increasing integer ID for each request
    requestId: number;
    // Request type - present only in requests sent to the other party
    type: number;
    // Request data - parameters for the local service function
    args: Void<ReadonlyArray<unknown>>;
    // Used to report stream errors - on the CLIENT that requested the stream. Our errors are
    // reported in response objects, but streams are special: They require the continued
    // cooperation of sender and receiver. For all other requests we don't care if the client
    // that made the requests has a problem while processing our response, but when it's a
    // stream we have to stop sending more data.
    error?: string;
}

/**
 * @private
 * @param {*} thing
 * @returns {boolean}
 */
function isMsgRequestObject (thing: unknown): thing is MsgRequestObject {
    return isObject(thing) &&
        isNumber(thing.channel) &&
        isNumber(thing.requestId) &&
        isNumber(thing.type);
}

/**
 * A `WebsocketError` is a type of `Error` with a fixed name property string value and an
 * additional numeric `code` WebsocketError. The code makes it easier to write code reacting to
 * different error variants. They are constructed by taking any Javascript `Error` object, usually
 * `Error` itself, and changing it by setting the `name` property and adding the additional
 * property "`code`" (if there already was such a property on the given object it is replaced).
 * @typedef {Object} WebsocketError
 * @augments {Error}
 * @property {'WebsocketError'} name Fixed string 'WebsocketError'
 * @property {number} code A numeric error code
 */
export type WebsocketError = Error & {
    name: 'WebsocketError';
    code: number;
};

/**
 * `(channel: number, id: number) => Void<AnyFunction>`
 * Only used internally, not part of the public API.
 * @private
 * @typedef {Function} FindServiceByChannelAndId
 */
export type FindServiceByChannelAndId = (channel: number, id: number) => Void<AnyFunction>;

import {createMessageBus} from './message-bus.js';
import {createReadonlyTrackingObj} from './util/object.js';
import {createTrackingPromise} from './util/promise.js';
import {createRequestHandler} from './websocket-request-handler.js';
import {createResponseHandler} from './websocket-response-handler.js';
import {createWebSocket} from './system/websocket.js';
import {isFunction, isNumber, isObject, isSymbol} from './util/type-checks.js';

const MessageBus: MessageBusObj = createMessageBus('websocket-promisifier');

/**
 * WebSocket CloseEvent codes used by
 * {@link module:websocket-promisifier|module websocket-promisifier}.
 * These are the codes that may occur in the as the final closing code of the websocket promise.
 *
 * At least in browsers we cannot use values <3000 (except for code 1000) - if we try we get an
 * error:
 *
 * ```
 * Uncaught DOMException: Failed to execute 'close' on 'WebSocket': The code must be either
 * 1000, or between 3000 and 4999. 1001 is neither.
 * ```
 *
 * That is why we use codes between 4000 and 4999, the range available to applications. See
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent} for the list of codes and
 * code ranges.
 * @static
 * @type {Object}
 * @property {1000} NORMAL - 1000
 * @property {4000} COMM_SERVER_ABNORMAL - 4000
 * @property {4001} COMM_SERVER_REGISTRATION_FAILED - 4001
 * @property {4010} ERROR - 4010
 * @property {4011} PARTNER_DISCONNECT - 4011,
 * @property {4012} CONNECT_TIMEOUT - 4012
 */
export const CLOSE_CODES = {
    NORMAL: 1000,

    // Codes for connections closed by the communication server. These values are "magic
    // numbers" in the communication server, don't change them, or change them there too.
    COMM_SERVER_ABNORMAL: 4000,
    COMM_SERVER_REGISTRATION_FAILED: 4001,

    // Codes used by ONE instances
    ERROR: 4010,
    PARTNER_DISCONNECT: 4011,
    CONNECT_TIMEOUT: 4012
} as const;

/**
 * When sending requests to the remote client undefined values in JSON-stringified arguments
 * that are undefined are represented by this string constant. JSON.stringify would turn
 * undefined into null. The string is chosen in the hope that there is no such string as
 * (complete) value in the data.
 * Also see {@link encodeUnstringifiableValues} and {@link decodeUnstringifiableValues}
 * @private
 * @type {'$__undefined$'}
 */
const UNDEFINED_STR = '$__undefined$';

/**
 * IMPURE FUNCTION
 * Receives an `Error` object, sets its `name` property to a fixed string, adds a numeric `code`
 * property and then returns the same now modified `Error` object as type `WebsocketError`.
 * @private
 * @param {Error} err - MUTATED An `Error` object to be modified
 * @param {number} code - A numeric code added to the `Error` object to be used by code to check
 * for different variants of errors
 * @returns {WebsocketError} Returns the error object received as input after modifying it to be
 * a `WebsocketError`
 */
function decorateAsWebsocketError (
    err: Error,
    code: number = CLOSE_CODES.ERROR
): WebsocketError {
    // For Flow: A new pointer to the Error object
    const e = err as WebsocketError;
    e.name = 'WebsocketError';
    e.code = code;
    return e;
}

/**
 * ### Utility function for JSON.stringify
 *
 * Used to encode special values for the JSON string that we sent over a websocket connection.
 *
 * The encode/decode utility functions used with JSON.stringify and JSON.parse, respectively,
 * only encode (and decode) special values that we actually need. We definitely need to
 * support `undefined`, because when calling a remote service - a remote function - that is a
 * plausible value for a parameter for a function. The arguments are items in an array, and
 * JSON.stringify changes `undefined` to `null` in an array context. This would have undesirable
 * consequences, since an `undefined` function parameter often is incompatible with setting
 * the same parameter to `null`.
 *
 * Functions as parameters: While obviously a common thing in JS code, sending a function to the
 * remote site for execution is not supported.
 *
 * Symbols: Unsupported, since it is hard to see the value of sending a symbol across the net.
 *
 * Special numeric values: For now we simply forbid sending NaN or Infinity since it's hard to
 * see a use case.
 *
 * However, the function does not silently swallow unsupported values but throws an error when
 * it encounters one.
 * @private
 * @param {string} key - Ignored/unused
 * @param {*} value - Any value
 * @returns {*} Returns the input value <i>except</i> for when the input value is `undefined`,
 * in which case a replacement string is returned
 * @throws {TypeError} Throws a `TypeError` if a value is of an unsupported type
 */
function encodeUnstringifiableValues<T extends unknown> (
    key: string,
    value: T
): T | typeof UNDEFINED_STR {
    // Support "undefined" so that optional parameters using variables with a possible value of
    // "undefined" can be used as arguments when sending requests
    if (value === undefined) {
        return UNDEFINED_STR;
    }

    if (
        isSymbol(value) || isFunction(value) ||
        value === Infinity || value === -Infinity || Number.isNaN(value as any)
    ) {
        const val: string = isFunction(value) ? '[function]' : String(value);
        throw new TypeError(
            `Key "${key}" value ${val} ("${typeof value}") is not allowed`
        );
    }

    return value;
}

/**
 * ### Utility function for JSON.parse
 *
 * Used to decode special values for the JSON string that we received over a websocket connection.
 *
 * This function decodes values found while parsing JSON encoded on another machine. Also see
 * {@link encodeUnstringifiableValues}.
 * @private
 * @param {string} _key - Ignored/unused
 * @param {*} value
 * @returns {*} Returns the decoded value or if no decoding was necessary the value itself
 */
function decodeUnstringifiableValues<T extends unknown> (_key: string, value: T): Void<T> {
    if (value === UNDEFINED_STR) {
        return undefined;
    }

    return value;
}

/**
 * FLOW-TYPED ALIAS FOR JSON.stringify with a type overlay that replaces and restricts the built-in
 * type for JSON.stringify. This lets us enforce the types of values allowed to be stringified
 * for Websocket transmission.
 * @private
 * @type {Function}
 * @param {MsgRequestObject} msg
 * @param {Function} [encoder]
 * @returns {string}
 */
const stringifyRequestMsg: (
    msg: MsgRequestObject,
    encoder?: typeof encodeUnstringifiableValues
) => string = JSON.stringify;

/**
 * Two types of messages: binary or JSON. The former always are chunks of files streamed to us
 * in response to a request, which is why we can relay such response types to the
 * websocket-response-handler module right away. JSON messages however can be
 * - Requests to us
 * - Responses to our requests
 * - Client-errors encountered when saving stream chunks it requested (the only kind of client
 *   errors we need to learn about, to stop the stream and not waste bandwidth for data the
 *   client cannot handle any more)
 * - Messages from the communication server
 * @private
 * @param {WebsocketMessageResponseHandler} requestHandler
 * @param {WebsocketMessageResponseHandler} responseHandler
 * @param {WebsocketStatistics} statistics
 * @returns {WebsocketMessageResponseHandler} Returns a {@link JsonMessageHandlerFn} function
 */
const createJsonMessageHandler = (
    requestHandler: WebsocketRequestHandler['requestMsgHandler'],
    responseHandler: WebsocketResponseHandler['jsonResponseMsgHandler'],
    statistics: WebsocketStatistics
): (json: string) => void => (
    json: string
): void => {
    // In the error cases below there is no way to find which request may have lead to the
    // response, so we can only make a note, but we cannot find a specific request whose promise
    // we could reject as failed. Such an error always is an error of the connection as a whole.

    // UNKNOWN NETWORK DATA
    let msg: unknown;

    // POLICY DECISION: Ignore erroneous or unparsable messages

    try {
        msg = JSON.parse(json, decodeUnstringifiableValues);
    } catch (ignored) {
        statistics.requestsReceivedInvalid += 1;
        return MessageBus.send('alert', 'Received unparsable message: ' + json);
    }

    if (!isObject(msg)) {
        statistics.requestsReceivedInvalid += 1;
        return MessageBus.send('alert', 'Received message is invalid:' + json);
    }

    // Asynchronous - but no use "await"-ing the result because there is nobody there waiting for
    // it apart from the communication partner that sent the request (in a different environment)
    if (isMsgRequestObject(msg)) {
        // Requests to us, and client-side stream error notifications
        statistics.requestsReceivedTotal += 1;
        requestHandler(msg);
    } else if (isMsgResponseObject(msg)) {
        // Responses to requests we sent (incl. to the communication server)
        responseHandler(msg);
    } else {
        statistics.requestsReceivedInvalid += 1;
        MessageBus.send('alert', 'Received message is invalid:' + json);
    }
};

/**
 * The function requires a {@link WriteStorageApi} object provided to object-creating functions
 * run through a Plan creation storage method. Write access is only possible through a Plan.
 * @static
 * @param {WriteStorageApi} WriteStorage - Storage API object with write functions made
 * available to modules called through a Plan.
 * @returns {WebsocketPromisifierAPI} Returns a {@link WebsocketPromisifierAPI} object
 */
export function createWebsocketPromisifier (
    WriteStorage: WriteStorageApi
): WebsocketPromisifierAPI {
    // Writing to storage is only allowed if we got a WriteStorageApi object as a storage write
    // interface from a Plan-module.
    if (!isObject(WriteStorage)) {
        throw new Error('Mandatory parameter "WriteStorage" is missing');
    }

    // These are the services we make available to remote ONE instances.
    const services: Map<number, Map<number, AnyFunction>> = new Map();

    // 1. Internal use to find a service
    const getService: FindServiceByChannelAndId = (
        channel: number,
        id: number
    ): Void<AnyFunction> => {
        const channelServices: Void<Map<number, AnyFunction>> = services.get(channel);

        if (channelServices === undefined) {
            throw new Error(`There are no services for channel ${channel}`);
        }

        return channelServices.get(id);
    };

    // 2. Exported for external use to control services
    const addService = (channel: number, id: number, fn: AnyFunction): void => {
        let channelServices: Void<Map<number, AnyFunction>> = services.get(channel);

        if (channelServices === undefined) {
            channelServices = new Map();
            services.set(channel, channelServices);
        }

        channelServices.set(id, fn);
    };

    const removeService = (channel: number, id: number): void => {
        const channelServices: Void<Map<number, AnyFunction>> = services.get(channel);

        if (channelServices === undefined) {
            throw new Error(`There are no services for channel ${channel}`);
        }

        channelServices.delete(id);
    };

    const clearServices = (channel: number): void => {
        const channelServices: Void<Map<number, AnyFunction>> = services.get(channel);

        if (channelServices === undefined) {
            throw new Error(`There are no services for channel ${channel}`);
        }

        channelServices.clear();
    };

    // For progress reports to the code using the websocket (reported once per second). The
    // number of sent bytes is obtained by intercepting calls to ws.send(), the number of
    // received bytes is obtained in ws.onmessage. Reporting is started in the ws.onopen
    // handler below.
    const statistics: WebsocketStatistics = {
        // Counted in the wrapper for the original ws.send function
        sent: 0,
        // Counted in the sendFn function
        requestsSentTotal: 0,
        // Counted in ws.onmessage handler
        received: 0,
        // Counted in createJsonMessageHandler (it's always JSON, and ws.onmessage could be
        // things other than requests)
        requestsReceivedTotal: 0,
        requestsReceivedInvalid: 0
    };

    // Provided to the caller through the API
    const pubStats: Readonly<WebsocketStatistics> = createReadonlyTrackingObj(statistics);

    // The promise created here is for the entire websocket connection.
    const wsTracker: TrackingPromiseObj<WebsocketStatistics> = createTrackingPromise();

    // Created upon connect()
    let ws: WebSocket;

    // The key, a number, is a numeric request ID. The value is a pair of functions: the send
    // request's promise's resolve() and reject() functions, respectively. The promise is
    // created when a request is sent. It can be resolved when a message with the same request
    // ID is received (but the property will be called "responseId" to show it is a response
    // to one of our requests). It can be rejected if communication ends, either because of
    // an error or because it is shut down, so that we don't leave promises hanging.
    const requests: Map<number, [PromiseResolveCb<any>, PromiseRejectCb]> = new Map();

    function sendFn (type: number, ...args: ReadonlyArray<unknown>): Promise<unknown> {
        return new Promise((resolve, reject): void => {
            if (ws === undefined) {
                return reject(
                    decorateAsWebsocketError(
                        new Error('Websocket has not been created yet (undefined)')
                    )
                );
            }

            if (ws.readyState !== ws.OPEN) {
                return reject(
                    decorateAsWebsocketError(new Error('Connection is not open'))
                );
            }

            if (!isNumber(type) || type <= 0) {
                return reject(
                    new TypeError(`"type" must be a number > 0 but is ${type} (${typeof type})`)
                );
            }

            const requestId: number = statistics.requestsSentTotal;

            statistics.requestsSentTotal += 1;

            // These messages will be passed on to the actual communication partner even
            // though we send it to the communication server
            ws.send(
                stringifyRequestMsg(
                    {
                        channel: 0,
                        requestId,
                        type,
                        args
                    },
                    encodeUnstringifiableValues
                )
            );

            // The promise is resolved when the onmessage handler receives a message (a
            // response) with this ID. It is rejected if there is a communication error,
            // which would prevent the promise from ever being resolved.
            // NOTE: In response messages this request ID will be in property "responseId"
            requests.set(requestId, [resolve, reject]);
        });
    }

    function closeFn (): void {
        if (ws === undefined) {
            throw decorateAsWebsocketError(
                new Error('Websocket has not been created yet (undefined)')
            );
        }

        ws.close(CLOSE_CODES.NORMAL, 'Application called close()');
    }

    /**
     * @param {string} commServerUrl - The URL of the WebSocket communication server that allows two
     * WebSocket clients to talk to each other.
     * @param {string} commServerGroupName - The group name for the communication server
     * intermediary
     * @param {number} [timeout=120000] - If the promise is not resolved within this amount of
     * time it is rejected. Default is 2 minutes (2 * 60 seconds * 1,000)
     * @returns {Promise<any>}
     */
    function connectFn (
        commServerUrl: string,
        commServerGroupName: string,
        timeout: number = 120000
    ): Promise<void> {
        return new Promise((resolve, reject): void => {
            MessageBus.send(
                'log',
                'Connect to ' + commServerUrl + ', group: ' + commServerGroupName
            );

            ws = createWebSocket(commServerUrl);

            const sendOrig = ws.send.bind(ws);

            const connectRequestId: number = statistics.requestsSentTotal;

            statistics.requestsSentTotal += 1;

            const timeoutId: unknown = setTimeout(
                () => {
                    ws.close(CLOSE_CODES.CONNECT_TIMEOUT, 'Connection timeout');

                    return reject(
                        decorateAsWebsocketError(
                            new Error('Connection timeout'),
                            CLOSE_CODES.CONNECT_TIMEOUT
                        )
                    );
                },
                timeout
            );

            const wrappedResolve: PromiseResolveCb<void> = (): void => {
                clearTimeout(timeoutId);
                resolve();
            };

            const wrappedReject: PromiseRejectCb = (err: Error): void => {
                clearTimeout(timeoutId);
                reject(err);
            };

            ws.send = (data: string | ArrayBuffer) => {
                statistics.sent += data instanceof ArrayBuffer ?
                    data.byteLength :
                    data.length;

                return sendOrig(data);
            };

            // This works on node.js (both ws and uws) and browser when receiving a binary message.
            // - ws on node knows "nodebuffer" (Buffer), "arraybuffer" or "fragments"
            // - uws on node only knows "arraybuffer"
            // - browsers know "arraybuffer" and "blob"
            // - react-native knows "arraybuffer" and "blob" BUT represents binary data with
            //   manually constructed very inefficient Array<number>, because React Native cannot
            //   transfer actual binary data across the Javascript/Native (Android/iOS) bridge
            // 2. We do our own file streaming from and to permanent storage using chunks of
            // data coming from a platform-dependent stream module, so the main use case of
            // Blobs does not matter for us.
            // - THIS REASON IS NLY VALID FOR OUR OWN (chum-sync) CODE, any other users of this
            //   module are responsible for memory-efficient use of binary data transfers.
            // - Blobs would be able to provide memory-efficiency on a lower level, but they are
            //   highly dependent on the platform and also on the websocket client and server
            //   implementations (if ws.send(blob) is used, or if onmessage receives binary data
            //   as blob).
            ws.binaryType = 'arraybuffer';

            // Connected to the communication server but not yet to another ONE instance
            ws.onopen = (): void => {
                // Same as the send() API object method - except that we don't create a new promise
                // because we use the existing one that creates this entire lexical scope, and we
                // resolve with the API object and not with something returned from the
                // communication server that sends the response.

                // SPECIAL: This request is to the communication server - there is no communication
                // partner until the comm.server connects us to them.
                // FIXED requestId of 0 for this first message
                ws.send(
                    stringifyRequestMsg({
                        channel: 0,
                        requestId: connectRequestId,
                        type: 0,  // Reserved type number for the initial registration request
                        args: [commServerGroupName]
                    })
                );

                requests.set(connectRequestId, [wrappedResolve, wrappedReject]);
            };

            // The error leads to the closing of the connection, so the wsTracker promise will be
            // rejected
            ws.onerror = (_ev: Event): void => {
                wrappedReject(
                    decorateAsWebsocketError(new Error('Unspecified error'))
                );

                // Promise-rejection of the FUNCTION PROMISE (not the websocket promise!) is a
                // pointless NOOP after the "onopen" event, of course. This is meaningful only for
                // errors occurring before the "onopen" event fires.
                // NOTE: onerror has no text (https://stackoverflow.com/a/18804298/544779)
                ws.close(CLOSE_CODES.ERROR, 'WebSocket Error');
            };

            // Create response handler functions for messages we receive in response to our
            // requests to the other side:
            const {
                // Responses to requests for files (chunk parts of binary or BASE64 streams)
                binaryResponseMsgHandler,
                // JSON responses (everything that is not a binary message)
                jsonResponseMsgHandler,
                // Helper: Cancel all open write file streams for unfinished requests for files
                cancelWriteStreams
            }: WebsocketResponseHandler = createResponseHandler(WriteStorage, requests, ws);

            const {
                requestMsgHandler,
                cancelReadStreams
            }: WebsocketRequestHandler = createRequestHandler(getService, ws);

            // The message handler function creation has to happen outside the "onmessage" event
            // handler using them. We don't want to create a new handler function each time an
            // event occurs.
            const handleJsonMsg: (json: string) => void = createJsonMessageHandler(
                requestMsgHandler,
                jsonResponseMsgHandler,
                statistics
            );

            // https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
            // Not usually set: ev.code (number), ev.reason (string)
            ws.onclose = (ev: CloseEvent): void => {
                const error = decorateAsWebsocketError(
                    new Error(ev.reason || 'Unknown reason'),
                    ev.code
                );

                // This always is a rejected promise regardless of websocket close code since we
                // don't have the result that was requested
                requests.forEach(
                    (
                        [_resolveFn, rejectFn]: [PromiseResolveCb<any>, PromiseRejectCb],
                        _requestId: number
                    ): void => rejectFn(error)
                );

                // The initial connect request should not be the cause of a "Request pending
                // upon close" error message (added below). This request will already have been
                // removed if there was no error, but we don't need to check if there was since
                // attempting to delete a non-existing key just returns false (ignored) but works.
                requests.delete(connectRequestId);

                // This is a purely internal cleanup canceling any open read and write streams
                // and is independent of rejection of all open requests above
                cancelReadStreams();
                cancelWriteStreams();

                if (requests.size > 0) {
                    error.message += '; Requests pending upon close: ' + requests.size.toString();
                }

                requests.clear();

                if (ev.code === CLOSE_CODES.NORMAL || ev.code === CLOSE_CODES.PARTNER_DISCONNECT) {
                    wsTracker.resolve(statistics);
                } else {
                    wsTracker.reject(error);
                }
            };

            ws.onmessage = (ev: MessageEvent): void => {
                try {
                    const data = ev.data;

                    if (data instanceof ArrayBuffer) {
                        statistics.received += data.byteLength;

                        // These messages always are responses to our requests for files - if
                        // they are sent from a Buffer (we use base64 strings for binary file
                        // transfer due to limitations of the React Native platform)
                        binaryResponseMsgHandler(data);
                    } else if (typeof data === 'string') {
                        statistics.received += data.length;

                        // These messages can be responses to requests we sent, or requests sent
                        // to us, or parts of base64-encoded file streams that we receive
                        handleJsonMsg(data);
                    }
                } catch (err) {
                    MessageBus.send('error', err);
                    // No details are sent across the wire
                    ws.close(CLOSE_CODES.ERROR, 'Internal error handling received message');
                }
            };
        });
    }

    // The API object is used to resolve the current promise of connectAndRegisterServices()
    // with - as soon as the communication server sends a response to our request #0 sent by
    // the websocket's "onopen" event handler below.
    return {
        promise: wsTracker.promise,
        addService,
        removeService,
        clearServices,
        connect: connectFn,
        send: sendFn,
        close: closeFn,
        stats: pubStats
    };
}
