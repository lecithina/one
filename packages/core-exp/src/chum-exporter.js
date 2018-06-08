// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';
import type {TrackingPromiseObj} from './promise-helpers.js';
import type {Null, Void} from './type-checks.js';

/**
 * The {@link module:chum-exporter.create|Chum exporter module's create function} accepts a single
 * options object parameter of this type
 * @typedef {Object} ChumExporterOptions
 * @property {WebsocketPromisifierAPI} WebsocketObj Websocket-promisifier API object
 * @property {function(SHA256Hash)} logRemotePersonIdHash Report ID hash used for authentication
 * @property {function(SHA256Hash,SHA256Hash=)} logSentObject Log ONE object transfers
 * @property {function(SHA256Hash)} logSentBlob Log BLOB transfers
 * @property {function(Error)} logError Log Errors
 * @property {boolean} localKeepRunningSetting Keep updating even after a full sync. is done
 */
export type ChumExporterOptions = {|
    WebsocketObj: WebsocketPromisifierAPI,
    logRemotePersonIdHash: (SHA256Hash) => void,
    logSentObject: (hash: SHA256Hash, idHash?: SHA256Hash) => void,
    logSentBlob: (hash: SHA256Hash) => void,
    logError: (error: Error) => void,
    localKeepRunningSetting: boolean
|};

/**
 * @typedef {Object} ExporterStats
 * @property {SHA256Hash=} remotePersonId The Person object ID hash used by the remote instance
 * for authentication
 * @property {Set.<SHA256Hash>} sentWaitingForImporterAck Collect hashes for files we sent and
 * when we get the importer's acknowledgement that they were successfully stored on the remote
 * instance remove them. This Set only contains hashes of objects actually requested by and sent
 * to the remote instance.
 * @property {number} nrOfAccessible The total number of unique and concrete (i.e. non ID)
 * object hashes found while gathering the hashes of all objects accessible to the remote instance
 * @property {number} nrOfAcknowledged The total number of hashes acknowledged as "processed" by
 * the remote instance. This should be the same as `nrOfAccessible` at the end of the exchange.
 */
export type ExporterStats = {|
    remotePersonId: Void<SHA256Hash>,
    sentWaitingForImporterAck: Set<SHA256Hash>,
    nrOfAccessible: number,
    nrOfAcknowledged: number
|};

