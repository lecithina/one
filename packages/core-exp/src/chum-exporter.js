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
 * The {@link module:chum-exporter.create|Chum exporter module's create function} accepts a single
 * options object parameter of this type
 * @typedef {Object} ChumExporterOptions
 * @property {WebsocketPromisifierAPI} WebsocketObj
 * @property {function(number,Function)} addService
 * @property {function(number)} removeService
 * @property {function(SHA256Hash,?SHA256Hash)} logSentObject
 * @property {function(SHA256Hash)} logSentBlob
 * @property {PromiseWebsocketPromiseValue} websocketPromise
 * @property {boolean} localKeepRunningSetting
 */
export type ChumExporterOptions = {|
    WebsocketObj: WebsocketPromisifierAPI,
    addService: (id: number, fn: Function) => void,
    removeService: (id: number) => void,
    logSentObject: (hash: SHA256Hash, idHash: ?SHA256Hash) => void,
    logSentBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketStatistics>,
    localKeepRunningSetting: boolean
|};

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
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter');
const PromiseHelpers = require('./promise-helpers.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * @private
 * @param {ChumExporterOptions} createOptions: ChumExporterOptions
 * @param {Object} params
 * @param {Function} params.serviceFnErrorWrapper
 * @param {Function} params.detachedFnErrorWrapper
 * @param {functions(Array.<SHA256Hash>)} params.onAcknowledgeMsg
 * @param {Map.<SHA256Hash,?SHA256Hash>} params.accessibleHashes
 * @param {Set.<SHA256Hash>} params.unacknowledgedByImporter
 * @param {TrackingPromise} params.queueProcessorTracker
 * @param {function(SHA256Hash)} params.reportPersonIdUsedForRemoteAuth
 * @returns {function(SHA256Hash)} Returns a function that is called by the Chum exporter
 * service function that authenticates the remote instance and receives the Person ID hash used
 * for authentication
 */
const createOnAuthenticatedFn = (
    createOptions: ChumExporterOptions,
    {
        serviceFnErrorWrapper,
        detachedFnErrorWrapper,
        onAcknowledgeMsg,
        accessibleHashes,
        unacknowledgedByImporter,
        queueProcessorTracker,
        reportPersonIdUsedForRemoteAuth
    }: {
        serviceFnErrorWrapper: Function,
        detachedFnErrorWrapper: Function,
        onAcknowledgeMsg: (hashes: Array<SHA256Hash>) => void,
        accessibleHashes: Map<SHA256Hash, ?SHA256Hash>,
        unacknowledgedByImporter: Set<SHA256Hash>,
        queueProcessorTracker: TrackingPromise<void>,
        reportPersonIdUsedForRemoteAuth: (idHash: SHA256Hash) => void
    }
) => (
    personIdHash: SHA256Hash
): void => {
    const {
        WebsocketObj,
        addService,
        removeService,
        logSentObject,
        logSentBlob,
        localKeepRunningSetting
    } = createOptions;

    const EventFunctions: ExporterEventFunctions = ChumExporterEventFunctions.createEventFunctions(
        WebsocketObj
    );

    reportPersonIdUsedForRemoteAuth(personIdHash);

    // The main part of the MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST event handler
    // runs decoupled from the actual event handler through setTimeout. Since that means the
    // service function loses control
    const detachedFindAccessibleObjFn = detachedFnErrorWrapper(
        ChumExporterIterator.createFindAccessibleObjectsDETACHED(
            EventFunctions,
            // Websocket closed event (status-neutral)
            // $FlowIssue - https://github.com/facebook/flow/issues/5810
            WebsocketObj.promise.finally,
            accessibleHashes.set,
            personIdHash,
            queueProcessorTracker
        )
    );

    removeService(MESSAGE_TYPES.AUTHENTICATE);

    [
        [
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
            ChumExporterServiceFunctions.createFindAccessibleObjectsFn(
                detachedFindAccessibleObjFn,
                localKeepRunningSetting
            )
        ],
        [
            MESSAGE_TYPES.RECIPE,
            ChumExporterServiceFunctions.createSendRecipeFn(logSentObject)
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
        serviceFnErrorWrapper(fn)
    ));
};

/**
 * Function that creates a Chum exporter instance.
 *
 * ## End conditions
 *
 * 1. Loss of connection ends the exporter (connection error state does not matter)
 * 2. A full synchronization means there is nothing left to do - if keepRunning === false
 * 3. Any (exporter) error ends the exporter
 *
 * The exporter instance also needs to be aware of some decoupled functions:
 *
 * 1. **Service functions** called by websocket-promisifier. Their caller has only very limited
 *    error handling: All errors are caught and the remote instance only receives a generic
 *    error message. However, it is this module (chum-exporter) that ultimately controls the
 *    services, even if it is not involved in the actual service function invocation. If there
 *    is an error we probably want to stop the exporter since we are in an undefined state that
 *    should be fixed.
 *
 * 2. <b>Finding accessible hashes</b> is a service function run in response to a request form the
 *    remote instance, but it only checks the arguments received over the network and then spawns a
 *    decoupled function which runs independent of and far much longer than the service request
 *    function, and therefore has no parent to report errors to.
 *
 * 3. <b>Sending accessible hashes events</b> to the remote instance's importer is another
 *    decoupled function.
 *
 * @param {ChumExporterOptions} options
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(number,Function)} options.addService The exporter decides itself which services
 * it offers (initially only authentication), but the caller controls the data structure controlling
 * the services because it also controls the websocket-promisifier that uses it. We get a
 * function to add or remove services.
 * @param {function(number)} options.removeService See description of `addService`
 * @param {function(SHA256Hash,?SHA256Hash)} options.logSentObject Log ONE objects
 * @param {function(SHA256Hash)} options.logSentBlob Log BLOBs and CLOBs
 * @param {PromiseWebsocketPromiseValue} options.websocketPromise Promise of the websocket that
 * resolves or rejects when the websocket is closed
 * @param {boolean} options.localKeepRunningSetting Compare with the remote request setting
 * @returns {Promise.<{unacknowledged:Set.<SHA256Hash>,remotePersonId:?SHA256Hash}>} Returns a
 * promise that resolves with a Set object containing the hashes of objects we sent but did not
 * receive an acknowledgement for, so we don't know if the recipient was able to successfully
 * add them to their storage, as well as the Person ID hash they used for authentication
 */
module.exports.create = async function (
    options: ChumExporterOptions
): Promise<ChumExporterValue> {
    const {
        addService,
        removeService,
        websocketPromise,
        localKeepRunningSetting
    } = options;

    // Used to wait for the end condition of the exporter. All stop conditions for the importer
    // are realized through this promise:
    //   #1: Loss of connection ends the exporter (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (exporter) error ends the exporter
    const exporterDoneTracker: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    // For convenience: Track the end condition of the decoupled running queue processor
    // with a promise (fits better into our async/await based code than callbacks)
    const queueProcessorTracker: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    // End conditions #1 - This also is the end condition when keepRunning === true
    websocketPromise
    .catch(ignore => undefined)
    .then(() => exporterDoneTracker.resolve());

    let iteratorDone = false;
    // $FlowIssue - https://github.com/facebook/flow/issues/5810
    queueProcessorTracker.promise.finally(() => {
        iteratorDone = true;
    });
    queueProcessorTracker.promise.catch(exporterDoneTracker.reject);

    // End condition #2
    // 1. Storage iteration over all accessible root nodes is finished and all accessible
    //    hashes have been reported to the remote instance via events (iteratorDone)
    // 2. All accessible hashes were acknowledged by the remote instance (transferred or not)
    const onAcknowledgeMsg = (hashes: Array<SHA256Hash>): void => {
        hashes.forEach((hash: SHA256Hash) => {
            unacknowledgedByImporter.delete(hash);
            accessibleHashes.delete(hash);

            if (!localKeepRunningSetting && iteratorDone && accessibleHashes.size === 0) {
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
    const onServiceError = (err: Error): void => {
        MessageBus.send('error', err);
        exporterDoneTracker.reject(err);
    };

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const serviceFnErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        onServiceError, true  // rethrow=true to rethrow the intercepted error
    );

    // A second error wrapper function that prevents exceptions from being thrown. This is
    // for fully detached functions started by service functions, whose exceptions would
    // result in "Uncaught error" or an "Unhandled promise rejection" Javascript runtime error.
    const detachedFnErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        onServiceError, false  // rethrow=false
    );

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

    // Make these services available to the websocket connection managed by the parent module.
    // Initially this is the only service offered by the exporter (saves us from adding code to
    // each function that requires authentication to have happened).
    addService(
        MESSAGE_TYPES.AUTHENTICATE,
        serviceFnErrorWrapper(
            ChumExporterServiceFunctions.createAuthenticateFn(
                createOnAuthenticatedFn(
                    options,
                    {
                        serviceFnErrorWrapper,
                        detachedFnErrorWrapper,
                        onAcknowledgeMsg,
                        accessibleHashes,
                        unacknowledgedByImporter,
                        queueProcessorTracker,
                        reportPersonIdUsedForRemoteAuth: (idHash: SHA256Hash) => {
                            personIdUsedByRemote = idHash;
                        }
                    }
                )
            )
        )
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

    return {
        unacknowledged: unacknowledgedByImporter,
        personIdUsedByRemote
    };
};
