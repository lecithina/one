// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';
import type {WebsocketPromisifierAPI, WebsocketStatistics} from './websocket-promisifier';
import type {TrackingPromise} from './promise-helpers';
import type {ExporterEventFunctions} from './chum-exporter-event-functions';

/**
 * The return value of the chum exporter promise
 * @typedef {Object} ChumExporterValue
 * @property {Set.<SHA256Hash>} unacknowledged Hashes of files we sent that went unacknowledged
 * @property {SHA256Hash} [personIdUsedByRemote] Person ID hash used by remote
 */
export type ChumExporterValue = {|
    unacknowledged: Set<SHA256Hash>,
    personIdUsedByRemote: ?SHA256Hash
|};

const ChumBase = require('./chum-base.js');
const ChumExporterEventFunctions = require('./chum-exporter-event-functions.js');
const ChumExporterServiceFunctions = require('./chum-exporter-service-functions.js');
const ChumExporterIterator = require('./chum-exporter-iterator.js');
const MessageBus = require('./message-bus.js').create('chum-exporter');
const PromiseHelpers = require('./promise-helpers.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * Execute a network service function and catch its errors. The caller of the function is
 * the websocket-promisifier, which when it gets a rejected promise returns a generic error
 * message to the remote instance. We create a T-pipe like mechanism to also send the error
 * to the main exporter function's promise, which in turn is used to inform the overall Chum
 * parent module that a service requested by the remote instance had a problem.
 *
 * Three steps (in different places/modules):
 *
 * 1. ONE TIME: The onError callback is provided (you get a new function for step 2). Since this
 *    step is performed only once you get one partially applied function back that can now be
 *    used for all service functions. NOTE: Instead of this callback we could inject the data
 *    structures used by that callback and add its code to the final step #3 wrap-function.
 *    However, the function is more flexible when things change! It's better to inject functions
 *    rather than data structures - flexibility, information hiding, responsibilities of
 *    code remain in their respective lexical scope, etc.
 *
 * 2. MANY TIMES: The service function that is to be watched for errors (but otherwise not
 *    influenced) is provided. This yields a wrapped service function that functions just like
 *    an unwrapped one, except that errors are transparently also sent to the `onError` function
 *    provided in step #1, which changes the overall state of the exporter. Note that without
 *    the wrapper we would have no way to know of errors, since the service functions are called
 *    by the websocket-promisifier.
 *
 * 3. MANY MANY(!) TIMES: The respective wrapped service function is called each time the remote
 *    instance makes a request to our instance's Chum exporter.
 *
 * @private
 * @param {function(Error)} onError
 * @returns {function(Function):function(*):Promise<*>}
 */
const createServiceFnErrorWrapper = (
    onError: (Error) => void
) => (
    fn: Function
) => async (
    ...args
): Promise<mixed> => {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await fn(...args);
    } catch (err) {
        err.stack += (new Error()).stack;
        onError(err);
        throw err;
    }
};

/**
 * Function that creates a Chum exporter instance.
 * @param {ChumExporterOptions} options
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(number,Function)} options.addService The exporter decides itself which services
 * it offers (initially only authentication), but the caller controls the data structure controlling
 * the services because it also controls the websocket-promisifier that uses it. We get a
 * function to add or remove services.
 * @param {function(number)} options.removeService See description of `addService`
 * @param {function(SHA256Hash,SHA256Hash=)} options.logSentObject Log ONE objects
 * @param {function(SHA256Hash)} options.logSentBlob Log BLOBs and CLOBs
 * @param {PromiseWebsocketPromiseValue} options.websocketPromise Promise of the websocket that
 * resolves or rejects when the websocket is closed
 * @param {boolean} options.localKeepRunningSetting Compare with the remote request setting
 * @returns {Promise.<{unacknowledged:Set.<SHA256Hash>,remotePersonId:?SHA256Hash}>} Returns a
 * promise that resolves with a Set object containing the hashes of objects we sent but did not
 * receive an acknowledgement for, so we don't know if the recipient was able to successfully
 * add them to their storage, as well as the Person ID hash they used for authentication
 */