const ChumBase = require('./chum-base.js');
const ChumExporterFindObjects = require('./chum-exporter-find-objects.js');
const ChumExporterServiceFunctions = require('./chum-exporter-service-functions.js');
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter');
const PromiseHelpers = require('./promise-helpers.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * @private
 * @param {Object} options An object with options
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {TrackingPromiseObj} options.exporterTracker
 * @param {TrackingPromiseObj} options.authenticationTracker
 * @param {TrackingPromiseObj} options.findObjectsTracker
 * @param {ExporterStats} options.exporterStats
 * @param {function(SHA256Hash,SHA256Hash=)} options.logSentObject
 * @param {function(SHA256Hash)} options.logSentBlob
 * @param {function(Error)} options.logError
 * @param {boolean} options.localKeepRunningSetting
 * @returns {function(SHA256Hash)} Function that receives the Person ID hash used for
 * authentication and that then removes the authentication service and sets up the actual
 * exporter services
 */
const createOnAuthenticatedFn = ({
    WebsocketObj,
    exporterTracker,
    authenticationTracker,
    findObjectsTracker,
    exporterStats,
    logSentObject,
    logSentBlob,
    logError,
    localKeepRunningSetting
}: {
    WebsocketObj: WebsocketPromisifierAPI,
    exporterTracker: TrackingPromiseObj<void>,
    authenticationTracker: TrackingPromiseObj<SHA256Hash>,
    findObjectsTracker: TrackingPromiseObj<void>,
    exporterStats: ExporterStats,
    logSentObject: (hash: SHA256Hash, idHash?: SHA256Hash) => void,
    logSentBlob: (hash: SHA256Hash) => void,
    logError: (error: Error) => void,
    localKeepRunningSetting: boolean
}) => (
    remotePersonIdHash: SHA256Hash
): void => {
    MessageBus.send('log', 'onAuthenticated: ' + remotePersonIdHash);

    // The remote instance gets only one chance to call the authentication service
    WebsocketObj.removeService(MESSAGE_TYPES.AUTHENTICATE);

    // THREE IN ONE (multi-purpose data structure)
    // Declared in this module because it is used by several functions (services). Keys are object
    // hashes, values are ID hashes if the hash is for a versioned object, undefined if it is a
    // hash of an unversioned object or a BLOB, and null when the remote instance acknowledged
    // processing of this hash.
    // 1. The key alone is for the actual core function, to determine if a given has is accessible
    // (Map's has(hash) function is used).
    // 2. The ID hash as optional value is a lowest-cost trick to use the same data structure to
    // also be able to lookup ID hashes for accessible versioned objects (Map's get(hash)
    // function is used). This is used by service function sendObject which logs outbound
    // transfers of ONE objects as "Reference" object links, which require an ID hash for
    // versioned objects.
    // 3. Double use the value: Setting it to "null" after acknowledgement by the remote instance
    // is a hack but it's convenient, and it saves lots of space when the list of hashes becomes
    // large compared to other methods to avoid duplicates.
    const accessibleHashes: Map<SHA256Hash, Void<Null<SHA256Hash>>> = new Map();

    // Returns a boolean indicating whether or not the hash was added
    const addAccessible = (
        hash: SHA256Hash,
        idHash?: SHA256Hash
    ): boolean => {
        // Duplicates are possible because the object graph iterator only prevents duplicates
        // within each graph, but a new iterator is created for each Access[Mutable] object, and
        // the object graphs they point to may overlap
        if (accessibleHashes.has(hash)) {
            return false;  // Hash was not added
        } else {
            accessibleHashes.set(hash, idHash);
            exporterStats.nrOfAccessible += 1;
            return true;  // Hash was added
        }
    };
    const isAccessible = (hash: SHA256Hash): boolean => accessibleHashes.has(hash);
    const getIdHash = (hash: SHA256Hash): Void<Null<SHA256Hash>> => accessibleHashes.get(hash);

    const addUnacknowledged = (hash: SHA256Hash): void => {
        exporterStats.sentWaitingForImporterAck.add(hash);
    };

    let iteratorDone = false;
    findObjectsTracker.promise
    .catch(ignore => undefined)
    .then(() => {
        iteratorDone = true;
    });

    // The chum-exporter-iterator function collecting accessible hashes and sending them to the
    // remote importer wants to know about acknowledgements and the resulting sizes of the two
    // structures for accessible hashes and for unacknowledged (files were actually sent) hashes.
    const onAckSubscribers: Set<(number, number) => void> = new Set();
    const subscribeToOnAcknowledgeMsg = (fn: (number, number) => void): void => {
        onAckSubscribers.add(fn);
    };
    const onAcknowledgeMsg = (hashesAcknowledgedByRemote: Array<SHA256Hash>): void => {
        MessageBus.send(
            'log', 'onAcknowledgeMsg: [' + hashesAcknowledgedByRemote.join(',') + ']'
        );

        hashesAcknowledgedByRemote.forEach((hash: SHA256Hash): void => {
            exporterStats.sentWaitingForImporterAck.delete(hash);
            // The ID hash value is no longer needed, reuse the value to store the ACK
            accessibleHashes.set(hash, null);

            exporterStats.nrOfAcknowledged += 1;

            // Inform subscribers about how many entries there still are
            onAckSubscribers.forEach((fn: (number, number) => void): void =>
                fn(
                    exporterStats.nrOfAccessible - exporterStats.nrOfAcknowledged,
                    exporterStats.sentWaitingForImporterAck.size
                )
            );
        });

        // End condition #3
        // 1. We stop when a full synchronization has been achieved (keepRunning is false)
        // 2. Storage iteration over all accessible root nodes is finished and all accessible
        //    hashes have been reported to the remote instance via events (iteratorDone)
        // 3. All accessible hashes sent to the remote importer (the hashes, not the files)
        //    were acknowledged by the remote instance (whether transferred or not needed)
        if (
            !localKeepRunningSetting &&
            iteratorDone &&
            exporterStats.nrOfAccessible === exporterStats.nrOfAcknowledged
        ) {
            exporterTracker.resolve();
        }
    };

    // End condition #3
    // Callback for all functions not called from here, but which are exporter functions. It is
    // like a human organisational structure where you are responsible for employees but the work
    // they do is for and controlled by somebody else. We give them this function to also report
    // any problems to us. In our context they work for the customer (the remote instance
    // sending requests to us), but we sure want to remain in control of them overall.
    const onServiceError = (err: Error): void => {
        // No logError() here because this happens at the end of the create() function which
        // "await"s the promise
        exporterTracker.reject(err);
    };

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const serviceFnErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        onServiceError, true  // rethrow=true to rethrow the intercepted error
    );

    const onIteratorError = (err: Error): void => {
        logError(err);
        // This also rejects the exporterTracker promise (set up in the parent create()
        // function), and since the iterator listens on exporterTracker promise it stops itself.
        findObjectsTracker.reject(err);
    };

    // A second error wrapper function that prevents exceptions from being thrown. This is
    // for fully detached functions started by service functions, whose exceptions would
    // result in "Uncaught error" or an "Unhandled promise rejection" Javascript runtime error.
    const iteratorErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        onIteratorError, false  // rethrow=false
    );

    // The main part of the MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST event handler
    // runs decoupled from the actual event handler through setTimeout. Since that means the
    // service function loses control
    const detachedFindAccessibleObjFn = iteratorErrorWrapper(
        ChumExporterFindObjects.createFindAccessibleObjects(
            WebsocketObj,
            addAccessible,
            subscribeToOnAcknowledgeMsg,
            remotePersonIdHash,
            exporterTracker,
            findObjectsTracker
        )
    );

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
            ChumExporterServiceFunctions.createSendRecipeFn(
                logSentObject
            )
        ],
        [
            MESSAGE_TYPES.GET_OBJECT,
            ChumExporterServiceFunctions.createSendObjectFn(
                logSentObject,
                isAccessible,
                getIdHash,
                addUnacknowledged
            )
        ],
        [
            MESSAGE_TYPES.GET_BLOB,
            ChumExporterServiceFunctions.createSendBlobFn(
                logSentBlob,
                isAccessible,
                addUnacknowledged
            )
        ],
        [
            MESSAGE_TYPES.ACKNOWLEDGE,
            ChumExporterServiceFunctions.createAcknowledgeFn(
                onAcknowledgeMsg
            )
        ]
    ]
    .forEach(([id, fn]: [number, Function]): void => WebsocketObj.addService(
        id,
        serviceFnErrorWrapper(fn)
    ));

    authenticationTracker.resolve(remotePersonIdHash);
};

