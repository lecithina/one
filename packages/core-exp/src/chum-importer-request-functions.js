// @flow
'use strict';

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

import type {AccessibleObjectsRequestOptions} from './chum-base.js';
import type {OneObjectTypes, RecipeObj, Void} from './core-types.js';
import type {LinkedObjectsList} from './util/object-find-links.js';
import type {TrackingPromiseObj} from './util/promise.js';
import type {
    AnyObjectCreation,
    FileCreation,
    VersionedObjectResult,
    WriteStorageApi
} from './storage.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

/**
 * Type for transfer functions used to request an item from the remote instance. The first
 * argument always is the hash of teh object to be retrieved, the second parameter, if it
 * exists, is different depending on the object that is requested.
 * @private
 * @typedef {Function} MemoizedTransferFn
 * @param {SHA256Hash} hash
 * @param {*} [optionalParam]
 * @returns {Promise<AnyObjectCreation|FileCreation>} Returns a promise that resolves with a
 * file or object creation result
 */
type MemoizedTransferFn = (SHA256Hash, any) => Promise<AnyObjectCreation | FileCreation>;

/**
 * @typedef {Object} ImporterRequestFunctions
 * @property {function(AccessibleObjectsRequestOptions):Promise<undefined>}
 *   sendAccessibleObjectsEventsRequest
 * @property {function(Array<SHA256Hash>):Promise<undefined>} sendAcknowledgement
 * @property {function(SHA256Hash,SHA256Hash):Promise<undefined>} sendAuthenticationRequest
 * @property {function(string):Promise<VersionedObjectResult>} getRecipe
 * @property {function(SHA256Hash,?'base64'):Promise<FileCreation>} getBLOB
 * @property {function(SHA256Hash):Promise<ObjectCreation>} getObject
 */
export type ImporterRequestFunctions = {|
    sendAccessibleObjectsEventsRequest: (Void<AccessibleObjectsRequestOptions>) => Promise<void>,
    sendAcknowledgement: (Array<SHA256Hash>) => Promise<void>,
    sendAuthenticationRequest: (SHA256Hash, SHA256Hash) => Promise<void>,
    getBLOB: (SHA256Hash, Void<boolean>) => Promise<FileCreation>,
    getCLOB: (SHA256Hash) => Promise<FileCreation>,
    getObject: (SHA256Hash, Array<SHA256Hash>) => Promise<AnyObjectCreation>,
    getRecipe: (string) => Promise<VersionedObjectResult<RecipeObj>>
|};

import {MESSAGE_TYPES} from './chum-base.js';
import {createCryptoHash} from './system/crypto-helpers.js';
import {convert as convertMicrodataToObject} from './microdata-to-object.js';
import {findLinkedHashesInObject} from './util/object-find-links.js';
import {temporarilyAddRecipeToRuntime} from './object-recipes.js';
import {createTrackingPromise} from './util/promise.js';
import {exists} from './system/storage-base.js';
import {USE_BASE64} from './system/storage-streams.js';
import {isFileCreationResult} from './util/type-checks.js';

/**
 * @static
 * @param {WriteStorageApi} WriteStorage
 * @param {function(number,*):Promise<*>} wsSend
 * @returns {ImporterRequestFunctions}
 */
