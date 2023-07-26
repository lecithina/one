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

/**
 * Type for transfer functions used to request an item from the remote instance. The first
 * argument always is the hash of the object to be retrieved, the second parameter, if it
 * exists, is different depending on the object that is requested.
 * @private
 * @typedef {Function} MemoizedTransferFn
 * @param {SHA256Hash} hash
 * @param {*} [optionalParam]
 * @returns {Promise<AnyObjectCreation|FileCreation>} Returns a promise that resolves with a
 * file or object creation result
 */
type MemoizedTransferFn = (
    hash: SHA256Hash<any>,
    optional?: any
) => Promise<AnyObjectCreation<any> | FileCreation<any>>;

/**
 * @typedef {object} ImporterRequestFunctions
 * @property {function(AccessibleRootsRequestOptions):Promise<undefined>}
 *   sendAccessibleRootsEventsRequest
 * @property {function(SHA256Hash[]):Promise<undefined>} sendAcknowledgement
 * @property {function(SHA256Hash,?'base64'):Promise<FileCreation>} getBLOB
 * @property {function(SHA256Hash):Promise<ObjectCreation>} getObject
 * @property {function(SHA256IdHash):Promise<IdFileCreation>} getIdObject
 */
export interface ImporterRequestFunctions {
    sendAccessibleRootsEventsRequest: (options?: AccessibleRootsRequestOptions) => Promise<void>;
    sendAcknowledgement: (ackHashes: Array<SHA256Hash<HashTypes> | SHA256IdHash>) => Promise<void>;
    getBLOB: (hash: SHA256Hash<BLOB>, clob?: boolean) => Promise<FileCreation<BLOB>>;
    getCLOB: (hash: SHA256Hash<CLOB>) => Promise<FileCreation<CLOB>>;
    getObject: <T extends OneObjectTypes>(hash: SHA256Hash<T>) => Promise<AnyObjectCreation<T>>;
    getIdObject: <T extends OneVersionedObjectTypes>(
        idHash: SHA256IdHash<T>
    ) => Promise<IdFileCreation<T>>;
}

import type {OneCrdtObjectInterfaces} from '@OneObjectInterfaces';

import type {AccessibleRootsRequestOptions} from './chum-base.js';
import {MESSAGE_TYPES} from './chum-base.js';
import {isCrdtMetaObjectForCrdtObjectTypeName, isCrdtObject} from './crdt-recipes.js';
import {mergeCRDTData} from './crdt.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import {convertIdMicrodataToObject, convertMicrodataToObject} from './microdata-to-object.js';
import {isVersionedObject} from './object-recipes.js';
import type {
    BLOB,
    CLOB,
    CRDTMetaData,
    HashTypes,
    OneCrdtObjectTypes,
    OneObjectTypeNames,
    OneObjectTypes,
    OneUnversionedObjectTypes,
    OneVersionedObjectTypes
} from './recipes.js';
import {reverseMapUpdaterForIdObject} from './reverse-map-updater.js';
import type {AnyObjectCreation, FileCreation} from './storage-base-common.js';
import {storeUnversionedObjectWithMicrodata} from './storage-unversioned-objects.js';
import type {IdFileCreation} from './storage-versioned-objects.js';
import {
    idObjEvent,
    storeVersionedObjectOmitVersionMap,
    storeVersionedObjectWithMicrodata
} from './storage-versioned-objects.js';
import {createCryptoHash} from './system/crypto-helpers.js';
import {exists, writeUTF8TextFile} from './system/storage-base.js';
import {concatArrays} from './util/function.js';
import {findLinkedHashesInObject} from './util/object-find-links.js';
import {isIdObjMicrodata} from './util/object.js';
import type {TrackingPromiseObj} from './util/promise.js';
import {createTrackingPromise} from './util/promise.js';
import {isString} from './util/type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import {isFileCreationResult} from './util/type-checks.js';
import type {WebsocketPromisifierAPI} from './websocket-promisifier.js';

