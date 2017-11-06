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
import type {TypedWebSocketRequestFunctions} from './chum-base';
import type {LinkedObjectsList} from './object-helpers';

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

const MessageBus = require('./message-bus.js').create('chum-client');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const MicrodataToObject = require('./microdata-to-object.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const PromiseHelpers = require('./promise-helpers.js');
const ObjectRecipes = require('./object-recipes.js');
const ObjectHelpers = require('./object-helpers.js');
const ChumBase = require('./chum-base.js');
const Instance = require('./instance.js');

/**
 * The Chum-server listens on the given WebSocket for connections from a Chum-client. Upon
 * connecting the client should supply the ID (hash) and the password for the user it is
 * connecting as. The Chum server is going to locate all objects that that user (ID) has been
 * granted access to.
 *
 * 1) Authentication
 * 2) Get list of accessible objects
 * 3) For each object
 *    - Check if it already exists, if not
 *    - Retrieve the object
 *    - Retrieve all objects pointed to or referenced by this object
 *    - Save the initial object only after all its children were successfully transferred and saved
 *
 * ### Coding Style
 *
 * This function provides a lexical per-function scope for an entire Chum client (vs. module
 * scope, or no scope and everything is given to individual functions as parameters). Also see
 * comment "GLOBAL VARIABLE ALERT" inside the function.
 *
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {WebsocketPromisifierAPI} WebsocketApi
 * @param {SHA256Hash} personIdHash
 * @param {string} personPassword
 * @returns {Promise.<LinkedObjectsList>}
 */
module.exports.runChumClient = async function (
    WriteStorageApiObj: WriteStorageApiObj,
    WebsocketApi: WebsocketPromisifierAPI,
    personIdHash: SHA256Hash,
    personPassword: string
): Promise<LinkedObjectsList> {
    // Prevent multiple requests for the same object: Before starting a GET request we can check
    // this map if there already is a request for this same object (identified by hash). Objects
    // can be
    //
    //  - a versioned or unversioned ONE object (LinkedObjectsList),
    //  - a UTF-8 CLOB or BLOB (FileCreation).
    //
    // Key: Hash of an object to be retrieved from the server
    // Value: Promise of the request retrieving the object
    //
    // NO DELETIONS: We don't delete entries from these cache Maps even after the request has
    // finished.
    const objectTransferRequestCache: Map<SHA256Hash, Promise<GetObjectResult>> = new Map();
    const idObjectTransferRequestCache: Map<SHA256Hash, Promise<Array<GetObjectResult>>> = new Map();
    const blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>> = new Map();

    // For static type checks and for more code clarity: Create individual typed wrapper functions
    // for the untyped WriteStorageApiObj.send()
    const TypedWsApi: TypedWebSocketRequestFunctions = ChumBase.createTypedWebsocketFunctions(
        WebsocketApi
    );

    /*
     * "GLOBAL VARIABLE ALERT" (coding style)
     *
     * runChumClient() should be seen as providing the equivalent to a class in OOP only with
     * much more flexibility, and variables in its scope are like private class variables.
     *
     * Instead of having the functions declared outside I place them inside runChumClient(), and
     * I take advantage of parameters host and port being readily available inside its scope.
     * In addition I use this "scope-function-global" variable to hold the connection token,
     * ignoring any zealous cries about the purity of functions that it violates, and what
     * happens if the token isn't set as I expect?
     *
     * My opinion is that this WHOLE function runChumClient() should be tested as one unit and
     * not its components. It makes no sense to me to break it down. It is one sequential flow,
     * from authentication to "done".
     *
     * IMHO in this particular case dropping some of functional purity and individual testability
     * and using the lexical scope provided by a wrapper function is advantageous.
     */

    // ==========================================================================================
    //   DEFINE FUNCTIONS IN THIS LEXICAL SCOPE
    // ==========================================================================================

    /**
     * Finds all hashes linking to other ONE objects ("Reference" links to versioned or
     * unversioned objects, and to ID objects, which means all or the latest version of a
     * versioned object), UTF-8 CLOBs (hash), BLOBs (hash).
     * If the linked object does not yet exist in our storage we retrieve it.
     * @param {OneObjectTypes} obj A ONE object.
     * @param {SHA256Hash[]} path The hash-to-hash link path to the given object starting from
     * one of the directly accessible objects (for which there was a direct access grant on the
     * remote instance)
     * @returns {Promise.<LinkedObjectsList>} Returns a list of linked ONE objects and
     * CLOBs/BLOBs <i>that were transferred from the remote instance</i>
     */
    const getLinkedObjects = async (
        obj: OneObjectTypes,
        path: SHA256Hash[] = []
    ): Promise<LinkedObjectsList> => {
        const linkLists: LinkedObjectsList = ObjectHelpers.findLinks(obj);

        // If we have a recipe for such a type we accept it. If not, we first get the recipe,
        // save it and register it.
        // WAIT: Here we "await" the results before continuing because if we receive an object
        // before the the recipe is "active" there will be an error (unknown object type).
        if (!ObjectRecipes.hasType(obj.type)) {
            const recipeMicrodata: string = await TypedWsApi.sendGetRecipeAsMicrodataRequest(
                obj.type
            );

            const recipe: RecipeObj = MicrodataToObject.convert(recipeMicrodata);

            // Save it and register it with the instance so that it is available at startup
            let recipeCreation: UnversionedObjectCreation<RecipeObj>;

            try {
                [, recipeCreation] = (
                    await Instance.registerRecipes([recipe], WriteStorageApiObj): any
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

                    return getObject([...path, ref.hash]);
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

                    return getBLOB([...path, hash]);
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
     * @param {SHA256Hash} objHash Convenience parameter, same as path[path.length - 1]
     * @param {SHA256Hash[]} path
     * @returns {Promise.<GetObjectResult>}
     */
    const getObjectdoTheWork = async (
        objHash: SHA256Hash,
        path: SHA256Hash[]
    ): Promise<GetObjectResult> => {
        // A ONE object in microdata format - at least it should be, we need to check it
        // before we can safe it.
        const microdata: string = await TypedWsApi.sendGetObjectAsMicrodataRequest(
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
        const linkedObjectsList: LinkedObjectsList = await getLinkedObjects(obj, path);

        // Once all referenced/linked sub-objects have been stored it is finally okay to store
        // the object.
        const objResult: ObjectCreation<*, *> = await (
            ObjectRecipes.isVersionedObjectType(obj.type) ?
                WriteStorageApiObj.storeVersionedObject((obj: any)) :
                WriteStorageApiObj.storeUnversionedObject((obj: any))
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
     * @param {SHA256Hash[]} path
     * @returns {Promise.<GetObjectResult>} Returns result of saving the object as well as lists
     * of ONE objects and CLOBs/BLOBs linked by this object - <i>if they had to be transferred</i>
     */
    const getObject = (path: SHA256Hash[] = []): Promise<GetObjectResult> => {
        const objHash: SHA256Hash = path[path.length - 1];

        const cached: ?Promise<GetObjectResult> = objectTransferRequestCache.get(objHash);

        if (cached instanceof Promise) {
            return cached;
        }

        const promise: Promise<GetObjectResult> = getObjectdoTheWork(objHash, path);

        objectTransferRequestCache.set(objHash, promise);

        return promise;
    };

    /**
     * INNER promise-producing function of getBLOB that does the actual work. The code was
     * extracted into its own function to be able to use async/await.
     * @param {SHA256Hash} blobHash
     * @param {SHA256Hash[]} path
     * @returns {Promise.<SHA256Hash>}
     */
    const getBLOBdoTheWork = async (
        blobHash: SHA256Hash,
        path: SHA256Hash[]
    ): Promise<SHA256Hash> => {
        const blobResult: FileCreation = await TypedWsApi.sendGetBlobRequest(path);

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
     * @param {SHA256Hash[]} path
     * @returns {Promise.<SHA256Hash>}
     */
    const getBLOB = (path: SHA256Hash[]): Promise<SHA256Hash> => {
        const blobHash: SHA256Hash = path[path.length - 1];

        const cached: ?Promise<SHA256Hash> = blobTransferRequestCache.get(blobHash);

        if (cached instanceof Promise) {
            return cached;
        }

        const promise = getBLOBdoTheWork(blobHash, path);

        blobTransferRequestCache.set(blobHash, promise);

        return promise;
    };


    // ==========================================================================================
    //   RUN THE CLIENT
    // ==========================================================================================

    const authenticated: boolean = await TypedWsApi.sendAuthenticationRequest(
        personIdHash, personPassword
    );

    if (!authenticated) {
        throw new Error('Autnentication failed');
    }

    const accessible: Array<SHA256Hash> = await TypedWsApi.sendGetAccessibleObjectsListRequest();

    // TODO: This may leave orphans in storage that no object links to if an included hash is
    // retrieved but the object linking it later fails. Ultimately this requires a user
    // decision, delete orphans or retry sync? We know they are orphans because if they weren't
    // we would already have them.
    // At least log failures and create a clean array without the Error objects (if there are
    // any). Unfortunately Flow does not understand that an array.filter(...) can remove them so
    // this also is a workaround for limitations in this type checker tool.
    const results: LinkedObjectsList = {
        unversionedReferences: [],
        versionedReferences: [],
        idReferences: [],
        hashes: []
    };

    if (accessible.length === 0) {
        MessageBus.send('log', 'No Accessible Objects');
        await TypedWsApi.sendDoneRequest(results);
        return results;
    }

    MessageBus.send('log', `Accessible objects: ${accessible.toString()}`);

    // Array of null (object already exists inlocal storage), GetObjectResult and Error objects (for
    // failed object retrievals). The retrievals are recursive - linked objects or BLOBs are
    // retrieved first. Any error trying to get and save them causes the parent object to fail
    // since we will only write an object if all its dependencies are there. Only files we
    // don't already have are requested.
    const getObjectResults: Array<GetObjectResult | null | Error> = await PromiseHelpers.settleParallel(
        accessible.map(async (hash: SHA256Hash): Promise<null | GetObjectResult> => {
            const exists: boolean = await StorageBase.exists(hash);

            if (exists) {
                return null;
            }

            return getObject([hash]);
        })
    );

    getObjectResults.forEach((result: GetObjectResult | null | Error) => {
        // We already had this object
        if (result === null) {
            return;
        }

        // NOTE: We only need to look at the top level because any errors in lower level objects
        // are escalated upwards.
        if (result instanceof Error) {
            return MessageBus.send('error', 'Error while retrieving object', result);
        }

        // Add the directly accessible object first - always a ONE object (i.e. add as ref.)
        // Three possible ref. types (union): only the hash, only the id, or both are present
        const objResult: ObjectCreation<*, *> = result.objResult;

        if (objResult.objHash !== undefined && objResult.idHash !== undefined) {
            results.versionedReferences.push({
                type: 'Reference',
                hash: objResult.objHash,
                id: objResult.idHash
            });
        } else if (objResult.objHash === undefined && objResult.idHash !== undefined) {
            results.idReferences.push({
                type: 'Reference',
                id: objResult.idHash
            });
        } else if (objResult.objHash !== undefined && objResult.idHash === undefined) {
            results.unversionedReferences.push({
                type: 'Reference',
                hash: objResult.objHash
            });
        }

        // Objects linked from that object
        for (const prop: string of Object.keys(results)) {
            results[prop].push(...result.links[prop]);
        }
    });

    await TypedWsApi.sendDoneRequest(results);

    return results;
};