export function createRequestFunctions (
    WriteStorage: WriteStorageApi,
    wsSend: $PropertyType<WebsocketPromisifierAPI, 'send'>
): ImporterRequestFunctions {
    // Already started (and possibly completed) transfers of ONE objects, CLOBs, BLOBs.
    // This is always growing, completed transfers remain in the Map.
    const objectTransfers: Map<SHA256Hash, Promise<AnyObjectCreation | FileCreation>> = new Map();

    // Helper object: Keep track of dependent objects to only write a (parent) if/when all
    // dependencies exist.
    // Dependent objects that 1) already exist or 2) have already been requested from the remote
    // site don't appear in here, for 1) the local storage and for 2) the objectTransfers Map
    // already take care of that.
    // This map keeps *temporary* promises when we encounter hashes which neither exist locally
    // nor is there a transfer even requested yet.
    const awaitedTransfers: Map<SHA256Hash, TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation>>> = new Map();

    /**
     * @private
     * @param {function(SHA256Hash,*):Promise<AnyObjectCreation|FileCreation>} fn
     * @returns {function(SHA256Hash,*):Promise<AnyObjectCreation|FileCreation>}
     */
    function memoizeTransfer<T: MemoizedTransferFn> (fn: T): T {
        return (
            ((hash: SHA256Hash, ...otherArgs): Promise<AnyObjectCreation | FileCreation> => {
                let transfer: Void<Promise<AnyObjectCreation | FileCreation>> = objectTransfers.get(
                    hash
                );

                if (transfer === undefined) {
                    transfer = fn(hash, ...otherArgs);
                    objectTransfers.set(hash, transfer);
                }

                const awaitedTransfer: Void<TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation>>> = awaitedTransfers.get(
                    hash
                );

                if (awaitedTransfer !== undefined) {
                    awaitedTransfer.resolve(transfer);
                    awaitedTransfers.delete(hash);
                }

                return transfer;
            }: any): T
        );
    }

    /**
     * A promise created when a dependency (hash) neither exists locally, nor has a request to
     * retrieve it from the remote exporter been made yet. It is resolved when that request is made.
     * @private
     * @param {SHA256Hash} hash
     * @returns {TrackingPromiseObj<Promise<AnyObjectCreation|FileCreation>>}
     */
    function createWaitingPromise (
        hash: SHA256Hash
    ): TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation>> {
        const p: TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation>> = createTrackingPromise();
        awaitedTransfers.set(hash, p);
        return p;
    }

    /**
     * For every single hash of
     * - a ONE object,
     * - a ONE ID object (resolved into its versioned objects), or
     * - CLOB or
     * - BLOB link
     * wait until it has been stored locally.
     *
     * There are three possibilities:
     * - The object has been requested from the remote exporter.
     * - We already have the object in storage.
     * - If neither of the above is true, since we know that the remote exporter sends us _all_
     *   hashes of an object's dependencies eventually we create a "waiting promise" that is
     *   resolved into the transfer promise (from the first option above) when that request is
     *   made.
     *
     * When the promise returned by this function resolves we know we have all dependencies of
     * the object in storage.
     * @private
     * @param {OneObjectTypes} obj
     * @param {Array<SHA256Hash>} hashesForIdReferences
     * @returns {Promise<undefined>}
     */
    async function waitForDependencies (
        obj: $ReadOnly<OneObjectTypes>,
        hashesForIdReferences: $ReadOnlyArray<SHA256Hash>
    ): Promise<void> {
        // Find all hash links in the object. We will wait until they have been stored before we
        // store the current object, in order to guarantee that the tree below this object
        // exists locally. ID references get special treatment though, since we cannot determine
        // the concrete object hashes.
        const links: LinkedObjectsList = findLinkedHashesInObject(obj);

        await Promise.all(
            [
                ...links.references,
                ...links.clobs,
                ...links.blobs,
                // Sent by the remote exporter: the concrete object hashes that ID references in
                // the object let us access (if any, empty array if there are no ID references)
                ...hashesForIdReferences
            ]
            .map(async (hash: SHA256Hash): Promise<any> => {
                const transfer: Void<Promise<AnyObjectCreation | FileCreation>> = objectTransfers.get(
                    hash
                );

                if (transfer !== undefined) {
                    return transfer;
                }

                if (await exists(hash)) {
                    return;
                }

                const awaitedTransfer: Void<TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation>>> = awaitedTransfers.get(
                    hash
                );

                // TODO
                if (awaitedTransfer !== undefined) {
                    return awaitedTransfer.promise;
                }

                return createWaitingPromise(hash).promise;
            })
        );
    }

    /**
     * The Chum importer identifies itself to the Chum exporter.
     * @param {SHA256Hash} personIdHash
     * @param {SHA256Hash} personPasswordHash
     * @returns {Promise<boolean>}
     */
    async function sendAuthenticationRequest (
        personIdHash: SHA256Hash,
        personPasswordHash: SHA256Hash
    ): Promise<void> {
        let response: mixed;

        try {
            response = await wsSend(
                MESSAGE_TYPES.AUTHENTICATE,
                personIdHash,
                personPasswordHash
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // It may seem excessive to check "nothing", but if we get something else this is worth
        // checking out, because whoever made the function return something probably assumes we
        // use that value. Since this network-crossing traffic of values cannot be caught by
        // static type checks we add a dynamic type check.
        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    }

    /**
     * Request an array of hashes of all ONE objects accessible to us on the other system.
     * @param {AccessibleObjectsRequestOptions} [options]
     * @returns {Promise<undefined>} The current time on the remote instance as milliseconds since
     * 1/1/1970 timestamp.
     */
    async function sendAccessibleObjectsEventsRequest (
        options?: AccessibleObjectsRequestOptions
    ): Promise<void> {
        let response: mixed;

        try {
            response = await wsSend(
                MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
                options
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    }

    /**
     * Get a ONE "Recipe" object for a ONE object type that this instance does not yet know.
     * @param {string} type - Name of a ONE object type not yet known to this instance
     * @returns {Promise<VersionedObjectResult>}
     */
    async function sendGetRecipeRequest (
        type: string
    ): Promise<VersionedObjectResult<RecipeObj>> {
        let microdata: mixed;

        try {
            microdata = await wsSend(
                MESSAGE_TYPES.RECIPE,
                type
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof microdata !== 'string') {
            throw new TypeError(
                'Expected ONE Recipe object microdata string, got ' + typeof microdata
            );
        }

        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const recipeObj: RecipeObj = convertMicrodataToObject(microdata, 'Recipe');

        // TODO Recipes should be instance-registered right away to avoid problems when the app
        //   crashes between downloading objects of new types and registering those new recipes at
        //   the end of the chum.
        // The recipes won't be added to the instance until the end of the Chum. This won't lead
        // to "Recipe already exists" errors thrown by that function because this function is
        // memoized and therefore called only once for a given recipe (identified by the hash).
        temporarilyAddRecipeToRuntime(recipeObj);

        try {
            return await WriteStorage.storeVersionedObject(recipeObj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    /**
     * Request a ONE object in UTF-8 microdata format by hash. The function waits until all
     * objects linked by the current object have been saved before saving it too. This avoids
     * broken links to non-existing objects should the transfers be interrupted before all have
     * been received and saved, and apps waiting for certain objects to be saved can be sure
     * that the complete subtree for which the current object is the root is available.
     * @param {SHA256Hash} hash
     * @param {Array<SHA256Hash>} hashesForIdReferences - Hashes of versioned objects accessible
     * through ID references in the object this function downloads. They were sent by the
     * remote exporter, on the importer side we only see the ID reference (ID hash) in the
     * object, but we have no way of knowing what the concrete object hashes are of the accessible
     * objects behind that ID hash.
     * @returns {Promise<AnyObjectCreation>}
     */
    async function sendGetObjectRequest (
        hash: SHA256Hash,
        hashesForIdReferences: $ReadOnlyArray<SHA256Hash>
    ): Promise<AnyObjectCreation> {
        let microdata: mixed;

        try {
            microdata = await wsSend(
                MESSAGE_TYPES.GET_OBJECT,
                hash
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (typeof microdata !== 'string') {
            throw new TypeError(
                'Expected ONE object microdata string, got ' + typeof microdata
            );
        }

        // We check that we were told the correct hash. We don't use the hash that we could get back
        // from the save-to-storage function because if the hash doesn't match we don't want to
        // write the object in the first place!
        const calculatedHash: SHA256Hash = await createCryptoHash(microdata);

        if (calculatedHash !== hash) {
            throw new Error(
                `Microdata hash mismatch, expected: ${hash}, actual: ${calculatedHash}`
            );
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const obj: OneObjectTypes = convertMicrodataToObject(microdata);

        await waitForDependencies(obj, hashesForIdReferences);

        try {
            // Once all referenced/linked sub-objects have been stored it is finally okay to store
            // the object. The "await" enables the try/catch for this promise.
            return await WriteStorage.storeObject(obj);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    /**
     * Request a BLOB file by hash.
     * @param {SHA256Hash} hash
     * @param {boolean} [clob=false]
     * @returns {Promise<FileCreation>}
     */
    async function sendGetBlobRequest (
        hash: SHA256Hash,
        clob?: boolean = false
    ): Promise<FileCreation> {
        let blobResult: mixed;

        // Default: undefined, which leads to real binary streams (ArrayBuffer chunks)
        let encoding;

        // Requests for BLOBs: undefined (normal case) or base64 (React Native - on our side)
        if (!clob && USE_BASE64) {
            encoding = 'base64';
        }

        // Requests for CLOBs: utf8
        if (clob) {
            encoding = 'utf8';
        }

        try {
            blobResult = await wsSend(
                MESSAGE_TYPES.GET_BLOB,
                hash,
                encoding
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (!isFileCreationResult(blobResult)) {
            throw new TypeError(
                'Expected FileCreation object, got ' + JSON.stringify(blobResult)
            );
        }

        if (blobResult.hash !== hash) {
            // TODO: remove file?
            throw new Error(
                `Blob hash mismatch, expected: ${hash}, actual: ${blobResult.hash}`
            );
        }

        // Flow type cast: Force Flow to accept that we checked the type (thoroughly). We only
        // did not check if there are additional properties - they don't matter.
        return ((blobResult: any): FileCreation);
    }

    /**
     * Request a CLOB (UTF-8) file by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise<FileCreation>}
     */
    function sendGetClobRequest (hash: SHA256Hash): Promise<FileCreation> {
        return sendGetBlobRequest(hash, true);
    }

    /**
     * After they have been fully written to disk by the Chum importer use this function to
     * acknowledge receipt of ONE objects and BLOBs to the Chum exporter.
     * @param {Array<SHA256Hash>} list
     * @returns {Promise<undefined>}
     */
    async function sendAcknowledgement (list: $ReadOnlyArray<SHA256Hash>): Promise<void> {
        let response: mixed;

        try {
            // The "await" enables the try/catch for this promise.
            response = await wsSend(
                MESSAGE_TYPES.ACKNOWLEDGE,
                list
            );
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // It may seem excessive to check "nothing", but if we get something else this is worth
        // reporting - there should not be any value.
        if (response !== undefined) {
            throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
        }
    }

    return {
        sendAccessibleObjectsEventsRequest,
        sendAcknowledgement,
        sendAuthenticationRequest,
        getBLOB: memoizeTransfer(sendGetBlobRequest),
        getCLOB: memoizeTransfer(sendGetClobRequest),
        getObject: memoizeTransfer(sendGetObjectRequest),
        getRecipe: memoizeTransfer(sendGetRecipeRequest)
    };
}
