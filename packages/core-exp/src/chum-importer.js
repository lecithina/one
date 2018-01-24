// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {OneObjectTypes, SHA256Hash} from './object-recipes';
import type {FileCreation, ObjectCreation, WriteStorageApiObj} from './storage';
import type {
    AccessibleObjectsEventData,
    AccessibleObjectsEventResponse,
    TypedWebSocketRequestFunctions
} from './chum-base';
import type {LinkedObjectsList} from './object-helpers';

/**
 * @typedef {Object} ChumImporterApi
 * @property {function(*):Promise.<AccessibleObjectsEventResponse>} onAccessibleObjectsEvent
 * @property {function():undefined} stop
 * @property {function():Promise.<LinkedObjectsList>} run
 */
export type ChumImporterApi = {|
    onAccessibleObjectsEvent: (data: mixed) => Promise<AccessibleObjectsEventResponse>,
    stop: () => void,
    run: () => Promise<LinkedObjectsList>
|};

/**
 * Manually constructed execution context for the functions called to do the Chum importer's
 * work. If we used OO those would be fields on a ChumImporter class, said functions would
 * be instance methods, and they would access the fields through the implicit "this". See
 * "coding style" discussion - yes that would work just fine, we are experimenting with styles
 * and can easily and relatively quickly refactor everything to a class style.
 *
 * About the Map object properties used as transfer request cache:
 *
 * The caches are used to prevent multiple requests for the same object: Before starting a GET
 * request we can check this map if there already is a request for this same object (identified
 * by hash). Objects can be
 *
 *  - a versioned or unversioned ONE object (LinkedObjectsList),
 *  - a UTF-8 CLOB or BLOB (FileCreation).
 *
 * Key: Hash of an object to be retrieved from the server
 * Value: Promise of the request retrieving the object
 *
 * NO DELETIONS: We don't delete entries from these cache Maps even after the request has
 * finished.
 * @private
 * @typedef {Object} ContextObj
 * @property {TypedWebSocketRequestFunctions} TypedWsApi
 * @property {WriteStorageApiObj} WriteStorageApiObj
 * @property {SHA256Hash} personIdHash
 * @property {string} personPassword
 * @property {Map.<SHA256Hash,Promise.<ObjectCreation>>} objectTransferRequestCache
 * @property {Map.<SHA256Hash,Promise.<SHA256Hash>>} blobTransferRequestCache
 * @property {function():boolean} isCanceled Initially the flag is set to `false`. When it is
 * `true` all running promises are rejected and no new downloads are started.
 */
type ContextObj = {|
    TypedWsApi: TypedWebSocketRequestFunctions,
    WriteStorageApiObj: WriteStorageApiObj,
    personIdHash: SHA256Hash,
    personPassword: string,
    objectTransferRequestCache: Map<SHA256Hash, Promise<ObjectCreation<*, *>>>,
    blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>>,
    isCanceled: () => boolean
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
 * INNER promise-producing function of getObject that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @param {ContextObj} context
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>}
 */
