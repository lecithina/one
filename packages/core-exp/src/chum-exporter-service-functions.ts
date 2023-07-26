/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * All functions in this module
 *
 * A. are exported,
 * B. are function-creating functions that pre-apply context for the respective Chum exporter
 *    instance they belong to when run,
 * C. provide services to remote ONE instance Chum importers,
 * D. are in the end called from websocket-promisifier in response to incoming requests,
 * E. have their return values sent back over the network to the remote instance,
 * F. have their error message, if any, replaced by a generic text before it is sent over the
 *    network,
 * G. are (or should be) wrapped by a function that catches all errors to also inform the main Chum
 *    exporter function that, while not running the service functions, still is responsible for
 *    them and needs to react to errors they cause.
 *
 * @private
 * @module
 */

// NOTE: ALL PARAMETERS ARE OF TYPE "unknown" - the data comes from the network and needs to be
// checked!

export type RunFindAccessibleObjectsFn = (options: unknown) => void;
export type SendRecipeFn = (type: unknown) => Promise<string>;
export type SendBlobFn = (data: unknown, encoding?: unknown) => SimpleReadStream;
export type SendObjectFn = (data: unknown) => Promise<string>;
export type AcknowledgeFn = (data: unknown) => void;

import type {FindAccessibleObjectsFn} from './chum-exporter-find-objects.js';
import {isCrdtTypeName} from './crdt-recipes.js';
import {getCrdtMetaObjectAsMicrodata} from './crdt.js';
import {createError} from './errors.js';
import {createMessageBus} from './message-bus.js';
import {parseHeader} from './microdata-to-object.js';
import type {BLOB, CLOB, HashTypes, OneCrdtObjectTypes, OneObjectTypes} from './recipes.js';
import type {SimpleReadStream} from './storage-base-common.js';
import {readUTF8TextFile} from './system/storage-base.js';
import {createFileReadStream} from './system/storage-streams.js';
import type {NeverFailAsyncErrorWrappedFn} from './util/function.js';
import {ID_OBJ_MICRODATA_START, MICRODATA_START} from './util/object.js';
import {isInteger, isObject} from './util/type-checks-basic.js';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks.js';
import {ensureArrayOfSHA256Hash, ensureHash, ensureIdHash} from './util/type-checks.js';

const MessageBus = createMessageBus('chum-exporter-service-functions');

// The default for AccessibleRootsRequestOptions property "maxNotificationDelay" if the other
// side does not specify one in their Chum request
const DEFAULT_MAX_NOTIFICATION_DELAY = 30;

/**
 * If parameter "keepRunning" is set to true the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT`
 * events whenever new objects are created by this instance that are accessible to the connected
 * instance during the lifetime of the websocket connection.
 * @static
 * @function
 * @param {FindAccessibleObjectsFn} findAccessibleObjectsDETACHED - A function that is
 * decoupled from the context of this function by being run through `setTimeout`. The function
 * was WRAPPED before it was given to us here and reports all its errors to
 * {@link chum-exporter.module:ts.create|chum-exporter's create() function} where it was created.
 * @param {boolean} keepRunningLocalSetting - The local instance's `keepRunning` setting to
 * compare against the one received from the remote instance. They must be equal because both
 * instances should have the same expectation about the connection.
 * @param {number} connId
 * @returns {function({AccessibleRootsRequestOptions}):number} Returns a function that handles
 * Chum importer requests and accepts an {@link AccessibleRootsRequestOptions} object as its
 * single argument (received over the network), which is type-checked before use.
 */
export function createRunFindAccessibleObjectsFn(
    findAccessibleObjectsDETACHED: NeverFailAsyncErrorWrappedFn<FindAccessibleObjectsFn>,
    keepRunningLocalSetting: boolean,
    connId: number
): RunFindAccessibleObjectsFn {
    return function RunFindAccessibleObjects(options) {
        MessageBus.send('debug', `[${connId}] FIND-ACCESSIBLE-OBJECTS: ${JSON.stringify(options)}`);

        // RECEIVES NETWORK DATA
        if (!isObject(options)) {
            throw createError('CES-RFAO1');
        }

        // For the options see documentation for type AccessibleRootsRequestOptions (chum-base)

        const lastChumTimestamp = isInteger(options.lastChumTimestamp)
            ? options.lastChumTimestamp
            : 0;

        const keepRunning = typeof options.keepRunning === 'boolean' ? options.keepRunning : false;

        const maxNotificationDelay = isInteger(options.maxNotificationDelay)
            ? options.maxNotificationDelay
            : DEFAULT_MAX_NOTIFICATION_DELAY;

        if (keepRunningLocalSetting !== keepRunning) {
            throw createError('CES-RFAO2', {keepRunningLocalSetting, keepRunning});
        }

        // DECOUPLE and run independently after this function ends. This function is going to send
        // "accessible objects" events to the remote instance.
        setTimeout(
            findAccessibleObjectsDETACHED,
            0,
            lastChumTimestamp,
            keepRunning,
            maxNotificationDelay
        );
    };
}