/**
 * Function that creates a Chum exporter instance.
 *
 * ## End conditions
 *
 * 1. Authentication failure
 * 2. Loss of connection (connection error state does not matter)
 * 3. A full synchronization means there is nothing left to do - if keepRunning === false
 * 4. Any error ends the exporter (incl. errors in detached functions)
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
 * 2. **Finding accessible hashes** is a service function run in response to a request from the
 *    remote instance, but it only checks the arguments received over the network and then spawns a
 *    decoupled function which runs independent of and for much longer than the service request
 *    function, and therefore has no parent that errors could bubble up to automatically. This
 *    function consists of two parts:
 *    - Find the directly accessible root-level objects, i.e. the ones where an
 *      {@link AccessObj|Access object} exists that points to it granting access for a given
 *      user and/or group,
 *    - For each root-level object iterate over the graph created by its hash links.
 *
 * 3. **Sending accessible hashes events** to the remote instance's importer is another
 *    decoupled function decoupled from the one described above.
 *
 * @param {ChumExporterOptions} options
 * @returns {Promise.<Set.<SHA256Hash>>} Returns a promise that resolves with a Set object
 * containing the hashes of objects we sent but did not receive an acknowledgement for, so we
 * don't know if the recipient was able to successfully add them to their storage, as well as
 * the Person ID hash they used for authentication
 */
