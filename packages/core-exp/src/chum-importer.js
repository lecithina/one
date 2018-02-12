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
import type {WriteStorageApiObj} from './storage';
import type {QueueAPI} from './queue';
import type {
    AccessibleObjectsEventData,
    AccessibleObjectsEventResponse,
    HashAndType
} from './chum-base';
import type {WebsocketPromiseValue, WebsocketPromisifierAPI} from './websocket-promisifier';
import type {ImporterRequestFunctions} from './chum-importer-request-functions';

const ChumImporterRequestFunctions = require('./chum-importer-request-functions.js');
const Queue = require('./queue.js');
const MessageBus = require('./message-bus.js').create('chum-client');
const ObjectRecipes = require('./object-recipes.js');
const StorageBase = require('./system/storage-base.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isObject = TypeChecks.isObject;

const BINARY = 'BINARY';

/**
 * Detached function that obtains files from the remote instance and saves them. Since it is not
 * called by anyone it cannot return anything to a caller - that means it must handle all its
 * errors.
 * @private
 * @param {ImporterRequestFunctions} RequestFunctions
 * @param {function(SHA256Hash,string)} addTypeToQueue For ONE object types we don't have
 * recipes for park the hash and its type in a queue which is used to obtain the ONE Recipe
 * objects for the given types
 * @param {function(SHA256Hash)} addHashesToQueue Hashes for types for which we have a recipe,
 * or for binary files, are sent to a queue used to limit the number of simultaneous requests to
 * the remote instance
 * @param {function(Error)} onError The function invokes this callback to report errors
 * @param {function(SHA256Hash,?SHA256Hash):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @returns {function(HashAndType)} Returns a promise that never rejects
 */
const createProcessHashesFn = (
    RequestFunctions: ImporterRequestFunctions,
    addTypeToQueue: (hash: SHA256Hash, type: string) => void,
    addHashesToQueue: (hash: SHA256Hash) => void,
    onError: (Error) => void,
    onObjectSaved: (hash: SHA256Hash, id?: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash) => void
) => async (
    hashAndTypeList: Array<HashAndType>
): Promise<void> => {
    try {
        // This function is called from the accessibleObjectsEventHandler which checked the data, so
        // here we get a verified type, not raw network data.

        // Before we can start with the actual objects we have to make sure we have recipes for all
        // types. Going through a Set removes duplicate type strings.
        const uniqueTypeNames: Set<string> = new Set(
            hashAndTypeList.map((o: HashAndType) => o.type)
        );

        await Promise.all(
            [...uniqueTypeNames]
            .filter((type: string) => type !== BINARY || ObjectRecipes.hasType(type))
            .map((type: string) => RequestFunctions.getRecipe(type))
        );

        await Promise.all(
            hashAndTypeList.map(
                ({hash, type}: HashAndType) =>
                    (type === BINARY) ?
                        RequestFunctions.getBLOB(hash) :
                        RequestFunctions.getObject(hash)
            )
        );

        // We send an acknowledgement to increase the quality of the data in the remote instance's
        // exporter section of its Chum object transfer log. With the importer's acknowledgement the
        // exporter can be sure files that it sent were successfully imported by the recipient.
        await RequestFunctions.sendAcknowledgement(
            hashAndTypeList.map(({hash}) => hash)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        onError(err);
    }
};

/**
 * @private
 * @param {*} data Network data
 * @returns {AccessibleObjectsEventData} Returns the data but now with Flow type
 * "AccessibleObjectsEventData" and after ensuring the data has the correct structure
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
            typeof item.type === 'string' && (item.type === BINARY || ObjectRecipes.hasType(item.type))
        )
    ) {
        return ((data: any): AccessibleObjectsEventData);
    }

    throw new TypeError('Bad request: Invalid data: ' + JSON.stringify(data));
};

/**
 * @private
 * @param {function(HashAndType):undefined} processHashes An already partially applied function
 * pre-bound to parameters for a specific importer instance
 * @param {function()} onFullSync
 * @param {*} data UNTRUSTED NETWORK DATA - expecting AccessibleObjectsEventData
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const accessibleObjectsEventHandler = async (
    processHashes: (list: Array<HashAndType>) => Promise<void>,
    onFullSync: () => void,
    data: mixed
): Promise<AccessibleObjectsEventResponse> => {
    // NETWORK DATA: Check before use
    const event: AccessibleObjectsEventData = ensureAccessibleObjectsEventData(data);

    if (event.done) {
        onFullSync();
    }

    let filesWeNeed: AccessibleObjectsEventResponse;

    try {
        // Check for each hash if we already have such an object. Inform the Chum exporter in
        // the response to the event: It keeps all hashes that it sent us in a cache in RAM
        // which it uses to grant us (the importer) access when we request the object. Informing
        // it about objects that we don't need allows the exporter to remove those hashes from
        // the cache, keeping it small(er).
        filesWeNeed = await Promise.all(
            event.list.map(
                async ({hash}: {hash: SHA256Hash}) => ({
                    hash,
                    needed: !(await StorageBase.exists(hash))
                })
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // DECOUPLE the actual processing
    // This function ends right here and now, which means the promise of this function resolves
    // and the communication partner on the other end of the websocket receives a positive
    // response that its ACCESSIBLE_OBJECTS_EVENT message was received and handled. It sent an
    // event - if there are any errors in how we react to the event the sender is not interested
    // in them, only that we received the event.
    setTimeout(
        () => {
            processHashes(
                event.list.filter((item, index: number) => filesWeNeed[index].needed)
            );
        },
        0
    );

    return filesWeNeed;
};

/**
 * @typedef {Object} RecipeWaitingRoom
 * @property {function(SHA256Hash,string)} add
 * @property {function(string)} remove
 */
type RecipeWaitingRoom = {|
    add: (SHA256Hash, string) => void,
    remove: (string) => void
|};

/**
 * Used to park hashes for which we don't have a recipe. Once we obtained the recipe from the
 * remote instance they are all transferred to the hashesQueue.
 * @private
 * @returns {RecipeWaitingRoom}
 */
const createRecipeWaitingArea = () => {
    // For parking hashes for which we don't have a recipe. Once we obtained the recipe from the
    // remote instance they are all transferred to the hashesQueue.
    const hashesWaitingForRecipe: Map<string, Set<SHA256Hash>> = new Map();

    const add = (hash: SHA256Hash, type: string) => {
        const hashes: ?Set<SHA256Hash> = hashesWaitingForRecipe.get(type);

        if (hashes instanceof Set) {
            hashes.add(hash);
        } else {
            hashesWaitingForRecipe.set(type, new Set([hash]));
        }
    };

    const remove = (type: string): void => {
        hashesWaitingForRecipe.delete(type);
    };

    return {
        add,
        remove
    };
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
 * @param {WebsocketPromisifierAPI} options.WebsocketObj
 * @param {function(number,Function)} options.addService The exporter decides itself which services
 * it offers (initially only authentication), but the parent controls the data structure
 * controlling the services because it controls the websocket-promisifier that uses it. We get a
 * function to add or remove services.
 * @param {function(number)} options.removeService See description of option parameter `addService`
 * @param {function(SHA256Hash,SHA256Hash=)} logSavedObject
 * @param {function(SHA256Hash)} logSavedBlob
 * @param {Promise.<WebsocketPromiseValue>} websocketPromise Promise of the websocket
 * @param {SHA256Hash} options.personIdHash
 * @param {SHA256Hash} options.personPasswordHash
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
    personIdHash,
    personPasswordHash,
    highestRemoteTimestamp = 0,
    keepRunning = false,
    idObjectsLatestOnly = false
}: {|
    WriteStorage: WriteStorageApiObj,
    WebsocketObj: WebsocketPromisifierAPI,
    addService: (id: number, fn: Function) => void,
    removeService: (id: number) => void,
    logSavedObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    logSavedBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketPromiseValue>,
    personIdHash: SHA256Hash,
    personPasswordHash: SHA256Hash,
    highestRemoteTimestamp?: number,
    keepRunning?: boolean,
    idObjectsLatestOnly?: boolean
|}): Promise<number> {
    const RequestFunctions: ImporterRequestFunctions = ChumImporterRequestFunctions.createRequestFunctions(
        WriteStorage, WebsocketObj
    );

    try {
        // This throws an error if authentication fails (we don't get an exact reason)
        await RequestFunctions.sendAuthenticationRequest(
            personIdHash, personPasswordHash
        );
    } catch (err) {
        // Replace the generic error message that we received. The remote websocket request
        // handler only sends "Error", the local module creates an Error with just that word as
        // text.
        err.message = 'Authentication failure - Chum importer aborted';
        err.stack += (new Error()).stack;
        throw err;
    }

    const hashesQueue: QueueAPI<SHA256Hash> = Queue.create();
    const recipeWaitingRoom: RecipeWaitingRoom = createRecipeWaitingArea();

    const onHashesProcessingError = (err: Error): void => {
        // ... TODO Stop the importer? Just log?
    };

    // Create the function that does the actual work of requesting hashes obtained from
    // "accessible objects" events sent by the remote instance's exporter. We create it here for
    // the event handler to create it only once. Inside the event handler a new function would
    // be created each time. The function is run decoupled from the event handler (through
    // setTimeout(..., 0)).
    const processHashes: (Array<HashAndType>) => Promise<void> = createProcessHashesFn(
        RequestFunctions,
        recipeWaitingRoom.add,
        hashesQueue.enqueue,
        onHashesProcessingError,
        logSavedObject,
        logSavedBlob
    );

    let fullSyncOccurred: boolean = false;

    const onFullSync = (): void => {
        fullSyncOccurred = true;
    };

    // Make these services available top the websocket connection managed by the parent module
    addService(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        (data: mixed): Promise<AccessibleObjectsEventResponse> => accessibleObjectsEventHandler(
            processHashes,
            onFullSync,
            data
        )
    );

    addService(
        MESSAGE_TYPES.ERROR_EVENT,
        (data: mixed): void => {
            // For now we only log it. We expect the connection to be closed with an error as
            // the real action, which is already handled.
            if (typeof data === 'string') {
                MessageBus.send('error', data);
            }
        }
    );

    // TODO timestamp this can only be used if we get a full synchronization
    const remoteTimestamp: number = await RequestFunctions.sendAccessibleObjectsEventsRequest({
        since: highestRemoteTimestamp,
        idObjectsLatestOnly,
        keepRunning
    });

    // The importer stops
    // - Strict error handling: When there is any error in the importer.
    // - When the connection is closed. Only the fact that it is closed matters, not why
    //   (that is handled by the parent module that controls the websocket connection).
    // - When keepRunning===false and we have obtained all accessible objects.

    // This performs three independent actions:
    // - Ignore the result of the websocket promise, which does not matter to the importer
    // - Reject the tracking promise for the processing of accessible hashes if it has not been
    //   fulfilled yet, since it won't be able to complete, and without connection there will be
    //   no more "accessible objects" events and the processing function cannot reject the promise
    // - Wait for the end of the Chum synchronization, for which the websocket connection is a
    //   reliable indicator TODO
    await websocketPromise.catch(ignored => undefined);

    return fullSyncOccurred ? remoteTimestamp : 0;
};
