// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from './object-recipes';
import type {WriteStorageApi} from './storage';
import type {AccessibleObjectsEventData, HashAndType} from './chum-base';
import type {WebsocketStatistics, WebsocketPromisifierAPI} from './websocket-promisifier';
import type {ImporterRequestFunctions} from './chum-importer-request-functions';
import type {TrackingPromise} from './promise-helpers';

const ChumImporterRequestFunctions = require('./chum-importer-request-functions.js');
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
        Array.isArray(data) &&
        data.every((item: mixed): boolean =>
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
 * @param {function(SHA256Hash,?SHA256Hash):undefined} onObjectSaved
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
    // This function is called from the accessibleObjectsEventHandler which checked the data, so
    // here we get a verified type, not raw network data.
    data: mixed
): Promise<void> => {
    // The promise of this decoupled function must not throw errors
    try {
        const {done, list}: AccessibleObjectsEventData = ensureAccessibleObjectsEventData(data);

        if (done) {
            // There may still be new events when keepRunning===true, but the main job is done
            onFullSyncDone();
        }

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
    } catch (err) {
        err.stack += (new Error()).stack;
        onError(err);
    }
};

/**
 * Function that creates a ChumImporter instance.
 *
 * The Chum-server listens on the given WebSocket for connections from a Chum-client. Upon
 * connecting the client should supply the ID (hash) and the password for the user it is
 * connecting as. The Chum server is going to locate all objects that that user (ID) has been
 * granted access to.
 *
 * 1) Authentication
 * 2) Subscribe to the optional update events for new accessible objects on the Chum exporter
 * 3) Get list of accessible objects (optional: request update event notifications)
 * 4) For each object
 *    - Check if it already exists, if not
 *    - Retrieve the object
 *    - Retrieve all objects pointed to or referenced by this object
 *    - Save the initial object only after all its children were successfully transferred and saved
 *
 * @param {Object} options
 * @param {WriteStorageApi} options.WriteStorage
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(number,Function)} options.addService The parent module controls the data
 * structure controlling the services because it controls the websocket-promisifier that uses
 * it. We get a function to add or remove services offered by this importer module.
 * @param {function(number)} options.removeService See description of option parameter `addService`
 * @param {function(SHA256Hash,SHA256Hash=)} options.logSavedObject
 * @param {function(SHA256Hash)} options.logSavedBlob
 * @param {Promise.<WebsocketStatistics>} options.websocketPromise Promise of the websocket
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
    addService,
    removeService,
    logSavedObject,
    logSavedBlob,
    websocketPromise,
    personIdForAuthAtRemote,
    secretForAuthAtRemote,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    idObjectsLatestOnly = false
}: {|
    WriteStorage: WriteStorageApi,
    WebsocketObj: WebsocketPromisifierAPI,
    addService: (id: number, fn: Function) => void,
    removeService: (id: number) => void,
    logSavedObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    logSavedBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketStatistics>,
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
    const importerDoneTracker: TrackingPromise<void> = PromiseHelpers.createTrackingPromise();

    // End conditions #1 - This also is the end condition when keepRunning === true
    websocketPromise
    .catch(ignore => undefined)
    .then(() => importerDoneTracker.resolve());

    // Used to decide if we can use the remote timestamp of this synchronization as a mark that
    // we have obtained all accessible objects up to that point
    let fullSyncDone: boolean = false;

    // End condition #2
    const onFullSyncDone = (): void => {
        fullSyncDone = true;

        if (!keepRunning) {
            importerDoneTracker.resolve();
        }
    };

    // End condition #3
    const onDecoupledProcessingError = (err: Error): void => {
        MessageBus.send('error', err);
        importerDoneTracker.reject(err);
    };

    const RequestFunctions: ImporterRequestFunctions = ChumImporterRequestFunctions.createRequestFunctions(
        WriteStorage, WebsocketObj
    );

    try {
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

    // Create the function that does the actual work of requesting hashes obtained from
    // "accessible objects" events sent by the remote instance's exporter. We create it here for
    // the event handler to create it only once. Inside the event handler a new function would
    // be created each time. The function is run decoupled from the event handler (through
    // setTimeout(..., 0)).
    const processHashes: (data: mixed) => Promise<void> = createProcessHashesFn(
        RequestFunctions,
        onDecoupledProcessingError,
        onFullSyncDone,
        logSavedObject,
        logSavedBlob
    );

    addService(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        (data: mixed): void => {
            // NETWORK DATA: Needs to be checked before use
            // DECOUPLE the actual processing so that the event handler returns right away. This
            // creates a response websocket message to the event-sending remote instance,
            // resolving its event promise. Our processing should be decoupled from the event.
            setTimeout(
                () => PromiseHelpers.serializeWithType(
                    // Using a fixed string serializes across all connections, if there is more
                    // than one. That's probably desirable depending on the impact of system and
                    // network load. For per-connection parallelism we need to add a
                    // per-connection string.
                    'ACCESSIBLE_OBJECTS_EVENT',
                    () => processHashes(data)
                ),
                0
            );
        }
    );

    // Everything above is setup - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    const remoteTimestamp: number = await RequestFunctions.sendAccessibleObjectsEventsRequest({
        since: highestRemoteTimestamp,
        idObjectsLatestOnly,
        keepRunning
    });

    // This tracking promise lets us wait for one of the end conditions
    await importerDoneTracker;

    // Cleanup: Disable the event handler. This should not be necessary, but just in case there
    // is an error somewhere and we continue to get accessible-objects events when we no longer
    // should, this causes an error (for the remote instance's exporter sending the event), while
    // the behavior if we leave the event handler attached is undefined (it would do its normal
    // job but we don't want that).
    removeService(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT);

    // If we did not obtain every single accessible object we cannot confidently say that we
    // have all objects accessible to us created and made accessible to us on the remote
    // instance before that timestamp.
    return fullSyncDone ? remoteTimestamp : 0;
};
