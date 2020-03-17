/**
 * This modules manages connections and invitations between two ONE instances.
 * Secure connection establishment is based on the exchange of pairing information
 * which are given securely from one instance to the other. How an application manges that
 * is up to it but the underlying functions of generating and accepting these invitations are
 * the same.
 *
 * Further more this should be an extraction of the connection and authentication steps from the
 * chum-sync.
 *
 *
 * @module
 */
import {AnyFunction, WebsocketStatistics} from '@OneCoreTypes';
import {createError} from './errors';
import {getPublicInstanceEncryptionKeyAsBase64} from './instance-crypto';
import {createMessageBus} from './message-bus';
import {createRandomString} from './system/crypto-helpers';
import {createWebSocket} from './system/websocket';
import {createReadonlyTrackingObj} from './util/object';
import {createTrackingPromise, PromiseRejectCb, PromiseResolveCb} from './util/promise';
import {isNumber, isString} from './util/type-checks-basic';
import {CLOSE_CODES} from './websocket-promisifier';

export interface WebsocketPromisifierAPI {
    promise: Promise<WebsocketStatistics>;
    addService: (channel: number, id: number, fn: AnyFunction) => void;
    removeService: (channel: number, id: number) => void;
    clearServices: (channel: number) => void;
    connect: (
        commServerUrl: string,
        connectionTag: string,
        publicKey: string,
        timeout?: number
    ) => Promise<void>;
    send: (type: number, ...args: readonly unknown[]) => Promise<unknown>;
    close: () => void;
    stats: Readonly<WebsocketStatistics>;
}

const MessageBus = createMessageBus('communication-manager');

interface PairingInformation {
    instancePublicKey: string;
    authenticationTag: string;
    connectionTag: string;
}

const pairingInformations = new Map<
    PairingInformation['connectionTag'],
    {pairingInformation: PairingInformation; creationTimestamp: number}
>();
const isValidFor = 60000; // 1 minute

async function generateInvitation(): Promise<PairingInformation> {
    const pairingInformation = {
        authenticationTag: await createRandomString(),
        connectionTag: await createRandomString(),
        instancePublicKey: getPublicInstanceEncryptionKeyAsBase64()
    };

    pairingInformations.set(pairingInformation.connectionTag, {
        pairingInformation,
        creationTimestamp: Date.now()
    });

    return pairingInformation;
}

function validateInvitation(id: PairingInformation['connectionTag']): boolean {
    const pairingInformation = pairingInformations.get(id);

    let isValid;

    if (pairingInformation) {
        isValid = pairingInformation.creationTimestamp <= Date.now() - isValidFor;

        if (isValid) {
            pairingInformations.delete(id);
        }
    }

    return !!isValid;
}

// gets the url for now and then it calls the generateInvitation
// then it uses the websocket promisifier
// import the message obj and use web socket and rewrite the onopen function
// if we use the web socket we have the message id
/**
 * @param {string} url
 * @returns {Promise<void>}
 */
export async function connect(url: string): Promise<void> {
    const pairingInformation = await generateInvitation();
    const valid = validateInvitation(pairingInformation.connectionTag);

    if (valid) {
        // if invitation is valid, accept the connection
        // the url given as parameter is the communication server url
    }

    const webSocketPromisifier = createWebsocketPromisifier();
    await webSocketPromisifier.connect(
        url,
        pairingInformation.connectionTag,
        pairingInformation.instancePublicKey
    );
}

/**
 * The function requires a {@link WriteStorageApi} object provided to object-creating functions
 * run through a Plan creation storage method. Write access is only possible through a Plan.
 * @static
 * available to modules called through a Plan.
 * @returns {WebsocketPromisifierAPI} Returns a {@link WebsocketPromisifierAPI} object
 */
