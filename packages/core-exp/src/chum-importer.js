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
    ChumListOfTransfers,
    TypedWebSocketRequestFunctions
} from './chum-base';

/**
 * @typedef {Object} ChumImporterApi
 * @property {function(*):Promise.<AccessibleObjectsEventResponse>} onAccessibleObjectsEvent This
 * event handler function is called when the Chum exporter sends an ACCESSIBLE_OBJECTS_EVENT
 * message.
 * @property {function():undefined} stop
 * @property {function():Promise.<ChumListOfTransfers>} run
 */
export type ChumImporterApi = {|
    onAccessibleObjectsEvent: (data: mixed) => Promise<AccessibleObjectsEventResponse>,
    stop: () => void,
    run: () => Promise<ChumListOfTransfers>
|};

const MessageBus = require('./message-bus.js').create('chum-client');
const StorageBase = require('./system/storage-base.js');
const MicrodataToObject = require('./microdata-to-object.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');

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
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>}
 */
const getObjectdoTheWork = async (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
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
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>} Returns result of saving the object as well as lists
 * of ONE objects and CLOBs/BLOBs linked by this object - <i>if they had to be transferred</i>
 */
const getObject = (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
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
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOBdoTheWork = async (
    TypedWsApi: TypedWebSocketRequestFunctions,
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
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOB = (
    TypedWsApi: TypedWebSocketRequestFunctions,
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
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {function(SHA256Hash,?SHA256Hash):undefined} onObjectSaved
 * @param {function(SHA256Hash):undefined} onBlobSaved
 * @param {AccessibleObjectsEventData} hashAndTypeList
 * @returns {undefined}
 */
const processAccessibleMissingHashes = (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
    onObjectSaved: (hash: SHA256Hash, id?: SHA256Hash) => void,
    onBlobSaved: (hash: SHA256Hash) => void,
    hashAndTypeList: AccessibleObjectsEventData
): void => {
    // Array of null (object already exists in local storage), GetObjectResult and Error objects
    // (for failed object retrievals). The retrievals are recursive - linked objects or BLOBs are
    // retrieved first. Any error trying to get and save them causes the parent object to fail
    // since we will only write an object if all its dependencies are there. Only files we
    // don't already have are requested.
    // const getAccessObjs: Array<GetObjectResult | null | Error> = await
    // PromiseHelpers.settleParallel( accessible.map(async (hash: SHA256Hash): Promise<null |
    // GetObjectResult> => { const exists: boolean = await StorageBase.exists(hash);  if (exists) {
    // return null; }  return getObject(context, [hash]); }) );  getAccessObjs.forEach((result:
    // GetObjectResult | null | Error) => { // We already had this Access object if (result ===
    // null) { return; }  // NOTE: We only need to look at the top level because any errors in
    // lower level objects // are escalated upwards. if (result instanceof Error) { return
    // MessageBus.send('error', 'Error while retrieving object', result); }  // Add the directly
    // accessible object first - always a ONE object (i.e. add as ref.) // Three possible ref.
    // types (union): only the hash, only the id, or both are present const objResult:
    // ObjectCreation<*, *> = result.objResult;  if (objResult.objHash !== undefined &&
    // objResult.idHash !== undefined) { results.versionedReferences.push({ type: 'Reference',
    // hash: objResult.objHash, id: objResult.idHash }); } else if (objResult.objHash === undefined
    // && objResult.idHash !== undefined) { results.idReferences.push({ type: 'Reference', id:
    // objResult.idHash }); } else if (objResult.objHash !== undefined && objResult.idHash ===
    // undefined) { results.unversionedReferences.push({ type: 'Reference', hash: objResult.objHash
    // }); }  // Objects linked from that object for (const prop: string of Object.keys(results)) {
    // results[prop].push(...result.links[prop]); } });

    // We send an acknowledgement to increase the quality of the data in the Chum object
    // transfer log. With the importer's acknowledgement the exporter can be sure files that it
    // sent were successfully imported by the recipient.
    TypedWsApi.sendAcknowledgement(
        hashAndTypeList.map(({hash}) => hash)
    )
    .catch((err: Error) => {
        err.stack += (new Error()).stack;
        MessageBus.send('error', err);
    });
};

/**
 * @private
 * @param {function(AccessibleObjectsEventData):undefined} processHashes An already partially
 * applied function pre-bound to parameters for a specific importer instance
 * @param {*} data UNTRUSTED NETWORK DATA - expecting AccessibleObjectsEventData
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const accessibleObjectsEventHandler = async (
    processHashes: (list: AccessibleObjectsEventData) => void,
    data: mixed  // expected: AccessibleObjectsEventData
): Promise<AccessibleObjectsEventResponse> => {
    // NETWORK DATA: Check before use
    if (
        !Array.isArray(data) ||
        !data.every(
            (item: mixed): boolean =>
                typeof item === 'object' && item !== null &&
                isHash(item.hash) &&
                typeof item.type === 'string' &&
                (item.type === 'BIN' || ObjectRecipes.hasType(item.type))
        )
    ) {
        throw new TypeError(
            'Bad request: Invalid "list" parameter: ' + JSON.stringify(data)
        );
    }

    const list: AccessibleObjectsEventData = ((data: any): AccessibleObjectsEventData);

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

    // DECOUPLE the actual processing
    // This function ends right here and now, which means the promise of this
    // function resolves and the communication partner on the other end of the
    // websocket receives a positive response that its ACCESSIBLE_OBJECTS_EVENT
    // message was received and handled. It sent an event - if there are any errors
    // in how we react to the event the sender is not interested in them, only that
    // we received the event.
    setTimeout(() =>
        processHashes(
            list.filter((item, index: number) => hashesStatusResponse[index].needed)
        )
    );

    //
    return hashesStatusResponse;
};

/**
 * @private
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} personIdHash
 * @param {SHA256Hash} personPasswordHash
 * @param {boolean} [idObjectsLatestOnly] See {@link AccessibleObjectsRequestOptions} property
 * of the same name
 * @param {ChumListOfTransfers} listOfImports
 * @param {boolean} [keepRunning=false] If `true` the Chum importer will tell the other
 * instance's Chum exporter to watch the storage system for new accessible objects and send
 * events back to the importer whenever there are any. In this case both side's importer and
 * exporter will be kept running until stopped explicitly.
 * @returns {Promise.<ChumListOfTransfers>}
 */
const runImporter = async (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
    personIdHash: SHA256Hash,
    personPasswordHash: SHA256Hash,
    listOfImports: ChumListOfTransfers,
    keepRunning?: boolean,
    idObjectsLatestOnly?: boolean
): Promise<ChumListOfTransfers> => {
    try {
        // This throws an error if authentication fails (we don't get an exact reason)
        await TypedWsApi.sendAuthenticationRequest(
            personIdHash, personPasswordHash
        );
    } catch (err) {
        // Replace the generic error message that we received (the remote
        // websocket-request-handler only sends "Error", the local
        // websocket-request-handler module creates an Error with just that word as text)
        err.message = 'Authentication failure - Chum importer aborted';
        err.stack += (new Error()).stack;
        throw err;
    }

    // List of Access object hashes (and subscribe to updates while connected)
    await TypedWsApi.sendAccessibleObjectsEventsRequest({
        since: 0,
        idObjectsLatestOnly,
        keepRunning
    });

    if (!keepRunning) {
        await TypedWsApi.sendDone();
    }

    return listOfImports;
};

/**
 * Function that creates a ChumImporter instance. It returns an object with API functions to use
 * the importer.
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
 * @param {TypedWebSocketRequestFunctions} options.TypedWsApi
 * @param {SHA256Hash} options.personIdHash
 * @param {SHA256Hash} options.personPasswordHash
 * @param {boolean} [options.keepRunning=false] If `true` the Chum importer will tell the other
 * instance's Chum exporter to watch the storage system for new accessible objects and send
 * events back to the importer whenever there are any. In this case both side's importer and
 * exporter will be kept running until stopped explicitly.
 * @param {boolean} [options.idObjectsLatestOnly] See {@link AccessibleObjectsRequestOptions} property
 * of the same name
 * @returns {ChumImporterApi} Returns an object with methods of the Chum importer instance
 */
module.exports.create = function ({
    WriteStorageApiObj,
    TypedWsApi,
    personIdHash,
    personPasswordHash,
    keepRunning,
    idObjectsLatestOnly
}: {|
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
    personIdHash: SHA256Hash,
    personPasswordHash: SHA256Hash,
    keepRunning?: boolean,
    idObjectsLatestOnly?: boolean
|}): ChumImporterApi {
    const listOfImports: ChumListOfTransfers = {
        objects: [],
        hashes: []
    };

    const logSavedObject = (hash: SHA256Hash, id?: SHA256Hash): void => {
        listOfImports.objects.push(({
            type: 'Reference',
            hash,
            id
        }: any));
    };

    const logSavedBlob = (hash: SHA256Hash): void => {
        listOfImports.hashes.push(hash);
    };

    const onAccessibleObjectsEvent = (data: mixed): Promise<AccessibleObjectsEventResponse> =>
        accessibleObjectsEventHandler(
            // Pre-apply all but one remaining parameter of type AccessibleObjectsEventData
            processAccessibleMissingHashes.bind(
                null,  // we don't use "this"
                WriteStorageApiObj,
                TypedWsApi,
                logSavedObject,
                logSavedBlob
            ),
            // The remaining parameter will be a subset of the data in this one
            data
        );

    const stop = () => {
        // "Fire and forget" - the caller does not care about the result, so we must handle
        // errors right here. Which means to log them, at this point we have no other use for them.
        TypedWsApi.sendDone()
        .catch((err: Error) => {
            err.stack += (new Error()).stack;
            MessageBus.send('error', err);
        });
    };

    const run = (): Promise<ChumListOfTransfers> => runImporter(
        WriteStorageApiObj,
        TypedWsApi,
        personIdHash,
        personPasswordHash,
        listOfImports,
        idObjectsLatestOnly
    );

    return {
        onAccessibleObjectsEvent,
        stop,
        run
    };
};