/**
 * This function may return *any* object, including ONE microdata objects, through a read
 * stream. Unlike in sendObjectAsString where we make sure it can only be used to return ONE
 * object microdata, here we don't check that the file really is a BLOB. There is no technical
 * reason to prevent sending a ONE microdata object through a stream, so this should be up to
 * the client. The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @static
 * @function
 * @param {function(SHA256Hash):void} logSentBlob
 * @param {function(SHA256Hash):void} logSentClob
 * @param {function(SHA256Hash):undefined|boolean} getAccessibleHashStatus - Any boolean value
 * means the hash is accessible and the boolean value shows whether the remote instance already
 * acknowledged reception of this hash. A value of `undefined` means there is no entry for this
 * hash in the map of accessible objects.
 * @param {function(SHA256Hash):void} addToUnacknowledgedList
 * @param {number} connId
 * @returns {function(SHA256Hash,?('base64'|'utf8')):Promise<SimpleReadStream>} Returns an
 * asynchronous function that handles a Chum importer's request to send a BLOB as a stream
 */
export function createSendBlobFn(
    logSentBlob: (hash: SHA256Hash<BLOB>) => void,
    logSentClob: (hash: SHA256Hash<CLOB>) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void,
    connId: number
): SendBlobFn {
    return function SendBlob(data, encoding) {
        MessageBus.send('debug', `[${connId}] SEND-BLOB: ${JSON.stringify(data)}`);

        // TODO Prevent misuse - no sending of text files as BLOB, no sending of ONE object
        //  microdata (at all)

        // RECEIVES NETWORK DATA
        const hash = ensureHash<BLOB | CLOB>(data);

        // Requests for BLOBs: undefined (normal case)
        // Requests for CLOBs and ONE objects: utf8
        if (encoding !== 'utf8' && encoding !== undefined) {
            throw createError('CES-SENDB1', {encoding});
        }

        const status = getAccessibleHashStatus(hash);

        // NOTE: The remote instance will not receive the concrete error message(s)

        if (status === undefined) {
            throw createError('CES-SENDB2', {hash});
        }

        if (status) {
            throw createError('CES-SENDB3', {hash});
        }

        const stream = createFileReadStream(hash, encoding);

        // This runs in parallel (no "await"): Ignore stream errors, we are only interested in the
        // success event. Stream errors are handled in websocket-request-handler's
        // readStreamHandler, which informs the recipient.
        stream.promise
            .finally(() => {
                encoding === 'utf8'
                    ? logSentClob(hash as SHA256Hash<CLOB>)
                    : logSentBlob(hash as SHA256Hash<BLOB>);
                addToUnacknowledgedList(hash);
            })
            // stream promise failure is handled elsewhere, but we need to handle
            // rejections of the new Promise created by the finally() method
            .catch((ignore: any) => undefined);

        return stream;
    };
}

/**
 * ONE microdata objects could be returned through a read stream using the sendBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @static
 * @function
 * @param {function(SHA256Hash):void} logSentObject
 * @param {function(SHA256Hash):undefined|boolean} getAccessibleHashStatus - Any boolean value
 * means the hash is accessible and the boolean value shows whether the remote instance already
 * acknowledged reception of this hash. A value of `undefined` means there is no entry for this
 * hash in the map of accessible objects.
 * @param {function(SHA256Hash):void} addToUnacknowledgedList
 * @param {number} connId
 * @returns {function(SHA256Hash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
export function createSendObjectFn(
    logSentObject: (hash: SHA256Hash) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void,
    connId: number
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('debug', `[${connId}] SEND-OBJECT: ${JSON.stringify(data)}`);

        // RECEIVES NETWORK DATA (type enforced below)
        const hash = ensureHash<OneObjectTypes>(data);

        const status = getAccessibleHashStatus(hash);

        // NOTE: The remote instance will not receive the concrete error message(s)

        if (status === undefined) {
            throw createError('CES-SENDO1', {hash});
        }

        if (status) {
            throw createError('CES-SENDO2', {hash});
        }

        const microdata = await readUTF8TextFile(hash);

        if (!microdata.startsWith(MICRODATA_START)) {
            throw createError('CES-SENDO3', {hash});
        }

        logSentObject(hash);

        addToUnacknowledgedList(hash);

        return microdata;
    };
}

/**
 * Similar to {@link createSendObjectFn} but for ID objects.
 * @static
 * @function
 * @param {function(SHA256IdHash):void} logSentObject
 * @param {function(SHA256Hash):undefined|boolean} getAccessibleHashStatus - Any boolean value
 * means the hash is accessible and the boolean value shows whether the remote instance already
 * acknowledged reception of this hash. A value of `undefined` means there is no entry for this
 * hash in the map of accessible objects.
 * @param {function(SHA256IdHash):void} addToUnacknowledgedList
 * @param {number} connId
 * @returns {function(SHA256IdHash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 ID hash and returns a promise that resolves with the ONE ID
 * object microdata string of the ONE object identified by the given SHA-256 ID hash
 */
