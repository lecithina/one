// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypes,
    RecipeObj,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';
import type {
    FileCreation,
    ObjectCreation,
    UnversionedObjectCreation,
    WriteStorageApiObj
} from './storage';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';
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
 * @private
 * @typedef {Object} GetObjectResult
 * @property {ObjectCreation} objResult
 * @property {LinkedObjectsList} links
 */
type GetObjectResult = {|
    objResult: ObjectCreation<*, *>,
    links: LinkedObjectsList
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
 * @property {Map.<SHA256Hash, Promise.<GetObjectResult>>} objectTransferRequestCache
 * @property {Map.<SHA256Hash, Promise.<Array.<GetObjectResult>>>} idObjectTransferRequestCache
 * @property {Map.<SHA256Hash, Promise.<SHA256Hash>>} blobTransferRequestCache
 * @property {function():boolean} isCanceled Initially the flag is set to `false`. When it is
 * `true` all running promises are rejected and no new downloads are started.
 */
type ContextObj = {|
    TypedWsApi: TypedWebSocketRequestFunctions,
    WriteStorageApiObj: WriteStorageApiObj,
    personIdHash: SHA256Hash,
    personPassword: string,
    objectTransferRequestCache: Map<SHA256Hash, Promise<GetObjectResult>>,
    idObjectTransferRequestCache: Map<SHA256Hash, Promise<Array<GetObjectResult>>>,
    blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>>,
    isCanceled: () => boolean
|};

const MessageBus = require('./message-bus.js').create('chum-client');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const MicrodataToObject = require('./microdata-to-object.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectHelpers = require('./object-helpers.js');
const ChumBase = require('./chum-base.js');
const Instance = require('./instance.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;

/**
 * Finds all hashes linking to other ONE objects ("Reference" links to versioned or
 * unversioned objects, and to ID objects, which means all or the latest version of a
 * versioned object), UTF-8 CLOBs (hash), BLOBs (hash).
 * If the linked object does not yet exist in our storage we retrieve it.
 * @param {ContextObj} context
 * @param {OneObjectTypes} obj A ONE object.
 * @param {SHA256Hash[]} path The hash-to-hash link path to the given object starting from
 * one of the directly accessible objects (for which there was a direct access grant on the
 * remote instance)
 * @returns {Promise.<LinkedObjectsList>} Returns a list of linked ONE objects and
 * CLOBs/BLOBs <i>that were transferred from the remote instance</i>
 */
const getLinkedObjects = async (
    context: $ReadOnly<ContextObj>,
    obj: OneObjectTypes,
    path: SHA256Hash[] = []
): Promise<LinkedObjectsList> => {
    const linkLists: LinkedObjectsList = ObjectHelpers.findLinks(obj);

    // If we have a recipe for such a type we accept it. If not, we first get the recipe,
    // save it and register it.
    // WAIT: Here we "await" the results before continuing because if we receive an object
    // before the the recipe is "active" there will be an error (unknown object type).
    if (!ObjectRecipes.hasType(obj.type)) {
        const recipeMicrodata: string = await context.TypedWsApi.sendGetRecipeAsMicrodataRequest(
            obj.type
        );

        const recipe: RecipeObj = MicrodataToObject.convert(recipeMicrodata);

        // Save it and register it with the instance so that it is available at startup
        let recipeCreation: UnversionedObjectCreation<RecipeObj>;

        try {
            [, recipeCreation] = (
                await Instance.registerRecipes([recipe], context.WriteStorageApiObj): any
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // Add recipe to the list of transferred unversioned objects
        if (recipeCreation.status === StorageBaseCommon.CREATION_STATUS.NEW) {
            linkLists.unversionedReferences.push({
                type: 'Reference',
                hash: recipeCreation.objHash
            });
        }
    }

    // We deliberately don't "await" the promises for I/O parallelism. Promise.all instead of
    // PromiseHelpers.settleParallel because any error anywhere leads to an error of the
    // parent object.

    const objectTransfers: Promise<Array<null | GetObjectResult>> = Promise.all(
        [...linkLists.unversionedReferences, ...linkLists.versionedReferences]
        .map(
            async (
                ref: UnversionedReferenceObj | VersionedReferenceObj
            ): Promise<null | GetObjectResult> => {
                const exists: boolean = await StorageBase.exists(ref.hash);

                if (exists) {
                    return null;
                }

                return getObject(context, [...path, ref.hash]);
            }
        )
    );

    const blobTransfers: Promise<Array<null | SHA256Hash>> = Promise.all(
        linkLists.hashes.map(
            async (hash: SHA256Hash): Promise<null | SHA256Hash> => {
                const exists: boolean = await StorageBase.exists(hash);

                if (exists) {
                    return null;
                }

                return getBLOB(context, [...path, hash]);
            }
        )
    );

    const totalTransfers: LinkedObjectsList = {
        unversionedReferences: [],
        versionedReferences: [],
        idReferences: [],
        // Remove entries for already existing files for which no transfer was done
        // filter(Boolean) is a special Flow hack - the only array filter(...) Flow accepts for
        // type refinement of array elements
        hashes: (await blobTransfers).filter(Boolean)
    };

    // Remove entries for already existing files for which no transfer was done
    // filter(Boolean) is a special Flow hack - the only array filter(...) Flow accepts for
    // type refinement of array elements
    (await objectTransfers)
    .filter(Boolean)
    .forEach((result: GetObjectResult) => {
        if (result.objResult.idHash === undefined) {
            totalTransfers.unversionedReferences.push({
                type: 'Reference',
                hash: result.objResult.objHash
            });
        } else {
            totalTransfers.versionedReferences.push({
                type: 'Reference',
                hash: result.objResult.objHash,
                id: result.objResult.idHash
            });
        }

        totalTransfers.unversionedReferences.push(...result.links.unversionedReferences);
        totalTransfers.versionedReferences.push(...result.links.versionedReferences);
        totalTransfers.idReferences.push(...result.links.idReferences);
        totalTransfers.hashes.push(...result.links.hashes);
    });

    // If - and only if! - all transfers of linked objects and (CLOB, BLOB) items succeeded,
    // then return the lists of their respective hashes. A single failure will result in a
    // rejected promise, which will cause the parent object that links to them not to be
    // written.
    // NOTE: This will leave the successfully transferred files as orphans (if another
    // object linked to them we would already have them).
    return totalTransfers;
};

/**
 * INNER promise-producing function of getObject that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @param {ContextObj} context
 * @param {SHA256Hash} objHash Convenience parameter, same as path[path.length - 1]
 * @param {SHA256Hash[]} path
 * @returns {Promise.<GetObjectResult>}
 */
const getObjectdoTheWork = async (
    context: $ReadOnly<ContextObj>,
    objHash: SHA256Hash,
    path: SHA256Hash[]
): Promise<GetObjectResult> => {
    // A ONE object in microdata format - at least it should be, we need to check it
    // before we can safe it.
    const microdata: string = await context.TypedWsApi.sendGetObjectAsMicrodataRequest(
        path
    );

    // Instead of storing the string directly we convert the microdata to Javascript object
    // form. This step ensures that the microdata really is a syntactically correct ONE
    // object.
    // We also check that we were told the correct hash. We don't use the hash that we could
    // get back from the storeObjFn(obj) function because if the hash doesn't match we don't
    // want to write the object in the first place!

    // This operation throws an Error (object) if it cannot completely parse the
    // microdata to the last character, which leads to a rejected promise - so we don't
    // need to add any additional "if"-checks.
    const obj: OneObjectTypes = MicrodataToObject.convert(microdata);

    const calculatedHash: SHA256Hash = CryptoHelpers.createCryptoHash(microdata);

    if (calculatedHash !== objHash) {
        throw new Error(
            `Hash mismatch, expected: ${objHash}, actual: ${calculatedHash}`
        );
    }

    // IMPORTANT: Before saving the object we retrieve and store any objects and/or
    // files it links to - recursively. This ensures that objects that all files an object
    // links to are already present locally when that object itself is stored! If we stored
    // the object before all its linked-to files are there we may end up with an
    // inconsistent state: The Chum exchange only directly tests access to actual ONE
    // objects. This means that, for example, if a Chum sync. would be interrupted after an
    // Email ONE object is retrieved and stored, before the raw-email, html, text, and
    // attachment CLOBs and BLOBs it links to are retrieved and stored, there would be no
    // obvious and easy way to get them later! That is because the Chum sync. would find
    // that we already have the "Email" object and not request it again, so that the linked
    // files would again not be obtained and the local copy of the "Email" object would end
    // up pointing to files we don't have forever.
    const linkedObjectsList: LinkedObjectsList = await getLinkedObjects(context, obj, path);

    // Once all referenced/linked sub-objects have been stored it is finally okay to store
    // the object.
    const objResult: ObjectCreation<*, *> = await (
        ObjectRecipes.isVersionedObjectType(obj.type) ?
            context.WriteStorageApiObj.storeVersionedObject((obj: any)) :
            context.WriteStorageApiObj.storeUnversionedObject((obj: any))
    );

    return {
        objResult,
        links: linkedObjectsList
    };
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
 * @param {SHA256Hash[]} path
 * @returns {Promise.<GetObjectResult>} Returns result of saving the object as well as lists
 * of ONE objects and CLOBs/BLOBs linked by this object - <i>if they had to be transferred</i>
 */
const getObject = (
    context: $ReadOnly<ContextObj>,
    path: SHA256Hash[] = []
): Promise<GetObjectResult> => {
    const objHash: SHA256Hash = path[path.length - 1];

    const cached: ?Promise<GetObjectResult> = context.objectTransferRequestCache.get(objHash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise: Promise<GetObjectResult> = getObjectdoTheWork(context, objHash, path);

    context.objectTransferRequestCache.set(objHash, promise);

    return promise;
};

/**
 * INNER promise-producing function of getBLOB that does the actual work. The code was
 * extracted into its own function to be able to use async/await.
 * @param {ContextObj} context
 * @param {SHA256Hash} blobHash
 * @param {SHA256Hash[]} path
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOBdoTheWork = async (
    context: $ReadOnly<ContextObj>,
    blobHash: SHA256Hash,
    path: SHA256Hash[]
): Promise<SHA256Hash> => {
    const blobResult: FileCreation = await context.TypedWsApi.sendGetBlobRequest(path);

    if (blobResult.objHash === blobHash) {
        return blobHash;
    } else {
        MessageBus.send('error', `BLOB ${blobResult.objHash}`);
        throw new Error(
            `Hash mismatch, expected: ${blobHash}, actual: ${blobResult.objHash}`
        );
    }
};

/**
 * @param {ContextObj} context
 * @param {SHA256Hash[]} path
 * @returns {Promise.<SHA256Hash>}
 */
const getBLOB = (
    context: $ReadOnly<ContextObj>,
    path: SHA256Hash[]
): Promise<SHA256Hash> => {
    const blobHash: SHA256Hash = path[path.length - 1];

    const cached: ?Promise<SHA256Hash> = context.blobTransferRequestCache.get(blobHash);

    if (cached instanceof Promise) {
        return cached;
    }

    const promise = getBLOBdoTheWork(context, blobHash, path);

    context.blobTransferRequestCache.set(blobHash, promise);

    return promise;
};

/**
 * @param {ContextObj} context
 * @param {AccessibleObjectsEventData} list
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const accessibleObjectsEventHandler = async (
    context: $ReadOnly<ContextObj>,
    list: AccessibleObjectsEventData
): Promise<AccessibleObjectsEventResponse> => {
    let hashesWeDontHave: AccessibleObjectsEventResponse;

    try {
        // Check for each hash if we already have such an object. Inform the Chum exporter -
        // it keeps all hashes that it sent us in a cache in RAM which it uses to grant us
        // (the importer) access when we request the object. Informing it about objects that
        // we don't need allows the exporter to remove those hashes from the cache, keeping
        // it small(er).
        // The silly-looking "await" enables the try/catch for this promise
        hashesWeDontHave = await Promise.all(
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
    setTimeout(() => {
        // ...
    });

    return hashesWeDontHave;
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
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {SHA256Hash} personIdHash
 * @param {string} personPassword
 * @returns {Promise.<LinkedObjectsList>}
 */
module.exports.createChumImporter = function (
    WriteStorageApiObj: WriteStorageApiObj,
    WebsocketApi: WebsocketPromisifierAPI,
    personIdHash: SHA256Hash,
    personPassword: string
): ChumImporterApi {
    // For static type checks and for more code clarity: Create individual typed wrapper functions
    // for the untyped WriteStorageApiObj.send()
    const TypedWsApi: TypedWebSocketRequestFunctions = ChumBase.createTypedWebsocketFunctions(
        WebsocketApi
    );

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
        idObjectTransferRequestCache: new Map(),
        blobTransferRequestCache: new Map(),
        isCanceled: () => cancelFlag
    };

    return {
        onAccessibleObjectsEvent: (
            data: mixed  // expect AccessibleObjectsEventData
        ): Promise<AccessibleObjectsEventResponse> => {
            // NETWORK DATA: Check before use
            if (
                Array.isArray(data) &&
                data.every(
                    (item: mixed): boolean =>
                        typeof item === 'object' && item !== null &&
                        isHash(item.hash) &&
                        typeof item.type === 'string' &&
                        (item.type === 'BIN' || ObjectRecipes.hasType(item.type))
                )
            ) {
                return accessibleObjectsEventHandler(
                    context,
                    ((data: any): AccessibleObjectsEventData)
                );
            }

            throw new TypeError(
                'Bad request: Invalid "list" parameter: ' + JSON.stringify(data)
            );
        },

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
