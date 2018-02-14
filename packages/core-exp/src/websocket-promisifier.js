// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license MIT License
 * @version 0.0.1
 */

// eslint-disable-next-line no-unused-vars
import type {BinaryMessageHandler, ObjectMessageHandler} from './websocket-response-handler';
import type {WriteStorageApi} from './storage';
import type {TrackingPromise} from './promise-helpers';

/**
 * The websocket promise resolves with the total number of bytes sent and received, as measured
 * by ArrayBuffers' `byteLength` and strings' `length` properties, respectively, i.e. only
 * application data. We cannot measure network bytes.
 * @global
 * @typedef {Object} WebsocketPromiseValue
 * @property {number} sent
 * @property {number} received
 */
export type WebsocketPromiseValue = {|
    sent: number,
    received: number
|};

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
 * {@link module:websocket-promisifier~CLOSE_EVENT|websocket-promisifier~CLOSE_EVENT}
 *
 * Note that none of the API functions need to be bound (they don't use `this`).
 * @global
 * @typedef {Object} WebsocketPromisifierAPI
 * @property {Promise.<{code:number,reason:string}>} promise Promise tracking the websocket that
 * resolves when the websocket is closed
 * @property {function(number,Array.<*>)} send `(type: number, ...args: Array<*>) => Promise<*>`
 * @property {function():Promise.<undefined>} close Function: `() => Promise<void>`
 */
export type WebsocketPromisifierAPI = {|
    promise: Promise<WebsocketPromiseValue>,
    send: (type: number, ...args: Array<mixed>) => Promise<mixed>,
    close: () => void
|};

/**
 * Object type for JSON messages exchanged through the
 * {@link module:websocket-promisifier|websocket-promisifier} module.
 * @global
 * @typedef {Object} MsgObject
 */
export type MsgObject = {|
    // Only present in requests: A strictly increasing integer ID for each request
    requestId?: number,
    // Request type - present only in requests sent to the other party
    type?: number,
    // Only present in requests: Request data
    args?: Array<mixed>,

    // Only present in responses to requests (same integer ID as the request)
    responseId?: number,
    // Either "data" or "chunk" exists in responses. The former is for responses containing a
    // JSON encoded Javascript object.
    data?: Object,
    // If it's binary there is no MsgObject, only a binary Buffer. "null" is used to signal the
    // end of a stream, "string" is used for the chunks of a binary stream encoded as base64.
    chunk?: null | string,
    // If this exists it is interpreted as error. With the exception of errors of our local write
    // streams for received file stream responses the error property is only set in responses to
    // the other party signaling that a request they made could not be fulfilled.
    error?: string,

    // Only used for communication with the proxy communication server. Includes a requestId
    // (message sent to the comm. server) or a responseId (response from comm.server).
    groupName?: string,
    groupSize?: number,
    // Messages from the comm.server not sent in response to a request don't have requestId or
    // responseId, instead they have this:
    commServerMsg?: string
|};

/**
 * Options object for the `connectAndRegisterServices` function of
 * {@link module:websocket-promisifier|websocket-promisifier}
 * @global
 * @typedef {Object} WebsocketConnectOptions
 * @property {WriteStorageApiObj} [WriteStorage]
 * @property {string} commServerUrl
 * @property {string} commServerGroupName
 * @property {function(number):function} getServiceById
 * @property {function(number,number)} [progressReport]
 * @property {number} [progressReportInterval=1000]
 */
export type WebsocketConnectOptions = {|
    WriteStorage: WriteStorageApi,
    commServerUrl: string,
    commServerGroupName: string,
    getServiceById: (id: number) => ?Function,
    progressReport?: (sent: number, received: number) => void,
    progressReportInterval?: number
|};

/**
 * @extends Error
 * @property {'ConnectError'} name
 * @property {number} code
 */
class WebsocketError extends Error {
    code: number;

    constructor (msg: string, code?: number = CLOSE_EVENT.ERROR) {
        super(msg);
        this.name = 'WebsocketError';
        this.code = code;
    }
}

const MessageBus = require('./message-bus.js').create('websocket-promisifier');
const PromiseHelpers = require('./promise-helpers.js');
const TypeChecks = require('./type-checks.js');
const WSFactory = require('./system/websocket');
const WSRequestHandler = require('./websocket-request-handler.js');
const WSResponseHandler = require('./websocket-response-handler.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isObject = TypeChecks.isObject;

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
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent) for the list of codes and
 * code ranges.
 *
 * @type {{
 *   NORMAL: 1000,
 *   NO_STATUS: 1005,
 *   COMM_SERVER_ABNORMAL: 4000,
 *   COMM_SERVER_REGISTRATION_FAILED: 4001,
 *   ERROR: 4010,
 *   PARTNER_DISCONNECT: 4011
 * }}
 */
const CLOSE_EVENT = {
    NORMAL: 1000,
    NO_STATUS: 1005,  // Result of calling ws.close() - without code

    // Codes for connections closed by the communication server. These values are "magic
    // numbers" in the communication server, don't change them, or change them there too.
    COMM_SERVER_ABNORMAL: 4000,
    COMM_SERVER_REGISTRATION_FAILED: 4001,

    // Codes used by ONE instances
    ERROR: 4010,
    PARTNER_DISCONNECT: 4011
};

module.exports.CLOSE_EVENT = CLOSE_EVENT;

/**
 * Handles messages that are not part of the connection but <i>about</i> the connection.
 * @private
 * @param {WebSocket} ws
 * @returns {CommServerHandlerFn} Returns a {@link CommServerHandlerFn} function
 */
const createCommServerHandler = (
    ws: WebSocket
): ObjectMessageHandler => (
    msg: $ReadOnly<MsgObject>
): void => {
    switch (msg.commServerMsg) {

        case 'DISCONNECT':
            if (msg.groupSize === 1) {
                // We are the only one left in the group. We just exit too, which in turn rejects
                // all still open request-promises. If this was a normal closing that all parties
                // expect there will be no open promises. The websocket promise available in
                // the API object will be resolved - or rejected - with that code.
                ws.close(
                    CLOSE_EVENT.PARTNER_DISCONNECT,
                    'All communication partners disconnected from the communication server'
                );
            }
            break;

        default:
            MessageBus.send('alert', 'Received unkonwn message from comm.server', msg);
            break;

    }
};

/**
 * Two types of messages: binary or JSON. The former always are chunks of files streamed to us
 * in response to a request, which is why we can relay such response types to the
 * websocket-response-handler module right away. JSON messages however can be
 * - Requests to us
 * - Responses to our requests
 * - Messages from the communication server
 * @private
 * @param {ObjectMessageHandler} requestHandler
 * @param {ObjectMessageHandler} responseHandler
 * @param {ObjectMessageHandler} commServerHandler
 * @returns {ObjectMessageHandler} Returns a {@link JsonMessageHandlerFn} function
 */
const createJsonMessageHandler = (
    requestHandler: ObjectMessageHandler,
    responseHandler: ObjectMessageHandler,
    commServerHandler: ObjectMessageHandler
) => (
    data: string
): void => {
    // In the error cases below there is no way to find which request may have lead to the
    // response, so we can only make a note, but we cannot find a specific request whose promise
    // we could reject as failed. Such an error always is an error of the connection as a whole.

    // UNKNOWN NETWORK DATA
    let msg: mixed;

    try {
        msg = JSON.parse(data);
    } catch (err) {
        // POLICY DECISION: Ignore such messages
        return MessageBus.send('alert', 'Received unparsable message: ' + data);
    }

    if (typeof msg !== 'object' || msg === null) {
        return MessageBus.send('alert', 'Received message is invalid:' + data);
    }

    // Asynchronous - but no use "await"-ing the result because there is nobody there waiting for
    // it apart from the communication partner that sent the request
    if (typeof msg.requestId === 'number') {
        // Requests to us
        requestHandler(msg);
    } else if (typeof msg.responseId === 'number') {
        // Responses to requests we sent (incl. to the communication server)
        responseHandler(msg);
    } else if (typeof msg.commServerMsg === 'string') {
        // Messages from the communication server.
        commServerHandler(msg);
    } else {
        // POLICY DECISION: Ignore such messages
        MessageBus.send('alert', 'Received message is invalid:' + data);
    }
};

/**
 * TODO Reuse of connection for different purposes: add channels, create only one connection
 *
 * @param {WebsocketConnectOptions} options
 * @param {WriteStorageApiObj} options.WriteStorage Storage API object with write functions
 * made available to modules called through a Plan.
 * @param {string} options.commServerUrl The URL of the WebSocket communication server that
 * allows two WebSocket clients to talk to each other.
 * @param {string} options.commServerGroupName The group name for the communication server
 * intermediary
 * @param {function(number):Function} options.getServiceById A function that maps the requested
 * service ID (integer) to a function that is executed. The result of the function execution is
 * returned to the communication partner. If the result is a promise we wait for the promise to
 * resolve (or reject).
 * @param {function(number,number)} [options.progressReport] If a callback function is given it is
 * called periodically (every second) with four numbers as parameters: the total nr. of sent and
 * received bytes at that point. Progress reports are only made while the websocket connection is
 * in the `OPEN` state.
 * @param {number} [options.progressReportInterval=1000] Delay in milliseconds between calls to the
 * `progressReport` callback. Defaults to 1/second.
 * @returns {Promise.<WebsocketPromisifierAPI>} Returns a promise resolving with a
 * {@link WebsocketPromisifierAPI} object
 */
module.exports.connectAndRegisterServices = function ({
    WriteStorage,
    commServerUrl,
    commServerGroupName,
    getServiceById,
    progressReport,
    progressReportInterval = 1000
}: WebsocketConnectOptions): Promise<WebsocketPromisifierAPI> {
    // NOTE that this promise is for obtaining an API object for a by then established
    // WebSocket connection - it is NOT a promise for the connection!
    return new Promise((resolve, reject): void => {
        // Writing to storage is only allowed if we got a WriteStorageApiObj storage write
        // interface from a Plan-module.
        if (!isObject(WriteStorage)) {
            throw new Error('Mandatory parameter "WriteStorage" is missing');
        }

        MessageBus.send('log', 'Connect to ' + commServerUrl + ' , group: ' + commServerGroupName);

        // TWO DIFFERENT PROMISES: The one for the function we are in is for the connect-request
        // only. The one created here is for the entire websocket connection. The creation of
        // passive "tracking promises" is explained at PromiseHelpers.createTrackingPromise
        const wsPromise: TrackingPromise<WebsocketPromiseValue> = PromiseHelpers.createTrackingPromise();

        // The key, a number, is a numeric request ID. The value is a pair of functions: the send
        // request's promise's resolve() and reject() functions, respectively. The promise is
        // created when a request is sent. It can be resolved when a message with the same request
        // ID is received (but the property will be called "responseId" to show it is a response
        // to one of our requests). It can be rejected if communication ends, either because of
        // an error or because it is shut down, so that we don't leave promises hanging.
        const requests: Map<number, [Function, Function]> = new Map();

        // Increased by 1 for each new message (= request) being sent (not for responses!). The
        // response should (i.e. will, unless improperly implemented) include this ID. This is
        // enough for 9,007,199,254,740,991 requests: If we assume 1000 requests per second
        // there will be duplicate and non-integer request IDs after about 285,616 years:
        // Number.MAX_SAFE_INTEGER / (1000 * 60 * 60 * 24 * 365)
        let requestId: number = 0;

        const ws: WebSocket = new WSFactory.create(commServerUrl);

        // For progress reports to the code using the websocket (reported once per second). The
        // number of sent bytes is obtained by intercepting calls to ws.send(), the number of
        // received bytes is obtained in ws.onmessage. Reporting is started in the ws.onopen
        // handler below.
        const statistics = {
            sent: 0,
            received: 0
        };

        const sendOrig = ws.send.bind(ws);

        // $FlowExpectedError - Assignment to what is declared as read-only property in Flow lib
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
        ws.binaryType = 'arraybuffer';

        const sendFn = (type: number, ...args: Array<mixed>): Promise<mixed> => {
            return new Promise((resolve, reject): void => {
                if (ws.readyState !== ws.OPEN) {
                    return reject(new WebsocketError('Connection is not open'));
                }

                // These messages will be passed on to the actual communication partner even
                // though we send it to the communication server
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
                // NOTE: In response messages this request ID will be in property "responseId"
                requests.set(requestId, [resolve, reject]);

                // Regarding possible overflow see comment at variable creation above
                requestId += 1;
            });
        };

        const closeFn = (): void => {
            ws.close(CLOSE_EVENT.NORMAL, 'Application called close()');
        };

        // The API object is used to resolve the current promise of connectAndRegisterServices()
        // with - as soon as the communication server sends a response to our request #0 sent by
        // the websocket's "onopen" event handler below.
        const API: WebsocketPromisifierAPI = (Object.create(
            null,
            {
                promise: {
                    enumerable: true,
                    configurable: false,
                    writable: false,
                    value: wsPromise.promise
                },
                send: {
                    enumerable: true,
                    configurable: false,
                    writable: false,
                    value: sendFn
                },
                close: {
                    enumerable: true,
                    configurable: false,
                    writable: false,
                    value: closeFn
                }
            }
        ): any);  // Flow does not understand Object.create's return type

        // While the progress report interval stops on its own it does so with a slight delay.
        // To be even more safe and get rid of the delay we need to cancel it in the
        // websocket "onclose" handler.
        let progressReportTimeout;

        // Connected to the communication server but not yet to another ONE instance
        ws.onopen = (): void => {
            if (typeof progressReport === 'function') {
                const makeProgressReport = () => {
                    if (ws.readyState === ws.OPEN) {
                        progressReport(statistics.sent, statistics.received);
                        progressReportTimeout =
                            setTimeout(makeProgressReport, progressReportInterval);
                    }
                };

                progressReportTimeout = setTimeout(makeProgressReport, progressReportInterval);
            }

            // Same as the send() API object method - except that we don't create a new promise
            // because we use the existing one that creates this entire lexical scope, and we
            // resolve with the API object and not with something returned from the
            // communication server that sends the response.

            // SPECIAL: This request is to the communication server - there is no communication
            // partner until the comm.server connects us to them.
            // FIXED requestId of 0 for this first message
            ws.send(
                JSON.stringify({
                    requestId: requestId,
                    type: 'REGISTER',
                    groupName: commServerGroupName
                })
            );

            requests.set(requestId, [() => resolve(API), reject]);

            requestId += 1;
        };

        // The error leads to the closing of the connection, so the wsPromise will be rejected
        ws.onerror = (ev: Event): void => {
            MessageBus.send('alert', 'Websocket Error', ev);

            reject(new WebsocketError('Unspecified Error'));
            // Promise-rejection of the FUNCTION PROMISE (not the websocket promise!) is a
            // pointless NOOP after the "onopen" event, of course. This is meaningful only for
            // errors occurring before the "onopen" event fires.
            // NOTE: onerror does not have a message (https://stackoverflow.com/a/18804298/544779)
            ws.close(CLOSE_EVENT.ERROR, 'WebSocket Error');
        };

        // Create response handler functions for messages we receive in response to our requests
        // to the other side:
        const {
            // Responses to requests for files (chunks that are part of binary or BASE64 streams)
            binaryResponseMsgHandler,
            // JSON responses (everything that is not a binary message)
            jsonResponseMsgHandler,
            // Helper: Cancel all open write file streams for unfinished requests for files
            cancelWriteStreams
        }: {
            binaryResponseMsgHandler: BinaryMessageHandler,
            jsonResponseMsgHandler: ObjectMessageHandler,
            cancelWriteStreams: () => void
        } = WSResponseHandler.createHandlers(
            WriteStorage, requests, ws
        );

        // https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
        // Not usually set: ev.code (number), ev.reason (string)
        ws.onclose = (ev: CloseEvent): void => {
            // Apart from ensuring the progress reports stop right away this performs the final
            // report with the final numbers
            if (typeof progressReport === 'function') {
                clearTimeout(progressReportTimeout);
                progressReport(statistics.sent, statistics.received);
            }

            const error = new WebsocketError(
                ev.reason || 'Unknown reason',
                ev.code || CLOSE_EVENT.ERROR
            );

            // This always is a rejected promise regardless of websocket close code since we don't
            // have the result that was requested
            requests.forEach(
                ([resolveFn, rejectFn]: [Function, Function], requestId: number): void =>
                    rejectFn(error)
            );

            // Special case: Our registration request is answered with rejection and closing of
            // the connection by the communication server
            if (ev.code === CLOSE_EVENT.COMM_SERVER_REGISTRATION_FAILED) {
                // The initial request won't be fulfilled because the comm.server closed the
                // connection and didn't sent a response. Lets not be that request the cause of
                // a "Request pending upon close" error message (added below).
                requests.delete(0);
                // The wsPromise in the API object is going to remain hidden from the caller and it
                // would be rejected below, leading to a Javascript runtime error reporting an
                // uncaught promise. Let's resolve it to prevent that.
                wsPromise.resolve(statistics);
            }

            // This is a purely internal cleanup canceling any open write-streams and is
            // independent of rejection of all open requests above
            cancelWriteStreams();

            if (requests.size > 0) {
                error.message += '; Requests pending upon close: ' + requests.size.toString();
            }

            if (ev.code === CLOSE_EVENT.NORMAL || ev.code === CLOSE_EVENT.PARTNER_DISCONNECT) {
                wsPromise.resolve(statistics);
            } else {
                wsPromise.reject(error);
            }

            requests.clear();
        };

        // The message handler function creation has to happen outside the "onmessage" event
        // handler using them. We don't want to create a new handler function each time an event
        // occurs.
        const handleJsonMsg = createJsonMessageHandler(
            WSRequestHandler.createHandler(getServiceById, ws),
            jsonResponseMsgHandler,
            createCommServerHandler(ws)
        );

        ws.onmessage = (ev: MessageEvent): void => {
            try {
                const data: mixed = ev.data;

                if (data instanceof ArrayBuffer) {
                    statistics.received += data.byteLength;

                    // These messages always are responses to our requests for files - if they are
                    // sent from a Buffer (we use base64 strings for binary file transfer due to
                    // limitations of the React Native platform)
                    binaryResponseMsgHandler(data);
                } else if (typeof data === 'string') {
                    statistics.received += data.length;

                    // These messages can be responses to requests we sent, or requests sent to us,
                    // or parts of base64-encoded file streams that we receive
                    handleJsonMsg(data);
                }
            } catch (err) {
                err.stack += (new Error()).stack;
                MessageBus.send('error', err);
                // No details are sent across the wire
                ws.close(CLOSE_EVENT.ERROR, 'Internal error handling received message');
            }
        };
    });
};
