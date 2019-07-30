/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/**
 * The {@link chum-exporter.module:ts.create|Chum exporter module's create function} accepts a
 * single options object parameter of this type
 * @private
 * @typedef {object} ChumExporterOptions
 * @property {WebsocketPromisifierAPI} WebsocketObj - Websocket-promisifier API object
 * @property {function(SHA256IdfHash)} logRemotePersonIdHash - Report ID hash used for
 * authentication
 * @property {function(SHA256Hash)} logSentObject - Log ONE object transfers
 * @property {function(SHA256Hash)} logSentBlob - Log BLOB transfers
 * @property {function(Error)} logError - Log Errors
 * @property {boolean} localKeepRunningSetting - Keep updating even after a full sync. is done
 */
export interface ChumExporterOptions {
    WebsocketObj: WebsocketPromisifierAPI;
    logRemotePersonIdHash: (idHash: SHA256IdHash<Person>) => void;
    logSentObject: (hash: SHA256Hash<OneObjectTypes>) => void;
    logSentBlob: (hash: SHA256Hash<BLOB | CLOB>) => void;
    logError: (error: Error) => void;
    localKeepRunningSetting: boolean;
}

/**
 * @private
 * @typedef {object} ExporterStats
 * @property {SHA256Hash} [remotePersonId] - The Person object ID hash used by the remote instance
 * for authentication. If the authentication was unsuccessful the value will remain undefined.
 * @property {Set<SHA256Hash>} sentWaitingForImporterAck - Collect hashes for files we sent and
 * when we get the importer's acknowledgement that they were successfully stored on the remote
 * instance remove them. This Set only contains hashes of objects actually requested by and sent
 * to the remote instance.
 * @property {number} nrOfAccessible - The total number of unique and concrete (i.e. non ID)
 * object hashes found while gathering the hashes of all objects accessible to the remote instance
 * @property {number} nrOfAcknowledged - The total number of hashes acknowledged as "processed" by
 * the remote instance. This should be the same as `nrOfAccessible` at the end of the exchange.
 */
export interface ExporterStats {
    remotePersonId: undefined | SHA256IdHash<Person>;
    sentWaitingForImporterAck: Set<SHA256Hash<HashTypes>>;
    nrOfAccessible: number;
    nrOfAcknowledged: number;
}

import {
    BLOB,
    CLOB,
    HashTypes,
    OneObjectTypes,
    Person,
    SHA256Hash,
    SHA256IdHash
} from '@OneCoreTypes';
import {MESSAGE_TYPES} from './chum-base';
import {createOnAuthenticatedFn} from './chum-exporter-authenticator';
import {createAuthenticateFn} from './chum-exporter-service-functions';
import {createMessageBus} from './message-bus';
import {createRethrowingAsyncErrorWrapper} from './util/function';
import {createTrackingPromise} from './util/promise';
import {WebsocketPromisifierAPI} from './websocket-promisifier';

const MessageBus = createMessageBus('chum-exporter');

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
 *      {@link Access|Access object} exists that points to it granting access for a given
 *      user and/or group,
 *    - For each root-level object iterate over the graph created by its hash links.
 *
 * 3. **Sending accessible hashes events** to the remote instance's importer is another
 *    decoupled function decoupled from the one described above.
 *
 * @static
 * @async
 * @param {ChumExporterOptions} options
 * @returns {Promise<Set<SHA256Hash>>} Returns a promise that resolves with a Set object
 * containing the hashes of objects we sent but did not receive an acknowledgement for, so we
 * don't know if the recipient was able to successfully add them to their storage, as well as
 * the Person ID hash they used for authentication
 */
export async function createChumExporter(options: ChumExporterOptions): Promise<ExporterStats> {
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
    const exporterTracker = createTrackingPromise<void>();

    WebsocketObj.promise
        .finally(() => exporterTracker.resolve())
        // WebsocketObj promise failure is handled elsewhere, but we need to handle
        // rejections of the new Promise created by the finally() method
        .catch(ignore => undefined);

    // Tracks the results of the authentication service function called by the remote instance.
    // The authentication either ends in failure or with an authenticated Person ID hash.
    const authenticationTracker = createTrackingPromise<SHA256IdHash<Person>>();

    // End conditions #1 or #4 - Authentication errors are exporter errors
    authenticationTracker.promise.catch((err: Error): void => {
        logError(err);
        exporterTracker.reject(err);
    });

    // Track the end condition of the decoupled running "find accessible objects" object
    // graph iterator with a promise (fits better into our async/await based code than
    // callbacks). The function starts another decoupled function for sending "accessible
    // objects" events to the remote instance, its errors are reported here too.
    const findObjectsTracker = createTrackingPromise<void>();

    // End condition #4 - The iterator errors are exporter errors
    findObjectsTracker.promise.catch((err: Error): void => {
        logError(err);
        exporterTracker.reject(err);
    });

    // Create an exception-intercepting wrapper function for functions we manage but that
    // are invoked by the remote instance through the websocket-promisifier connection. The
    // actual caller only gets a generic error message, the place where the error must be
    // handled is here, however.
    const authServiceFnErrorWrapper = createRethrowingAsyncErrorWrapper(
        authenticationTracker.reject
    );

    const onAuthenticated = createOnAuthenticatedFn({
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
        0,
        MESSAGE_TYPES.AUTHENTICATE,
        authServiceFnErrorWrapper(createAuthenticateFn(onAuthenticated))
    );

    // STEP #1
    // Wait for the remote instance to authenticate a Person ID hash. This triggers the
    // onAuthenticated() callback which enables the services.
    try {
        const remoteId = await authenticationTracker.promise;
        exporterStats.remotePersonId = remoteId;

        // Reporting it adds it to the Chum object right away - an error of the exporter would
        // prevent it from ever getting there. Background: Chum objects are written even when
        // components stop wit an error if files were transferred.
        logRemotePersonIdHash(remoteId);
    } catch (err) {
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
            // End condition #2 - This also is the main end condition when keepRunning
            // Ignore websocket errors - the parent logs them
            WebsocketObj.promise.catch(ignore => undefined),
            exporterTracker.promise
        ]);
    } finally {
        MessageBus.send('log', 'AWAIT EXPORTER PROMISE - DONE');
        [
            MESSAGE_TYPES.AUTHENTICATE,
            MESSAGE_TYPES.RECIPE,
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
            MESSAGE_TYPES.GET_OBJECT,
            MESSAGE_TYPES.GET_BLOB,
            MESSAGE_TYPES.ACKNOWLEDGE
        ].forEach((id: number): void => WebsocketObj.removeService(0, id));
    }

    MessageBus.send(
        'debug',
        'END OF EXPORTER, statistics:\n' +
            '  remotePersonId: ' +
            String(exporterStats.remotePersonId) +
            '\n' +
            '  nrOfAccessible: ' +
            exporterStats.nrOfAccessible +
            '\n' +
            '  nrOfAcknowledged: ' +
            exporterStats.nrOfAcknowledged +
            '\n' +
            '  sentWaitingForImporterAck: ' +
            JSON.stringify(Array.from(exporterStats.sentWaitingForImporterAck))
    );

    return exporterStats;
}
