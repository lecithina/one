// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, SHA256Hash} from './object-recipes';
import type {FileCreation, ObjectCreation, WriteStorageApiObj} from './storage';
import type {
    AccessibleObjectsEventData,
    AccessibleObjectsEventResponse,
    TypedWebSocketFunctions
} from './chum-base';
import type {WebsocketPromiseValue} from './websocket-promisifier';

const MessageBus = require('./message-bus.js').create('chum-client');
const StorageBase = require('./system/storage-base.js');
const MicrodataToObject = require('./microdata-to-object.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * (Module-) global cache used by all Chum importer instances for currently active ONE object
 * (microdata) transfers. Every time a promise is created for a request for a given hash from
 * another instance it is added to this cache. It is removed when the requested object has been
 * written to storage (completely, i.e. including meta file updates in the case of versioned
 * objects and reverse maps). The purpose is to avoid (double) requests for objects which we don't
 * have yet, but which we are about to get.
 * @type {Map.<SHA256Hash,Promise.<ObjectCreation>>}
 */
const objectTransferRequestCache: Map<SHA256Hash, Promise<ObjectCreation<*, *>>> = new Map();

/**
 * Same as objectTransferRequestCache but for BLOBs.
 * @type {Map.<SHA256Hash,Promise.<SHA256Hash>>}
 */
const blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>> = new Map();

/**
 * INNER promise-producing function of getObject that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @private
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>}
 */
const getObjectdoTheWork = async (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketFunctions,
    hash: SHA256Hash
): Promise<ObjectCreation<*, *>> => {
    // A ONE object in microdata format - at least it should be, we need to check it
    // before we can safe it.
    const microdata: string = await TypedWsApi.sendGetObjectAsMicrodataRequest(
        hash
    );

    // We check that we were told the correct hash. We don't use the hash that we could get back
    // from the save-to-storage function because if the hash doesn't match we don't want to
    // write the object in the first place!
    const calculatedHash: SHA256Hash = CryptoHelpers.createCryptoHash(microdata);

    if (calculatedHash !== hash) {
        throw new Error(
            `Hash mismatch, expected: ${hash}, actual: ${calculatedHash}`
        );
    }

    // Instead of storing the string directly we convert the microdata to Javascript object
    // form. This step ensures that the microdata really is a syntactically correct ONE
    // object.
    // This operation throws an Error (object) if it cannot completely parse the
    // microdata to the last character, which leads to a rejected promise - so we don't
    // need to add any additional "if"-checks.
    const obj: OneObjectTypes = MicrodataToObject.convert(microdata);

    try {
        // Once all referenced/linked sub-objects have been stored it is finally okay to store
        // the object. The silly-looking "await" enables the try/catch for this promise.
        return await (
            ObjectRecipes.isVersionedObjectType(obj.type) ?
                WriteStorageApiObj.storeVersionedObject((obj: any)) :
                WriteStorageApiObj.storeUnversionedObject((obj: any))
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Import the ONE object we get in microdata form into our local storage. While the object
 * we store is of course exactly what we get, the overall result in our storage may be
 * different from the remote system: The ID-object the object belongs to may have a very
 * different history, and since we only copy the object itself the Plan for the given object
 * will be different from the Plan for the exact same object on the other system.
 * Array of ONE object microdata and Error objects for failed object retrievals. Those
 * retrievals are recursive - referenced and linked objects/CLOBs/BLOBs are retrieved first,
 * and any error trying to get and save them causes the parent object to fail, since we will
 * only write an object if all its dependencies are there.
 * @private
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>} Returns result of saving the object as well as lists
 * of ONE objects and CLOBs/BLOBs linked by this object - <i>if they had to be transferred</i>
 */
const getObject = (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketFunctions,
    hash: SHA256Hash
): Promise<ObjectCreation<*, *>> => {
    // TODO For multiple Chum syncs running at the same time: Move cache to the module level
    const cached: ?Promise<ObjectCreation<*, *>> = objectTransferRequestCache.get(hash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise: Promise<ObjectCreation<*, *>> = getObjectdoTheWork(
        WriteStorageApiObj,
        TypedWsApi,
        hash
    );

    objectTransferRequestCache.set(hash, promise);

    return promise;
};

/**
 * INNER promise-producing function of getBLOB that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @private
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOBdoTheWork = async (
    TypedWsApi: TypedWebSocketFunctions,
    hash: SHA256Hash
): Promise<SHA256Hash> => {
    const blobResult: FileCreation = await TypedWsApi.sendGetBlobRequest(hash);

    if (blobResult.objHash !== hash) {
        throw new Error(
            `Hash mismatch, expected: ${hash}, actual: ${blobResult.objHash}`
        );
    }

    return hash;
};

/**
 * @private
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOB = (
    TypedWsApi: TypedWebSocketFunctions,
    hash: SHA256Hash
): Promise<SHA256Hash> => {
    const cached: ?Promise<SHA256Hash> = blobTransferRequestCache.get(hash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise = getBLOBdoTheWork(TypedWsApi, hash);

    blobTransferRequestCache.set(hash, promise);

    return promise;
};

/**
 * @private
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {function(SHA256Hash,?SHA256Hash):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @returns {function(AccessibleObjectsEventData)}
 */
const createProcessHashesFn = (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketFunctions,
    onObjectSaved: (hash: SHA256Hash, id?: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash) => void
) => async (
    hashAndTypeList: AccessibleObjectsEventData
): Promise<void> => {
    // ...

    // ...
    // const microdata: string = TypedWsApi.sendGetRecipeAsMicrodataRequest()
    // const microdata: string = TypedWsApi.sendGetObjectAsMicrodataRequest()
    // const blob: FileCreation = TypedWsApi.sendGetBlobRequest()

    // WriteStorageApiObj.storeVersionedObject

    // We send an acknowledgement to increase the quality of the data in the remote instance's
    // exporter section of its Chum object transfer log. With the importer's acknowledgement the
    // exporter can be sure files that it sent were successfully imported by the recipient.
    try {
        await TypedWsApi.sendAcknowledgement(
            hashAndTypeList.map(({hash}) => hash)
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        TypedWsApi.sendErrorEvent(err, 'Error while trying to send acknowledgements');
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
        Array.isArray(data) &&
        data.every((item: mixed): boolean =>
            typeof item === 'object' && item !== null &&
            Object.keys(item).length === 2 &&
            isHash(item.hash) &&
            typeof item.type === 'string' && (item.type === 'BIN' || ObjectRecipes.hasType(item.type))
        )
    ) {
        return ((data: any): AccessibleObjectsEventData);
    }

    throw new TypeError('Bad request: Invalid data: ' + JSON.stringify(data));
};

/**
 * @private
 * @param {TypedWebSocketFunctions} TypedWsApi
 * @param {function(AccessibleObjectsEventData):undefined} processHashes An already partially
 * applied function pre-bound to parameters for a specific importer instance
 * @param {*} data UNTRUSTED NETWORK DATA - expecting AccessibleObjectsEventData
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const accessibleObjectsEventHandler = async (
    TypedWsApi: TypedWebSocketFunctions,
    processHashes: (list: AccessibleObjectsEventData) => Promise<void>,
    data: mixed
): Promise<AccessibleObjectsEventResponse> => {
    // NETWORK DATA: Check before use
    const list: AccessibleObjectsEventData = ensureAccessibleObjectsEventData(data);

    // DECOUPLE the actual processing
    // This function ends right here and now, which means the promise of this function resolves
    // and the communication partner on the other end of the websocket receives a positive
    // response that its ACCESSIBLE_OBJECTS_EVENT message was received and handled. It sent an
    // event - if there are any errors in how we react to the event the sender is not interested
    // in them, only that we received the event.
    setTimeout(() =>
        processHashes(
            list.filter((item, index: number) => hashesStatusResponse[index].needed)
        )
        .catch((err: Error): void =>
            TypedWsApi.sendErrorEvent(err, 'Error while trying to process accessible hashes')
        )
    );

    let hashesStatusResponse: AccessibleObjectsEventResponse;

    try {
        // Check for each hash if we already have such an object. Inform the Chum exporter in
        // the response to the event: It keeps all hashes that it sent us in a cache in RAM
        // which it uses to grant us (the importer) access when we request the object. Informing
        // it about objects that we don't need allows the exporter to remove those hashes from
        // the cache, keeping it small(er).
        hashesStatusResponse = await Promise.all(
            list.map(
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

    return hashesStatusResponse;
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
 * @param {WriteStorageApiObj} options.WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketFunctions} options.TypedWsApi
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
    WriteStorageApiObj,
    TypedWsApi,
    addService,
    removeService,
    logSavedObject,
    logSavedBlob,
    websocketPromise,
    personIdHash,
    personPasswordHash,
    keepRunning = false,
    idObjectsLatestOnly = false
}: {|
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketFunctions,
    addService: (id: number, fn: Function) => mixed,
    removeService: (id: number) => mixed,
    logSavedObject: (hash: SHA256Hash, id?: SHA256Hash) => void,
    logSavedBlob: (hash: SHA256Hash) => void,
    websocketPromise: Promise<WebsocketPromiseValue>,
    personIdHash: SHA256Hash,
    personPasswordHash: SHA256Hash,
    keepRunning?: boolean,
    idObjectsLatestOnly?: boolean
|}): Promise<number> {
    try {
        // This throws an error if authentication fails (we don't get an exact reason)
        await TypedWsApi.sendAuthenticationRequest(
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

    // Create the function that does the actual work of requesting hashes obtained from
    // "accessible objects" events sent by the remote instance's exporter. We create it here for
    // the event handler to create it only once. Inside the event handler a new function would
    // be created each time. The function is run decoupled from the event handler (through
    // setTimeout(..., 0)).
    const processHashes: (AccessibleObjectsEventData) => Promise<void> = createProcessHashesFn(
        WriteStorageApiObj,
        TypedWsApi,
        logSavedObject,
        logSavedBlob
    );

    // Make these services available top the websocket connection managed by the parent module
    addService(
        MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
        (data: mixed): Promise<AccessibleObjectsEventResponse> => accessibleObjectsEventHandler(
            TypedWsApi,
            processHashes,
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
    const remoteTimestamp: number = await TypedWsApi.sendAccessibleObjectsEventsRequest({
        since: 0,
        idObjectsLatestOnly,
        keepRunning
    });

    if (keepRunning) {
        try {
            await websocketPromise;
        } catch (unused) {
            // Here we don't care about the reason (error or not), only that the websocket is gone
        }
    } else {
        // Await the end of the full synchronization
    }

    // TODO send 0 instead unless we had a full sync
    return remoteTimestamp;
};