const MessageBus = createMessageBus('chum-importer-request-functions');

// HACK
// https://github.com/refinio/one.core/issues/86
// Chum: Reject incoming Access and Group objects
const REJECTED_TYPES: ReadonlySet<OneObjectTypeNames> = new Set([
    'Access',
    'IdAccess',
    'Group',
    'Module'
]);

// Already started (and possibly completed) transfers of ONE objects, CLOBs, BLOBs.
// Entries are removed for all hashes for which "acknowledge" messages where sent.
const ObjectTransfers: Map<
    SHA256Hash<HashTypes> | SHA256IdHash,
    Promise<AnyObjectCreation | FileCreation<any> | IdFileCreation>
> = new Map();

export function isHashBeingTransfered(hash: SHA256Hash<HashTypes> | SHA256IdHash): boolean {
    return ObjectTransfers.get(hash) !== undefined;
}

/**
 * @static
 * @param {function(number,*):Promise<*>} wsSend
 * @param {number} connId
 * @returns {ImporterRequestFunctions}
 */
export function createRequestFunctions(
    wsSend: WebsocketPromisifierAPI['send'],
    connId: number
): ImporterRequestFunctions {
    // Helper object: Keep track of dependent objects to only write a (parent) if/when all
    // dependencies exist.
    // Dependent objects that 1) already exist or 2) have already been requested from the remote
    // site don't appear in here, for 1) the local storage and for 2) the ObjectTransfers Map
    // already take care of that.
    // This map keeps *temporary* promises when we encounter hashes which neither exist locally
    // nor is there a transfer even requested yet.
    const awaitedTransfers: Map<
        SHA256Hash<HashTypes> | SHA256IdHash,
        TrackingPromiseObj<Promise<AnyObjectCreation | FileCreation<any> | IdFileCreation>>
    > = new Map();

    /**
     * @private
     * @param {function(SHA256Hash,*):Promise<AnyObjectCreation|FileCreation>} fn
     * @returns {function(SHA256Hash,*):Promise<AnyObjectCreation|FileCreation>}
     */
    function memoizeTransfer<T extends MemoizedTransferFn>(fn: T): T {
        return ((
            hash: SHA256Hash<HashTypes>,
            ...otherArgs
        ): Promise<AnyObjectCreation | FileCreation<BLOB | CLOB> | IdFileCreation> => {
            let transfer = ObjectTransfers.get(hash);

            if (transfer === undefined) {
                transfer = fn(hash, ...otherArgs);
                ObjectTransfers.set(hash, transfer);
            }

            const awaitedTransfer = awaitedTransfers.get(hash);

            if (awaitedTransfer !== undefined) {
                awaitedTransfer.resolve(transfer);
                awaitedTransfers.delete(hash);
            }

            return transfer;
        }) as T;
    }

    /**
     * Used by waitForDependencies()
     * A promise created when a dependency (hash) neither exists locally, nor has a request to
     * retrieve it from the remote exporter been made yet. It is resolved when that request is made.
     * @private
     * @param {SHA256Hash<HashTypes>} hash
     * @returns {Promise<undefined|AnyObjectCreation|FileCreation<BLOB|CLOB>>}
     */
    async function getOrCreateTransferPromise(
        hash: SHA256Hash<HashTypes> | SHA256IdHash
    ): Promise<undefined | AnyObjectCreation | FileCreation<BLOB | CLOB> | IdFileCreation> {
        const transfer = ObjectTransfers.get(hash);

        if (transfer !== undefined) {
            return transfer;
        }

        if (await exists(hash)) {
            return;
        }

        const awaitedTransfer = awaitedTransfers.get(hash);

        if (awaitedTransfer !== undefined) {
            return awaitedTransfer.promise;
        }

        const p =
            createTrackingPromise<
                Promise<AnyObjectCreation | FileCreation<BLOB | CLOB> | IdFileCreation>
            >();
        awaitedTransfers.set(hash, p);
        return p.promise;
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
     * @returns {Promise<undefined>}
     */
    async function waitForDependencies(obj: Readonly<OneObjectTypes>): Promise<void> {
        // Find all hash links in the object. We will wait until they have been stored before we
        // store the current object, in order to guarantee that the tree below this object
        // exists locally. ID references get special treatment though, since we cannot determine
        // the concrete object hashes.
        const links = findLinkedHashesInObject(obj);

        const timer = setTimeout(() => {
            MessageBus.send(
                'alert',
                `[${connId}] WAITING FOR ${
                    links.references.length +
                    links.idReferences.length +
                    links.clobs.length +
                    links.blobs.length
                } DEPENDENCIES of "${obj.$type$}" timed out`
            );
        }, 6000);

        await Promise.all(
            concatArrays(links.references, links.idReferences, links.clobs, links.blobs).map(hash =>
                getOrCreateTransferPromise(hash)
            )
        );

        clearTimeout(timer);
    }

    /**
     * Request an array of hashes of all ONE objects accessible to us on the other system.
     * @param {AccessibleRootsRequestOptions} [options]
     * @returns {Promise<undefined>} The current time on the remote instance as milliseconds since
     * 1/1/1970 timestamp.
     */
    async function sendAccessibleRootsEventsRequest(
        options?: AccessibleRootsRequestOptions
    ): Promise<void> {
        const response = await wsSend(MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST, options);

        if (response !== undefined) {
            throw createError('CIRF-AOER1', {response});
        }
    }

    /**
     * Request a ONE object in UTF-8 microdata format by hash. The function waits until all
     * objects linked by the current object have been saved before saving it too. This avoids
     * broken links to non-existing objects should the transfers be interrupted before all have
     * been received and saved, and apps waiting for certain objects to be saved can be sure
     * that the complete subtree for which the current object is the root is available.
     * @param {SHA256Hash} hash
     * @returns {Promise<AnyObjectCreation>}
     */
    async function sendGetObjectRequest<T extends OneObjectTypes>(
        hash: SHA256Hash<T>
    ): Promise<AnyObjectCreation<T>> {
        MessageBus.send('debug', `[${connId}] sendGetObjectRequest for ${hash}`);

        const microdata = await wsSend(MESSAGE_TYPES.GET_OBJECT, hash);

        if (!isString(microdata)) {
            throw createError('CIRF-GOR1', {type: typeof microdata});
        }

        // We check that we were told the correct hash. We don't use the hash that we could get back
        // from the save-to-storage function because if the hash doesn't match we don't want to
        // write the object in the first place!
        const calculatedHash = await createCryptoHash(microdata);

        if (calculatedHash !== hash) {
            throw createError('CIRF-GOR2', {hash, calculatedHash});
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const obj = convertMicrodataToObject(microdata) as T;

        // HACK
        // https://github.com/refinio/one.core/issues/86
        // Chum: Reject incoming Access and Group objects
        if (REJECTED_TYPES.has(obj.$type$)) {
            throw createError('CIRF-GOR3', {obj});
        }

        await waitForDependencies(obj);

        // CRDT Case
        if (isCrdtObject(obj)) {
            // Request the CRDT meta-object and write the merged result in the version map
            const metaObj = await sendGetCrdtMetaObjectRequest(
                hash as SHA256Hash<typeof obj>,
                obj.$type$
            );

            // We need to do this without any chum interaction in between, because it is
            // imperative, that either both writes happen, or none. This is not completely
            // foolproof, but it is better than the version before, that first wrote the object
            // and then requested the meta-object
            const objHash = await storeVersionedObjectOmitVersionMap(
                obj,
                microdata,
                hash as SHA256Hash<OneVersionedObjectTypes>
            );
            const metaObjResult = await mergeCRDTData(obj, metaObj, 'remote');

            // Create a fake object creation result
            // The object was written with the specified hash, but it was not added to the
            // version map with the specified id hash. Instead, the new version was written with
            // a different hash (merge result). But we have to return it like this, so that
            // the AtoB and BtoA lists are equal on both sides.
            return {
                obj: obj,
                hash: objHash,
                idHash: metaObjResult.idHash,
                status: metaObjResult.status,
                timestamp: metaObjResult.timestamp
            } as AnyObjectCreation<T>;
        }

        return isVersionedObject(obj)
            ? (storeVersionedObjectWithMicrodata(
                  obj,
                  microdata,
                  hash as SHA256Hash<OneVersionedObjectTypes>
              ) as Promise<AnyObjectCreation<T>>)
            : (storeUnversionedObjectWithMicrodata(
                  obj,
                  microdata,
                  hash as SHA256Hash<OneUnversionedObjectTypes>
              ) as Promise<AnyObjectCreation<T>>);
    }

    /**
     * Request a ONE object in UTF-8 microdata format by hash. The function waits until all
     * objects linked by the current object have been saved before saving it too. This avoids
     * broken links to non-existing objects should the transfers be interrupted before all have
     * been received and saved, and apps waiting for certain objects to be saved can be sure
     * that the complete subtree for which the current object is the root is available.
     * @param {SHA256IdHash} idHash
     * @returns {Promise<AnyObjectCreation>}
     */
    async function sendGetIdObjectRequest<T extends OneVersionedObjectTypes>(
        idHash: SHA256IdHash<T>
    ): Promise<IdFileCreation<T>> {
        MessageBus.send('debug', `[${connId}] sendGetObIdjectRequest for ${idHash}`);

        const microdata = await wsSend(MESSAGE_TYPES.GET_ID_OBJECT, idHash);

        if (!isString(microdata)) {
            throw createError('CIRF-GOR1', {type: typeof microdata});
        }

        // We check that we were told the correct hash. We don't use the hash that we could get back
        // from the save-to-storage function because if the hash doesn't match we don't want to
        // write the object in the first place!
        const calculatedHash = (await createCryptoHash(microdata)) as unknown as SHA256IdHash<T>;

        if (calculatedHash !== idHash) {
            throw createError('CIRF-GOR2', {idHash, calculatedHash});
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.
        const obj = convertIdMicrodataToObject(microdata) as T;

        // HACK
        // https://github.com/refinio/one.core/issues/86
        // Chum: Reject incoming Access and Group objects
        if (REJECTED_TYPES.has(obj.$type$)) {
            throw createError('CIRF-GOR3', {obj});
        }

        await waitForDependencies(obj);

        // Once all referenced/linked sub-objects have been stored it is finally okay to store
        // the object.
        const result = {
            idHash,
            status: await writeUTF8TextFile(microdata, idHash)
        };

        await reverseMapUpdaterForIdObject(obj, result);

        idObjEvent.dispatch(result);

        return result;
    }

    async function sendGetCrdtMetaObjectRequest<T extends OneCrdtObjectTypes>(
        hash: SHA256Hash<T>,
        crdtTypeName: OneCrdtObjectInterfaces[T['$type$']]['$type$']
    ): Promise<CRDTMetaData<T>> {
        MessageBus.send('debug', `[${connId}] sendGetCrdtMetaObjectRequest for ${hash}`);

        const microdataMetaObj = await wsSend(MESSAGE_TYPES.GET_CRDT_META_OBJECT, hash);

        if (!isString(microdataMetaObj)) {
            throw createError('CIRF-GOR4', {type: typeof microdataMetaObj});
        }

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // This operation throws an Error (object) if it cannot completely parse the
        // microdata to the last character, which leads to a rejected promise - so we don't
        // need to add any additional "if"-checks.

        const metaObj = (
            isIdObjMicrodata(microdataMetaObj)
                ? convertIdMicrodataToObject(microdataMetaObj)
                : convertMicrodataToObject(microdataMetaObj)
        ) as T;

        if (isCrdtMetaObjectForCrdtObjectTypeName(metaObj, crdtTypeName)) {
            // This 'as' cast is weird. It should in theory work to directly cast to
            // CRDTMetaData<T> without the unknown bridge - actually a cast shouldn't be
            // necessary altogether ...
            return metaObj as unknown as CRDTMetaData<T>;
        }
        throw createError('CIRF-GOR5');
    }

    async function sendGetBlobRequest(hash: SHA256Hash<BLOB>): Promise<FileCreation<BLOB>>;
    async function sendGetBlobRequest(
        hash: SHA256Hash<BLOB>,
        clob: false
    ): Promise<FileCreation<BLOB>>;
    async function sendGetBlobRequest(
        hash: SHA256Hash<CLOB>,
        clob: true
    ): Promise<FileCreation<CLOB>>;

    /**
     * Request a BLOB file by hash.
     * @param {SHA256Hash} hash
     * @param {boolean} [clob=false]
     * @returns {Promise<FileCreation>}
     */
    async function sendGetBlobRequest(
        hash: SHA256Hash<BLOB | CLOB>,
        clob: boolean = false
    ): Promise<FileCreation<BLOB | CLOB>> {
        MessageBus.send(
            'debug',
            `[${connId}] sendGet[C|B]lobRequest for ${hash} (CLOB flag: ${clob})`
        );

        // TODO Prevent misuse - no sending of text files as BLOB, no sending of ONE object
        //  microdata (at all)

        // Default: undefined, which leads to binary streams (ArrayBuffer chunks)
        let encoding;

        if (clob) {
            encoding = 'utf8';
        }

        const blobResult = await wsSend(MESSAGE_TYPES.GET_BLOB, hash, encoding);

        if (!isFileCreationResult(blobResult)) {
            throw createError('CIRF-GBR1', {blobResult});
        }

        if (blobResult.hash !== hash) {
            // TODO: Remove file? Probably better only do so after user confirmation in case
            //  they want to look at what exactly is wrong. Quietly removing the evidence - bad.
            throw createError('CIRF-GBR2', {hash, resultHash: blobResult.hash});
        }

        // Type cast: Force acceptance that we checked the type (thoroughly). We only
        // did not check if there are additional properties - they don't matter.
        return blobResult as FileCreation<BLOB | CLOB>;
    }

    /**
     * Request a CLOB (UTF-8) file by hash.
     * @param {SHA256Hash} hash
     * @returns {Promise<FileCreation>}
     */
    async function sendGetClobRequest(hash: SHA256Hash<CLOB>): Promise<FileCreation<CLOB>> {
        return await sendGetBlobRequest(hash, true);
    }

    /**
     * After they have been fully written to disk by the Chum importer use this function to
     * acknowledge receipt of ONE objects and BLOBs to the Chum exporter.
     * @param {SHA256Hash[]} list
     * @returns {Promise<undefined>}
     */
    async function sendAcknowledgement(
        list: Array<SHA256Hash<HashTypes> | SHA256IdHash>
    ): Promise<void> {
        // No need to remember transfers for completed hashes - the exporter does not send any
        // hash more than once.
        list.forEach(hash => ObjectTransfers.delete(hash));

        const response = await wsSend(MESSAGE_TYPES.ACKNOWLEDGE, list);

        // It may seem excessive to check "nothing", but if we get something else this is worth
        // reporting - there should not be any value.
        if (response !== undefined) {
            throw createError('CIRF-ACK1', {response});
        }
    }

    return {
        sendAccessibleRootsEventsRequest,
        sendAcknowledgement,
        getBLOB: memoizeTransfer(sendGetBlobRequest),
        getCLOB: memoizeTransfer(sendGetClobRequest),
        getObject: memoizeTransfer(sendGetObjectRequest),
        // Typecast "<any>": The return type for this function has no hash property, and it is
        // about SHA256IdHash instead of SHA256Hash. Making the memoize function type work for
        // this special case is a lot of work.
        getIdObject: memoizeTransfer<any>(sendGetIdObjectRequest)
    };
}
