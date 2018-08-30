// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {RecipeObj} from './core-types.js';
import type {WriteStorageApi} from './storage.js';
import type {AccessibleObjectsEventData, AccessibleObjectsList} from './chum-base.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';
import type {ImporterRequestFunctions} from './chum-importer-request-functions.js';
import type {TrackingPromiseObj} from './promise-helpers.js';

const ChumImporterRequestFunctions = require('./chum-importer-request-functions.js');
const Instance = require('./instance.js');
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
const isNumber = TypeChecks.isNumber;
const isString = TypeChecks.isString;

const BINARY = ObjectRecipes.BINARY;
const UTF8 = ObjectRecipes.UTF8;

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
        (data.timestamp === undefined || isNumber(data.timestamp)) &&
        Array.isArray(data.list) &&
        data.list.every((item: mixed): boolean =>
            Array.isArray(item) &&
            item.length === 3 &&
            isHash(item[0]) &&
            isString(item[1]) &&
            (
                (item[1] === BINARY && item[2] === null) ||
                (item[1] === UTF8 && item[2] === null) ||
                Array.isArray(TypeChecks.ensureArrayOfSHA256Hash(item[2]))
            )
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
 * @param {function(number)} onTimestampReceived
 * @param {function(SHA256Hash,SHA256Hash=):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @param {function(RecipeObj):undefined} onNewRecipe
 * @returns {function(AccessibleObjectsEventData):Promise.<undefined>} Returns a function that
 * returns a promise that never rejects
 */
const createProcessHashesFn = (
    RequestFunctions: ImporterRequestFunctions,
    onError: (err: Error) => void,
    onTimestampReceived: (number) => void,
    onObjectSaved: (hash: SHA256Hash, id?: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash) => void,
    onNewRecipe: (recipe: RecipeObj) => void
) => async (
    data: mixed  // AccessibleObjectsEventData
): Promise<void> => {
    const {list, timestamp}: AccessibleObjectsEventData = ensureAccessibleObjectsEventData(data);

    MessageBus.send('log', 'Process received hashes ' + JSON.stringify(data));

    // Results not needed because they are logged a) into the Chum object, b) by the Plan
    await Promise.all(
        list.map(
            async ([hash, type, idRefDependencies]: AccessibleObjectsList): Promise<mixed> => {
                if (await StorageBase.exists(hash)) {
                    return;
                }

                if (type === BINARY) {
                    const {objHash} = await RequestFunctions.getBLOB(hash);
                    onBlobSaved(objHash);
                    return;
                }

                if (type === UTF8) {
                    const {objHash} = await RequestFunctions.getCLOB(hash);
                    onBlobSaved(objHash);
                    return;
                }

                if (!ObjectRecipes.hasRecipe(type)) {
                    const {obj, objHash, idHash} = await RequestFunctions.getRecipe(type);
                    onObjectSaved(objHash, idHash);
                    onNewRecipe(obj);
                }

                // Two FLow errors suppressed:
                // 1. idHash can be missing in unversioned object results
                // 2. "idRefDependencies" cannot be null, ensureAccessibleObjectsEventData()
                //    ensures null is only allowed when type is BINARY or UTF8
                // $FlowExpectedError
                const {objHash, idHash} = await RequestFunctions.getObject(hash, idRefDependencies);
                onObjectSaved(objHash, idHash);
            }
        )
    );

    // We send an acknowledgement to increase the quality of the data in the remote instance's
    // exporter section of its Chum object transfer log. With the importer's acknowledgement the
    // exporter can be sure files that it sent were successfully imported by the recipient.
    // The exporter knows if we requested the file. There is no need to differentiate between
    // "we already have that file" and real transfers.
    await RequestFunctions.sendAcknowledgement(
        list.map(([hash]: AccessibleObjectsList): SHA256Hash => hash)
    );

    if (isNumber(timestamp)) {
        // There may still be new events when keepRunning===true, but the first one is received
        // when the initial full synchronization is done.
        onTimestampReceived(timestamp);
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
 * @param {boolean} [options.keepRunning=false]
 * @param {boolean} [options.idObjectsLatestOnly=false] See {@link AccessibleObjectsRequestOptions}
 * property of the same name
 * @param {number} maxNotificationDelay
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
    idObjectsLatestOnly = false,
    maxNotificationDelay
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
    idObjectsLatestOnly?: boolean,
    maxNotificationDelay?: number
|}): Promise<number> {
    // Used to wait for the end condition of the importer. It depends on the asynchronously running
    // processing function, which is an event handler and cannot be used directly for this "async"
    // (promise based) importer main function.
    // All stop conditions for the importer are realized through this promise:
    //   #1: Loss of connection ends the importer (connection error state does not matter)
    //   #2: A full synchronization means there is nothing left to do - if keepRunning === false
    //   #3: Any (importer) error ends the importer
    const importerTracker: TrackingPromiseObj<void> = PromiseHelpers.createTrackingPromise();

    // The remote instance sends a timestamp when it is sure to have sent all hashes created
    // before that time, and when keepRunning is enabled it may send more over time. Here we
    // keep only the latest and highest remote instance timestamp.
    let remoteTimestamp: number = 0;

    // End condition #2 - The very first timestamp is sent after all hashes required for a full
    // synchronization have been sent by the remote. There may be more if keepRunning is true.
    const onTimestampReceived = (timestamp: number): void => {
        remoteTimestamp = timestamp;

        // The 2nd condition merely avoids the tiny overhead of calling resolve() more than
        // once, even if that is okay. Micro-optimization...
        if (!keepRunning && remoteTimestamp > 0) {
            importerTracker.resolve();
        }
    };

    // End condition #3
    const onDecoupledProcessingError = (err: Error): void => {
        // No logError() here because this happens at the end of this function
        importerTracker.reject(err);
    };

    const RequestFunctions: ImporterRequestFunctions = ChumImporterRequestFunctions.createRequestFunctions(
        WriteStorage, WebsocketObj.send
    );

    try {
        MessageBus.send(
            'log',
            'SENT: Authenticate as ' + personIdForAuthAtRemote + ' with ' + secretForAuthAtRemote
        );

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

    // When we need to retrieve a recipe from the remote it is only registered with the running
    // instance in memory. We collect all recipes and only at the end register them with the
    // Instance object in storage.
    const newRecipes: Array<RecipeObj> = [];
    const logNewRecipe = (recipe: RecipeObj): void => {
        newRecipes.push(recipe);
    };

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
            onTimestampReceived,
            logSavedObject,
            logSavedBlob,
            logNewRecipe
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
                (): Promise<void> => processHashesDETACHED(data)
            );
        }
    );

    // Everything above is setup - the next line actually starts the importer. Tell the remote
    // instance's exporter to start sending us "accessible objects" events.
    await RequestFunctions.sendAccessibleObjectsEventsRequest({
        createdAfter: highestRemoteTimestamp,
        idObjectsLatestOnly,
        keepRunning,
        maxNotificationDelay
    });

    // This tracking promise lets us wait for one of the end conditions
    try {
        await Promise.race([
            // End condition #1 - This also is the end condition when keepRunning === true
            // Ignore websocket errors - the parent logs them
            WebsocketObj.promise.catch(ignore => undefined),
            importerTracker.promise
        ]);
    } catch (err) {
        err.stack += (new Error()).stack;

        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // ERROR PATH for registering Recipe objects with Instance object
        // Make sure the recipes are registered whether there is an error or not - cannot use
        // the finally clause to do it because then an error here would overwrite the original
        // error, if there is one. Here we only log it without re-throw, the outer error is more
        // important since an error storing the recipes maybe secondary to the earlier one.
        try {
            await Instance.registerRecipes(newRecipes, WriteStorage);
        } catch (registerRecipesError) {
            registerRecipesError.stack += (new Error()).stack;
            logError(registerRecipesError);
        }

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

    // HAPPY PATH for registering Recipe objects with Instance object
    try {
        await Instance.registerRecipes(newRecipes, WriteStorage);
    } catch (err) {
        err.stack += (new Error()).stack;

        // Logging is done here because the caller waits for both importer and exporter and could
        // log only one error if both fail
        logError(err);

        // In this "happy path" we can throw errors happening here because there is no other
        // chum-importer error that takes priority
        throw err;
    }

    MessageBus.send(
        'log', 'END OF IMPORTER, timestamp: ' + remoteTimestamp
    );

    return remoteTimestamp;
};