module.exports.create = async function (
    options: ChumExporterOptions
): Promise<ExporterStats> {
    const {
        WebsocketObj,
        logRemotePersonIdHash,
        logSentObject,
        logSentBlob,
        logError,
        localKeepRunningSetting
    } = options;

    const exporterStats: ExporterStats = {
        remotePersonId: undefined,
        sentWaitingForImporterAck: new Set(),
        nrOfAccessible: 0,
        nrOfAcknowledged: 0
    };

    // Used to wait for the end condition of the exporter. All stop conditions for the importer
    // are realized through this promise.
    const exporterTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // Tracks the results of the authentication service function called by the remote instance.
    // The authentication either ends in failure or with an authenticated Person ID hash.
    const authenticationTracker: TrackingPromiseObj<SHA256Hash> = PromiseHelpers.createTrackingPromise();

    // End conditions #1 or #4 - Authentication errors are exporter errors
    authenticationTracker.promise.catch(exporterTracker.reject);

    // Track the end condition of the decoupled running "find accessible objects" object
    // graph iterator with a promise (fits better into our async/await based code than
    // callbacks). The function starts another decoupled function for sending "accessible
    // objects" events to the remote instance, its errors are reported here too.
    const findObjectsTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // End condition #4 - The iterator errors are exporter errors
    findObjectsTracker.promise.catch(exporterTracker.reject);

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const authServiceFnErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        authenticationTracker.reject, true  // rethrow=true to rethrow the intercepted error
    );

    const onAuthenticated: (SHA256Hash) => void = createOnAuthenticatedFn({
        WebsocketObj,
        exporterTracker,
        authenticationTracker,
        findObjectsTracker,
        exporterStats,
        logSentObject,
        logSentBlob,
        logError,
        localKeepRunningSetting
    });

    // Make these services available to the websocket connection. Initially this is the only
    // service offered by the exporter (saves us from adding code to each function that requires
    // authentication to have happened).
    WebsocketObj.addService(
        MESSAGE_TYPES.AUTHENTICATE,
        authServiceFnErrorWrapper(
            ChumExporterServiceFunctions.createAuthenticateFn(onAuthenticated)
        )
    );

    // STEP #1
    // Wait for the remote instance to authenticate a Person ID hash. This triggers the
    // onAuthenticated() callback which enables the services.
    try {
        const remoteId: SHA256Hash = await authenticationTracker.promise;
        exporterStats.remotePersonId = remoteId;

        // Reporting it adds it to the Chum object right away - an error of the exporter would
        // prevent it from ever getting there. Background: Chum objects are written even when
        // components stop wit an error if files were transferred.
        logRemotePersonIdHash(remoteId);
    } catch (err) {
        err.stack += (new Error()).stack;
        logError(err);

        // POLICY DECISION
        // If the remote instance fails to authenticate the exporter simply does nothing apart
        // from logging the error. Throwing an exception would stop our importer too, and we
        // think it is okay that if one side fails but the other one is successful we should let
        // the now one-sided exchange of files go ahead.
        return exporterStats;
    }

    // STEP #2
    // This tracking promise lets us wait for one of the exporter's end conditions (except
    // authentication failure - here we are past that point)
    // End conditions #3 and #4 - Success: full sync. done, Failure: Error
    try {
        MessageBus.send('log', 'AWAIT EXPORTER PROMISE');

        await Promise.race([
            // End condition #2 - This also is the main end condition when keepRunning === true
            // Ignore websocket errors - the parent logs them
            WebsocketObj.promise.catch(ignore => undefined),
            exporterTracker.promise
        ]);
    } catch (err) {
        err.stack += (new Error()).stack;

        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // We still make this a rejected promise because the parent decides whether or not to
        // write a Chum object based on what it knows from **both** importer and exporter
        throw err;
    } finally {
        MessageBus.send('log', 'AWAIT EXPORTER PROMISE - DONE');
        [
            MESSAGE_TYPES.AUTHENTICATE,
            MESSAGE_TYPES.RECIPE,
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
            MESSAGE_TYPES.GET_OBJECT,
            MESSAGE_TYPES.GET_BLOB,
            MESSAGE_TYPES.ACKNOWLEDGE
        ].forEach(WebsocketObj.removeService);
    }

    MessageBus.send(
        'debug',
        'END OF EXPORTER, statistics:\n' +
        '  remotePersonId: ' + String(exporterStats.remotePersonId) + '\n' +
        '  nrOfAccessible: ' + exporterStats.nrOfAccessible + '\n' +
        '  nrOfAcknowledged: ' + exporterStats.nrOfAcknowledged + '\n' +
        '  sentWaitingForImporterAck: ' + JSON.stringify([...exporterStats.sentWaitingForImporterAck])
    );

    return exporterStats;
};