export function createSendIdObjectFn(
    logSentObject: (idHash: SHA256IdHash) => void,
    getAccessibleHashStatus: (idHash: SHA256IdHash) => void | boolean,
    addToUnacknowledgedList: (idHash: SHA256IdHash) => void,
    connId: number
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('debug', `[${connId}] SEND-ID-OBJECT: ${JSON.stringify(data)}`);

        // RECEIVES NETWORK DATA (type enforced below)
        const idHash = ensureIdHash(data);

        const status = getAccessibleHashStatus(idHash);

        // NOTE: The remote instance will not receive the concrete error message(s)

        if (status === undefined) {
            throw createError('CES-SENDIDO1', {idHash});
        }

        if (status) {
            throw createError('CES-SENDIDO2', {idHash});
        }

        const microdata = await readUTF8TextFile(idHash);

        if (!microdata.startsWith(ID_OBJ_MICRODATA_START)) {
            throw createError('CES-SENDIDO3');
        }

        logSentObject(idHash);

        addToUnacknowledgedList(idHash);

        return microdata;
    };
}

/**
 * Sends a crdt meta-object belonging to a certain object.
 * @static
 * @function
 * @param {function(SHA256Hash):void} logSentObject
 * @param {function(SHA256Hash):undefined|boolean} getAccessibleHashStatus - Any boolean value
 * means the hash is accessible and the boolean value shows whether the remote instance already
 * acknowledged reception of this hash. A value of `undefined` means there is no entry for this
 * hash in the map of accessible objects.
 * @param {function(SHA256Hash):void} addToUnacknowledgedList
 * @param {number} connId
 * @returns {function(SHA256Hash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
export function createSendCrdtMetaObjectFn(
    logSentObject: (hash: SHA256Hash) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void,
    connId: number
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('debug', `[${connId}] SEND-CRDT-META-OBJECT: ${JSON.stringify(data)}`);

        // RECEIVES NETWORK DATA (type enforced below)
        const hash = ensureHash<OneObjectTypes>(data);

        const status = getAccessibleHashStatus(hash);

        // NOTE: The remote instance will not receive the concrete error message(s)

        if (status === undefined) {
            throw createError('CESCM-SENDO1', {hash});
        }

        if (status) {
            throw createError('CESCM-SENDO2', {hash});
        }

        // Get the type from the file of the crdt object and check that the object is a crdt object.
        const microdata = await readUTF8TextFile(hash);

        if (!microdata.startsWith(MICRODATA_START)) {
            throw createError('CESCM-SENDO3');
        }

        const type = parseHeader(undefined, {
            html: microdata,
            isIdObj: false,
            position: 0
        });

        if (!isCrdtTypeName(type)) {
            throw createError('CESCM-SENDO4', {hash});
        }

        // Get the metadata end send it over
        const metadata = await getCrdtMetaObjectAsMicrodata(
            hash as SHA256Hash<OneCrdtObjectTypes>,
            type
        );

        logSentObject(metadata.hash);

        addToUnacknowledgedList(metadata.hash);

        return metadata.microdata;
    };
}

/**
 * Returns an  instance-methods bound function that expects an array of SHA-256 hashes indicating
 * that the file was received and saved by the importer, and then removes them from the list of
 * un-acknowledged transfers (files we sent) as well as from the list of accessible hashes. It
 * returns `undefined` when there is no error.
 *
 * NOTE: The remote importer sends a list of *all* hashes that it received from us
 * (exporter) as accessible, whether it actually needed them or not. We know which files where
 * requested since the list of unacknowledged files is built responding to actual transfer requests.
 *
 * The purpose of the removal from the sent-and-unacknowledged-hashes list is obvious.
 *
 * The purpose of the removal of no longer needed entries from the accessible-hashes list is to
 * limit the size of that list. Once a hash has been acknowledged by the remote Chum importer we
 * expect it to not send another request for that hash. Therefore, whether the remote instance
 * transferred the file or not is irrelevant.
 * @static
 * @function
 * @param {function(SHA256Hash[]):void} onAcknowledgeMsg
 * @param {number} connId
 * @returns {AcknowledgeFn} Returns a function that handles ACKNOWLEDGE requests
 */
export function createAcknowledgeFn(
    onAcknowledgeMsg: (hashes: Array<SHA256Hash<HashTypes>>) => void,
    connId: number
): AcknowledgeFn {
    return function Acknowledge(data) {
        MessageBus.send('debug', `[${connId}] ACKNOWLEDGE: ${JSON.stringify(data)}`);

        // RECEIVES NETWORK DATA - check that it is an array of SHA256Hash
        onAcknowledgeMsg(ensureArrayOfSHA256Hash(data));
    };
}