export function createWebsocketPromisifier(): WebsocketPromisifierAPI {
    // These are the services we make available to remote ONE instances.
    const services: Map<number, Map<number, AnyFunction>> = new Map();

    // 2. Exported for external use to control services
    function addService(channel: number, id: number, fn: AnyFunction): void {
        let channelServices = services.get(channel);

        if (channelServices === undefined) {
            channelServices = new Map();
            services.set(channel, channelServices);
        }

        channelServices.set(id, fn);
    }

    function removeService(channel: number, id: number): void {
        const channelServices = services.get(channel);

        if (channelServices === undefined) {
            throw createError('WSP-CRWS3', {channel});
        }

        channelServices.delete(id);
    }

    function clearServices(channel: number): void {
        const channelServices = services.get(channel);

        if (channelServices === undefined) {
            throw createError('WSP-CRWS4', {channel});
        }

        channelServices.clear();
    }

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
    const pubStats = createReadonlyTrackingObj<WebsocketStatistics>(statistics);

    // The promise created here is for the entire websocket connection.
    const wsTracker = createTrackingPromise<WebsocketStatistics>();

    // Created upon connect()
    let ws: WebSocket;

    // The key, a number, is a numeric request ID. The value is a pair of functions: the send
    // request's promise's resolve() and reject() functions, respectively. The promise is
    // created when a request is sent. It can be resolved when a message with the same request
    // ID is received (but the property will be called "responseId" to show it is a response
    // to one of our requests). It can be rejected if communication ends, either because of
    // an error or because it is shut down, so that we don't leave promises hanging.
    const requests: Map<number, [PromiseResolveCb<any>, PromiseRejectCb]> = new Map();

    function sendFn(type: number, ...args: readonly unknown[]): Promise<unknown> {
        return new Promise((resolve, reject) => {
            if (ws === undefined) {
                return reject(
                    createError('WSP-SN1', {
                        name: 'WebsocketError',
                        code: CLOSE_CODES.ERROR
                    })
                );
            }

            if (ws.readyState !== ws.OPEN) {
                return reject(
                    createError('WSP-SN2', {
                        name: 'WebsocketError',
                        code: CLOSE_CODES.ERROR
                    })
                );
            }

            if (!isNumber(type) || type <= 0) {
                return reject(
                    createError('WSP-SN3', {
                        name: 'WebsocketError',
                        code: CLOSE_CODES.ERROR,
                        type,
                        typeofType: typeof type
                    })
                );
            }

            // Always >0 because "0" is the initial message sent by connect(), and there is no
            // open websocket (ws) before that. So a collision of the initial value of
            // requestsSentTotal of 0 with that hard-coded-as-request-ID-of-0 initial request
            // with the first request here is not possible.
            // Ideally that would follow from the code without having to laboriously follow the
            // sequence of events at runtime, but either we would have to initialize the
            // statistics to 1, which might raise eyebrows of anyone looking at that value
            // before connect() was called, or we add an additional variable. I went with the
            // "write a very long comment" solution :-)
            const requestId = statistics.requestsSentTotal;

            statistics.requestsSentTotal += 1;

            // These messages will be passed on to the actual communication partner even
            // though we send it to the communication server
            ws.send(
                JSON.stringify({
                    channel: 0,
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
        });
    }

    function closeFn(): void {
        if (ws === undefined) {
            throw createError('WSP-CL', {name: 'WebsocketError', code: CLOSE_CODES.ERROR});
        }

        ws.close(CLOSE_CODES.NORMAL, 'Application called close()');
    }

    /**
     * @param {string} commServerUrl - The URL of the WebSocket communication server that allows two
     * WebSocket clients to talk to each other.
     * @param {string} connectionTag - identifies the expected partner
     * @param {string} publicKey - the public key of the instance that sends the request
     * @param {number} [timeout=120000] - If the promise is not resolved within this amount of
     * time it is rejected. Default is 2 minutes (2 * 60 seconds * 1,000)
     * @returns {Promise<any>}
     */
    function connectFn(
        commServerUrl: string,
        connectionTag: string,
        publicKey: string,
        timeout: number = 120000
    ): Promise<void> {
        return new Promise((resolve, reject) => {
            MessageBus.send(
                'log',
                'Connect to ' +
                    commServerUrl +
                    ', connectionTag: ' +
                    connectionTag +
                    ', instance public key: ' +
                    publicKey
            );

            ws = createWebSocket(commServerUrl);

            const sendOrig = ws.send.bind(ws);

            const connectRequestId = statistics.requestsSentTotal;

            statistics.requestsSentTotal += 1;

            const timeoutId = setTimeout(() => {
                ws.close(CLOSE_CODES.CONNECT_TIMEOUT, 'Connection timeout');

                return reject(
                    createError('WSP-CTO', {
                        name: 'WebsocketError',
                        code: CLOSE_CODES.CONNECT_TIMEOUT
                    })
                );
            }, timeout);

            function wrappedResolve(): void {
                clearTimeout(timeoutId);
                resolve();
            }

            function wrappedReject(err: Error): void {
                clearTimeout(timeoutId);
                reject(err);
            }

            ws.send = (data: string | ArrayBuffer) => {
                statistics.sent += data instanceof ArrayBuffer ? data.byteLength : data.length;
                return sendOrig(data);
            };

            // This works on node.js (both ws and uws) and browser when receiving a binary message.
            // - ws on node knows "nodebuffer" (Buffer), "arraybuffer" or "fragments"
            // - uws on node only knows "arraybuffer"
            // - browsers know "arraybuffer" and "blob"
            // - react-native knows "arraybuffer" and "blob" BUT represents binary data with
            //   manually constructed very inefficient number[], because React Native cannot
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
            ws.onopen = () => {
                // Same as the send() API object method - except that we don't create a new promise
                // because we use the existing one that creates this entire lexical scope, and we
                // resolve with the API object and not with something returned from the
                // communication server that sends the response.

                // SPECIAL: This request is to the communication server - there is no communication
                // partner until the comm.server connects us to them.
                // FIXED requestId of 0 for this first message
                ws.send(
                    JSON.stringify({
                        channel: 0,
                        requestId: connectRequestId,
                        type: 0, // Reserved type number for the initial registration request
                        args: [connectionTag, publicKey]
                    })
                );

                requests.set(connectRequestId, [wrappedResolve, wrappedReject]);
            };

            // The error leads to the closing of the connection, so the wsTracker promise will be
            // rejected
            ws.onerror = (_ev: Event): void => {
                wrappedReject(
                    createError('WSP-ERR', {
                        name: 'WebsocketError',
                        code: CLOSE_CODES.ERROR
                    })
                );

                // Promise-rejection of the FUNCTION PROMISE (not the websocket promise!) is a
                // pointless NOOP after the "onopen" event, of course. This is meaningful only for
                // errors occurring before the "onopen" event fires.
                // NOTE: onerror has no text (https://stackoverflow.com/a/18804298/544779)
                ws.close(CLOSE_CODES.ERROR, 'WebSocket Error');
            };

            // https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
            // Not usually set: ev.code (number), ev.reason (string)
            ws.onclose = (ev: CloseEvent) => {
                const error = createError('WSP-ONCL', {
                    name: 'WebsocketError',
                    code: ev.code,
                    reason: ev.reason || 'Unknown reason'
                });

                // This always is a rejected promise regardless of websocket close code since we
                // don't have the result that was requested
                requests.forEach(([_resolveFn, rejectFn], _requestId) => rejectFn(error));

                // The initial connect request should not be the cause of a "Request pending
                // upon close" error message (added below). This request will already have been
                // removed if there was no error, but we don't need to check if there was since
                // attempting to delete a non-existing key just returns false (ignored) but works.
                requests.delete(connectRequestId);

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

            ws.onmessage = (ev: MessageEvent) => {
                try {
                    const data = ev.data;

                    if (data instanceof ArrayBuffer) {
                        statistics.received += data.byteLength;

                        // These messages always are responses to our requests for files - if
                        // they are sent from a Buffer (we use base64 strings for binary file
                        // transfer due to limitations of the React Native platform)
                    } else if (isString(data)) {
                        statistics.received += data.length;

                        // These messages can be responses to requests we sent, or requests sent
                        // to us, or parts of base64-encoded file streams that we receive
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