const getObjectdoTheWork = async (
    context: $ReadOnly<ContextObj>,
    hash: SHA256Hash
): Promise<ObjectCreation<*, *>> => {
    // A ONE object in microdata format - at least it should be, we need to check it
    // before we can safe it.
    const microdata: string = await context.TypedWsApi.sendGetObjectAsMicrodataRequest(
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
                context.WriteStorageApiObj.storeVersionedObject((obj: any)) :
                context.WriteStorageApiObj.storeUnversionedObject((obj: any))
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
 * @param {ContextObj} context
 * @param {SHA256Hash} hash
 * @returns {Promise.<ObjectCreation>} Returns result of saving the object as well as lists
 * of ONE objects and CLOBs/BLOBs linked by this object - <i>if they had to be transferred</i>
 */
const getObject = (
    context: $ReadOnly<ContextObj>,
    hash: SHA256Hash
): Promise<ObjectCreation<*, *>> => {
    const cached: ?Promise<ObjectCreation<*, *>> = context.objectTransferRequestCache.get(hash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise: Promise<ObjectCreation<*, *>> = getObjectdoTheWork(context, hash);

    context.objectTransferRequestCache.set(hash, promise);

    return promise;
};

/**
 * INNER promise-producing function of getBLOB that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @param {ContextObj} context
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOBdoTheWork = async (
    context: $ReadOnly<ContextObj>,
    hash: SHA256Hash
): Promise<SHA256Hash> => {
    const blobResult: FileCreation = await context.TypedWsApi.sendGetBlobRequest(hash);

    if (blobResult.objHash === hash) {
        return hash;
    } else {
        MessageBus.send('error', `BLOB ${blobResult.objHash}`);
        throw new Error(
            `Hash mismatch, expected: ${hash}, actual: ${blobResult.objHash}`
        );
    }
};

/**
 * @param {ContextObj} context
 * @param {SHA256Hash} hash
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOB = (
    context: $ReadOnly<ContextObj>,
    hash: SHA256Hash
): Promise<SHA256Hash> => {
    const cached: ?Promise<SHA256Hash> = context.blobTransferRequestCache.get(hash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise = getBLOBdoTheWork(context, hash);

    context.blobTransferRequestCache.set(hash, promise);

    return promise;
};

/**
 * @param {ContextObj} context
 * @param {Array<SHA256Hash>} hashes
 * @returns {undefined}
 */
const processAccessibleMissingHashes = (
    context: $ReadOnly<ContextObj>,
    hashes: Array<SHA256Hash>
): void => {

};

/**
 * @param {ContextObj} context
 * @param {*} data UNTRUSTED NETWORK DATA - expecting AccessibleObjectsEventData
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const accessibleObjectsEventHandler = async (
    context: $ReadOnly<ContextObj>,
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

    let hashesStatus: AccessibleObjectsEventResponse;

    try {
        // Check for each hash if we already have such an object. Inform the Chum exporter -
        // it keeps all hashes that it sent us in a cache in RAM which it uses to grant us
        // (the importer) access when we request the object. Informing it about objects that
        // we don't need allows the exporter to remove those hashes from the cache, keeping
        // it small(er).
        // The silly-looking "await" enables the try/catch for this promise
        hashesStatus = await Promise.all(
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
        processAccessibleMissingHashes(
            context,
            []
        )
    );

    return hashesStatus;
};

/**
 * @param {ContextObj} context
 * @returns {Promise.<undefined>}
 */
const authenticate = async (
    context: $ReadOnly<ContextObj>
): Promise<void> => {
    const authenticated: boolean = await context.TypedWsApi.sendAuthenticationRequest(
        context.personIdHash, context.personPassword
    );

    if (!authenticated) {
        throw new Error('Authentication failed');
    }
};

/**
 * @param {ContextObj} context
 * @returns {Promise.<LinkedObjectsList>}
 */
const run = async (
    context: $ReadOnly<ContextObj>
): Promise<LinkedObjectsList> => {
    const results: LinkedObjectsList = {
        unversionedReferences: [],
        versionedReferences: [],
        idReferences: [],
        hashes: []
    };

    // List of Access object hashes (and subscribe to updates while connected)
    await context.TypedWsApi.sendAccessibleObjectsEventsRequest({
        since: 0,
        sendUpdateEvents: true
    });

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

    await context.TypedWsApi.sendDoneRequest(results);

    return results;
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
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {TypedWebSocketRequestFunctions} TypedWsApi
 * @param {SHA256Hash} personIdHash
 * @param {string} personPassword
 * @returns {ChumImporterApi} Returns an object with methods of the Chum importer instance
 */
module.exports.create = function (
    WriteStorageApiObj: WriteStorageApiObj,
    TypedWsApi: TypedWebSocketRequestFunctions,
    personIdHash: SHA256Hash,
    personPassword: string
): ChumImporterApi {
    // Used read-only through the context object, but placed here so that it can be written only
    // from code within this function.
    let cancelFlag: boolean = false;

    // Common context (object) for all functions that we call. See JSDoc comment for the
    // ContextObj type definition.
    const context: $ReadOnly<ContextObj> = {
        WriteStorageApiObj,
        TypedWsApi,
        personIdHash,
        personPassword,
        objectTransferRequestCache: new Map(),
        blobTransferRequestCache: new Map(),
        isCanceled: () => cancelFlag
    };

    return {
        onAccessibleObjectsEvent: (data: mixed): Promise<AccessibleObjectsEventResponse> =>
            accessibleObjectsEventHandler(context, data),

        stop: () => {
            cancelFlag = true;
        },

        run: async () => {
            try {
                await authenticate(context);

                // The silly-looking "await" enables the try/catch for the promise generated by
                // te run() function
                return await run(context);
            } catch (err) {
                err.stack += (new Error()).stack;
                throw err;
            }
        }
    };
};