module.exports.create = async function ({
    WebsocketObj,
    addService,
    removeService,
    logSentObject,
    logSentBlob,
    websocketPromise,
    localKeepRunningSetting
}: {|
    WebsocketObj: WebsocketPromisifierAPI,
    addService: (id: number, fn: Function) => void,
    removeService: (id: number) => void,
    logSentObject: (hash: SHA256Hash, idHash: ?SHA256Hash) => void,
    logSentBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketStatistics>,
    localKeepRunningSetting: boolean
|}): Promise<ChumExporterValue> {
    // Used to wait for the end condition of the exporter. All stop conditions for the importer
    // are realized through this promise:
    //   #1: Loss of connection ends the exporter (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (exporter) error ends the exporter
    const exporterDoneTracker: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    const EventFunctions: ExporterEventFunctions = ChumExporterEventFunctions.createEventFunctions(
        WebsocketObj
    );

    // End conditions #1 - This also is the end condition when keepRunning === true
    websocketPromise
    .catch(ignore => undefined)
    .then(() => exporterDoneTracker.resolve());

    let iteratorDone = false;
    const onFindAndSendAccessibleObjectsDone = () => {
        iteratorDone = true;
    };

    // End condition #2
    // 1. Storage iteration over all accessible root nodes is finished and all accessible
    //    hashes have been reported to the remote instance via events (iteratorDone)
    // 2. All accessible hashes were acknowledged by the remote instance (transferred or not)
    const onAcknowledgeMsg = (hashes: Array<SHA256Hash>) => {
        hashes.forEach((hash: SHA256Hash) => {
            unacknowledgedByImporter.delete(hash);
            accessibleHashes.delete(hash);

            if (iteratorDone && accessibleHashes.size === 0 && !localKeepRunningSetting) {
                exporterDoneTracker.resolve();
            }
        });
    };

    // End condition #3
    // Callback for all functions not called from here, but which are exporter functions. It is
    // like a human organisational structure where you are responsible for employees but the work
    // they do is for and controlled by somebody else. We give them this function to also report
    // any problems to us. In our context they work for the customer (the remote instance
    // sending requests to us), but we sure want to remain in control of them overall.
    const onError = (err: Error): void => {
        MessageBus.send('error', err);
        exporterDoneTracker.reject(err);
    };

    // Declared here because it is used by several functions (services). Keys are object hashes,
    // values are ID hashes if the hash is for a versioned object, undefined if it is a hash of
    // an unversioned object or a BLOB.
    const accessibleHashes: Map<SHA256Hash, ?SHA256Hash> = new Map();

    // Collect hashes for files we sent and when we get the importer's acknowledgement that
    // they were successfully stored on the remote instance remove them. This Set only contains
    // hashes of objects actually requested by and sent to the remote instance.
    const unacknowledgedByImporter: Set<SHA256Hash> = new Set();

    // Set after the remote instance authenticated itself. This is written (logged) into the
    // Chum object after it is returned to the calling chum-sync module. It is okay if this remains
    // empty, that just means there was no successful authentication.
    let personIdUsedByRemote: ?SHA256Hash = undefined;

    const onAuthenticated = (personIdHash: SHA256Hash): void => {
        const errorWrapper: (Function) => Function = createServiceFnErrorWrapper(onError);

        personIdUsedByRemote = personIdHash;

        // The main part of the "accessible objects" event handler runs decoupled from the
        // actual event handler through setTimeout
        const detachedFindAccessibleObjFn = ChumExporterIterator.createFindAccessibleObjectsDETACHED(
            EventFunctions,
            // Websocket closed event (status-neutral)
            // $FlowIssue - https://github.com/facebook/flow/issues/5810
            WebsocketObj.promise.finally,
            accessibleHashes.set,
            personIdHash,
            onFindAndSendAccessibleObjectsDone,
            onError
        );

        removeService(MESSAGE_TYPES.AUTHENTICATE);

        [
            [
                MESSAGE_TYPES.RECIPE,
                ChumExporterServiceFunctions.createSendRecipeFn(logSentObject)
            ],
            [
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                ChumExporterServiceFunctions.createFindAccessibleObjectsFn(
                    detachedFindAccessibleObjFn,
                    localKeepRunningSetting
                )
            ],
            [
                MESSAGE_TYPES.GET_OBJECT,
                ChumExporterServiceFunctions.createSendObjectFn(
                    logSentObject,
                    accessibleHashes.has,
                    accessibleHashes.get,
                    unacknowledgedByImporter.add
                )
            ],
            [
                MESSAGE_TYPES.GET_BLOB,
                ChumExporterServiceFunctions.createSendBlobFn(
                    logSentBlob,
                    accessibleHashes.has,
                    unacknowledgedByImporter.add
                )
            ],
            [
                MESSAGE_TYPES.ACKNOWLEDGE,
                ChumExporterServiceFunctions.createAcknowledgeFn(
                    onAcknowledgeMsg
                )
            ]
        ]
        .forEach(([id, fn]: [number, Function]) => addService(
            id,
            errorWrapper(fn)
        ));
    };

    // Make these services available to the websocket connection managed by the parent module.
    // Initially this is the only service offered by the exporter (saves us from adding code to
    // each function that requires authentication to have happened).
    addService(
        MESSAGE_TYPES.AUTHENTICATE,
        ChumExporterServiceFunctions.createAuthenticateFn(onAuthenticated)
    );

    // Setup of the exporter is complete - now this tracking promise lets us wait for one of the
    // end conditions
    await exporterDoneTracker;

    [
        MESSAGE_TYPES.AUTHENTICATE,
        MESSAGE_TYPES.RECIPE,
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
        MESSAGE_TYPES.GET_OBJECT,
        MESSAGE_TYPES.GET_BLOB,
        MESSAGE_TYPES.ACKNOWLEDGE
    ].forEach(removeService);

    // TODO clean up: stop all activities, like accessible object events

    return {
        unacknowledged: unacknowledgedByImporter,
        personIdUsedByRemote
    };
};
