// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {WriteStorageApi} from './storage';
import type {AccessibleObjectsEventData, HashAndType} from './chum-base';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {ImporterRequestFunctions} from './chum-importer-request-functions';
import type {TrackingPromiseObj} from './promise-helpers';

const ChumImporterRequestFunctions = require('./chum-importer-request-functions.js');
const FunctionHelpers = require('./function-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-importer');
const PromiseHelpers = require('./promise-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isObject = TypeChecks.isObject;

const BINARY = ObjectRecipes.BINARY;

/**
 * @private
 * @param {*} data Network data
 * @returns {AccessibleObjectsEventData} Returns the data but now with Flow type
 * "AccessibleObjectsEventData" and after ensuring the data has the correct structure
 * @throws {TypeError}
 */
const ensureAccessibleObjectsEventData = (data: mixed): AccessibleObjectsEventData => {
    if (
        isObject(data) &&
        typeof data.done === 'boolean' &&
        Array.isArray(data.list) &&
        data.list.every((item: mixed): boolean =>
            isObject(item) &&
            Object.keys(item).length === 2 &&
            isHash(item.hash) &&
            typeof item.type === 'string'
        )
    ) {
        return ((data: any): AccessibleObjectsEventData);
    }

    throw new TypeError('Bad request: Invalid data: ' + JSON.stringify(data));
};

/**
 * Detached function that obtains files from the remote instance and saves them. Since it is not
 * called by anyone it cannot return anything to a caller - that means it must handle all its
 * errors.
 * @private
 * @param {ImporterRequestFunctions} RequestFunctions
 * @param {function(Error)} onError
 * @param {function()} onFullSyncDone
 * @param {function(SHA256Hash,SHA256Hash=):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @returns {function(AccessibleObjectsEventData):Promise.<undefined>} Returns a function that
 * returns a promise that never rejects
 */
const createProcessHashesFn = (
    RequestFunctions: ImporterRequestFunctions,
    onError: (err: Error) => void,
    onFullSyncDone: () => void,
    onObjectSaved: (hash: SHA256Hash, id?: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash) => void
) => async (
    data: mixed
): Promise<void> => {
    const {done, list}: AccessibleObjectsEventData = ensureAccessibleObjectsEventData(data);

    MessageBus.send('log', 'Process received hashes ' + JSON.stringify(data));

    // Results not needed because they are logged a) into the Chum object, b) by the Plan
    await Promise.all(
        list.map(
            async ({hash, type}: HashAndType): Promise<*> => {
                if (await StorageBase.exists(hash)) {
                    return;
                }

                if (type === BINARY) {
                    return RequestFunctions.getBLOB(hash);
                }

                if (!ObjectRecipes.hasType(type)) {
                    await RequestFunctions.getRecipe(type);
                }

                return RequestFunctions.getObject(hash);
            }
        )
    );

    // We send an acknowledgement to increase the quality of the data in the remote instance's
    // exporter section of its Chum object transfer log. With the importer's acknowledgement the
    // exporter can be sure files that it sent were successfully imported by the recipient.
    // The exporter knows if we requested the file. There is no need to differentiate between
    // "we already have that file" and real transfers.
    await RequestFunctions.sendAcknowledgement(
        list.map(({hash}) => hash)
    );

    if (done) {
        // There may still be new events when keepRunning===true, but the main job is done
        onFullSyncDone();
    }
};

/**
 * Function that creates a ChumImporter instance.
 *
 * ## End conditions
 *
 * 1. Loss of connection (connection error state does not matter)
 * 2. A full synchronization means there is nothing left to do - if keepRunning === false
 * 3. Any error ends the importer (incl. errors in detached functions)
 *
 * @param {Object} options An object with options
 * @param {WriteStorageApi} options.WriteStorage
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(SHA256Hash,SHA256Hash=)} options.logSavedObject
 * @param {function(SHA256Hash)} options.logSavedBlob
 * @param {function(SHA256Hash)} options.logError
 * @param {SHA256Hash} options.personIdForAuthAtRemote
 * @param {number} [options.highestRemoteTimestamp=0]
 * @param {boolean} [options.keepRunning=false] If `true` the Chum importer will tell the other
 * instance's Chum exporter to watch the storage system for new accessible objects and send
 * events back to the importer whenever there are any. In this case both side's importer and
 * exporter will be kept running until stopped explicitly.
 * @param {boolean} [options.idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 * property of the same name
 * @returns {Promise.<number>} Returns the time on the remote instance as milliseconds since
 * 1/1/1970 timestamp before which we have all top level accessible objects
 */
module.exports.create = async function ({
    WriteStorage,
    WebsocketObj,
    logSavedObject,
    logSavedBlob,
    logError,
    personIdForAuthAtRemote,
    secretForAuthAtRemote,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    idObjectsLatestOnly = false
}: {|
    WriteStorage: WriteStorageApi,
    WebsocketObj: WebsocketPromisifierAPI,
    logSavedObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    logSavedBlob: (hash: SHA256Hash) => void,
    logError: (Error) => void,
    personIdForAuthAtRemote: SHA256Hash,
    secretForAuthAtRemote: SHA256Hash,
    highestRemoteTimestamp?: number,
    keepRunning?: boolean,
    idObjectsLatestOnly?: boolean
|}): Promise<number> {
    // Used to wait for the end condition of the importer. It depends on the asynchronously running
    // processing function, which is an event handler and cannot be used directly for this "async"
    // (promise based) importer main function.
    // All stop conditions for the importer are realized through this promise:
    //   #1: Loss of connection ends the importer (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (importer) error ends the importer
    const importerTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // End condition #1 - This also is the end condition when keepRunning === true
    // $FlowIssue - https://github.com/facebook/flow/issues/5810
    WebsocketObj.promise
    .finally(() => importerTracker.resolve())
    .catch(ignore => undefined);

    // Used to decide if we can use the remote timestamp of this synchronization as a mark that
    // we have obtained all accessible objects up to that point
    let fullSyncDone: boolean = false;

    // End condition #2
    const onFullSyncDone = (): void => {
        fullSyncDone = true;

        if (!keepRunning) {
            importerTracker.resolve();
        }
    };

    // End condition #3
    const onDecoupledProcessingError = (err: Error): void => {
        // No logError() here because this happens at the end of this function
        importerTracker.reject(err);
    };

    const RequestFunctions: ImporterRequestFunctions = ChumImporterRequestFunctions.createRequestFunctions(
        WriteStorage, WebsocketObj
    );

    try {
        MessageBus.send('log', 'SENT: Authenticate as ' + personIdForAuthAtRemote + ' with ' + secretForAuthAtRemote);

        // This throws an error if authentication fails (we don't get an exact reason)
        await RequestFunctions.sendAuthenticationRequest(
            personIdForAuthAtRemote, secretForAuthAtRemote
        );
    } catch (err) {
        // Replace the generic error message that we received. The remote websocket request
        // handler only sends "Error", the local module creates an Error with just that word as
        // text.
        err.message = 'Authentication failure - Chum importer aborted';
        err.stack += (new Error()).stack;
        throw err;
    }

    MessageBus.send('log', 'DONE: Authenticate as ' + personIdForAuthAtRemote);

    // A second error wrapper function that prevents exceptions from being thrown. This is
    // for fully detached functions started by service functions, whose exceptions would
    // result in "Uncaught error" or an "Unhandled promise rejection" Javascript runtime error.
    const detachedFnErrorWrapper: (Function) => Function = FunctionHelpers.createAsyncErrorWrapper(
        onDecoupledProcessingError, false  // rethrow=false
    );

    // Create the function that does the actual work of requesting hashes obtained from
    // "accessible objects" events sent by the remote instance's exporter. We create it here for
    // the event handler to create it only once. Inside the event handler a new function would
    // be created each time. The function is run decoupled from the event handler (through
    // setTimeout(..., 0)).
    const processHashesDETACHED: (data: mixed) => Promise<void> = detachedFnErrorWrapper(
        createProcessHashesFn(
            RequestFunctions,
            onDecoupledProcessingError,
            onFullSyncDone,
            logSavedObject,
            logSavedBlob
        )
    );

    WebsocketObj.addService(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        (data: mixed): void => {
            // NETWORK DATA: Needs to be checked before use
            // DECOUPLE the actual processing so that the event handler returns right away. This
            // creates a response websocket message to the event-sending remote instance,
            // resolving its event promise. Our processing should be decoupled from the event.
            setTimeout(
                PromiseHelpers.serializeWithType,
                0,
                // Using a fixed string serializes across all connections, if there is more
                // than one. That's probably desirable depending on the impact of system and
                // network load. For per-connection parallelism we need to add a
                // per-connection string.
                'ACCESSIBLE_OBJECTS_EVENT',
                () => processHashesDETACHED(data)
            );
        }
    );

    // Everything above is setup - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    const remoteTimestamp: number = await RequestFunctions.sendAccessibleObjectsEventsRequest({
        createdAfter: highestRemoteTimestamp,
        idObjectsLatestOnly,
        keepRunning
    });

    // This tracking promise lets us wait for one of the end conditions
    try {
        await importerTracker.promise;
    } catch (err) {
        err.stack += (new Error()).stack;

        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // We still make this a rejected promise because the parent decides whether or not to
        // write a Chum object based on what it knows from **both** importer and exporter
        throw err;
    } finally {
        // Cleanup: Disable the event handler. This should not be necessary, but just in case there
        // is an error somewhere and we continue to get accessible-objects events when we no longer
        // should, this causes an error (for the remote instance's exporter sending the event),
        // while the behavior if we leave the event handler attached is undefined (it would do
        // its normal job but we don't want that).
        WebsocketObj.removeService(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT);
    }

    // If we did not obtain every single accessible object we cannot confidently say that we
    // have all objects accessible to us created and made accessible to us on the remote
    // instance before that timestamp.
    const result: number = fullSyncDone ? remoteTimestamp : 0;

    MessageBus.send(
        'log', 'END OF IMPORTER, fullSyncDone: ' + String(fullSyncDone) + ', TS: ' + result
    );

    return result;
};
