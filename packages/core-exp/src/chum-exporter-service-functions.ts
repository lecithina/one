/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * All functions in this module
 *
 * a) are exported,
 * b) are function-creating functions that pre-apply context for the respective Chum exporter
 *    instance they belong to when run,
 * c) provide services to remote ONE instances' Chum importer,
 * d) are in the end called from websocket-promisifier in response to incoming requests,
 * e) have their return values sent back over the network to the remote instance,
 * f) have their error message, if any, replaced by a generic text before it is sent over the
 *    network,
 * g) are (or should be) wrapped by a function that catches all errors to also inform the main Chum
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

import type {FindAccessibleObjectsFn} from './chum-exporter-find-objects';
import {getCrdtMetaObjectAsMicrodata} from './crdt';
import {isCrdtTypeName} from './crdt-recipes';
import {createError} from './errors';
import {createMessageBus} from './message-bus';
import {parseHeader} from './microdata-to-object';
import {ensureValidTypeName} from './object-recipes';
import type {BLOB, CLOB, HashTypes, OneCrdtObjectTypes, OneObjectTypes} from './recipes';
import type {SimpleReadStream} from './storage-base-common';
import {readUTF8TextFile} from './system/storage-base';
import {createFileReadStream} from './system/storage-streams';
import type {NeverFailAsyncErrorWrappedFn} from './util/function';
import {calculateIdHashOfObj, ID_OBJ_MICRODATA_START, MICRODATA_START} from './util/object';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {ensureArrayOfSHA256Hash, ensureHash, ensureIdHash, isEncoding} from './util/type-checks';
import {isObject, isString, isInteger} from './util/type-checks-basic';
import {getNthVersionMapHash} from './version-map-query';

const MessageBus = createMessageBus('chum-exporter-service-functions');

// The default for AccessibleObjectsRequestOptions property "maxNotificationDelay" if the other
// side does not specify one in their Chum request
const DEFAULT_MAX_NOTIFICATION_DELAY = 500;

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
 * @returns {function({AccessibleObjectsRequestOptions}):number} Returns a function that handles
 * Chum importer requests and accepts an {@link AccessibleObjectsRequestOptions} object as its
 * single argument (received over the network), which is type-checked before use.
 */
export function createRunFindAccessibleObjectsFn(
    findAccessibleObjectsDETACHED: NeverFailAsyncErrorWrappedFn<FindAccessibleObjectsFn>,
    keepRunningLocalSetting: boolean
): RunFindAccessibleObjectsFn {
    return function RunFindAccessibleObjects(options) {
        MessageBus.send('log', 'FIND-ACCESSIBLE-OBJECTS: ' + JSON.stringify(options));

        // RECEIVES NETWORK DATA
        if (!isObject(options)) {
            throw createError('CES-RFAO1');
        }

        // For the options see documentation for type AccessibleObjectsRequestOptions (chum-base)

        const createdAfter = isInteger(options.createdAfter) ? options.createdAfter : 0;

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
            createdAfter,
            keepRunning,
            maxNotificationDelay
        );
    };
}

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @static
 * @function
 * @param {function(SHA256Hash):void} logSentObject
 * @returns {function(string):string} Returns a function that takes a ONE object type string
 * and returns a ONE Recipe object in microdata form
 */
export function createSendRecipeFn(logSentObject: (hash: SHA256Hash) => void): SendRecipeFn {
    return async function SendRecipe(type) {
        MessageBus.send('log', 'SEND-RECIPE: ' + JSON.stringify(type));

        // RECEIVES NETWORK DATA
        if (!isString(type)) {
            throw createError('CES-SENDR1', {type});
        }

        // NO ACCESS CHECK: Policy decision - all recipes are accessible to a logged-in user

        // RESTRICT TO LOADED RECIPES (ensureValidTypeName): Policy decision - while it would be
        // no problem at all to not have that check we think a client asking for a recipe that
        // is not in our runtime, but maybe on disk, means there is something weird going on
        // somewhere. If the recipe is available in storage, shouldn't it have been loaded into
        // the current instance too? How would the remote client be told about the recipe if it
        // is not part of the current instance? Therefore, this check is meant to enforce or
        // hint at a clean and logical application that does not do weird things.

        const recipeIdHash = await calculateIdHashOfObj({
            $type$: 'Recipe',
            name: ensureValidTypeName(type)
        });

        const recipeHash = await getNthVersionMapHash(recipeIdHash);
        const microdata = await readUTF8TextFile(recipeHash);

        logSentObject(recipeHash);

        return microdata;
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
 * @param {function(SHA256Hash):undefined|boolean} getAccessibleHashStatus - Any boolean value
 * means the hash is accessible and the boolean value shows whether the remote instance already
 * acknowledged reception of this hash. A value of `undefined` means there is no entry for this
 * hash in the map of accessible objects.
 * @param {function(SHA256Hash):void} addToUnacknowledgedList
 * @returns {function(SHA256Hash,?('base64'|'utf8')):Promise<SimpleReadStream>} Returns an
 * asynchronous function that handles a Chum importer's request to send a BLOB as a stream
 */
export function createSendBlobFn(
    logSentBlob: (hash: SHA256Hash<BLOB | CLOB>) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void
): SendBlobFn {
    return function SendBlob(data, encoding) {
        MessageBus.send('log', 'SEND-BLOB: ' + JSON.stringify(data));

        // RECEIVES NETWORK DATA
        const hash = ensureHash<BLOB>(data);

        // Requests for BLOBs: undefined (normal case) or base64 (React Native client)
        // Requests for CLOBs and ONE objects: utf8
        if (!isEncoding(encoding)) {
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
                logSentBlob(hash);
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
 * @returns {function(SHA256Hash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
export function createSendObjectFn(
    logSentObject: (hash: SHA256Hash) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('log', 'SEND-OBJECT: ' + JSON.stringify(data));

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
            throw createError('CES-SENDO3');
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
 * @returns {function(SHA256IdHash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 ID hash and returns a promise that resolves with the ONE ID
 * object microdata string of the ONE object identified by the given SHA-256 ID hash
 */
export function createSendIdObjectFn(
    logSentObject: (idHash: SHA256IdHash) => void,
    getAccessibleHashStatus: (idHash: SHA256IdHash) => void | boolean,
    addToUnacknowledgedList: (idHash: SHA256IdHash) => void
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('log', 'SEND-ID-OBJECT: ' + JSON.stringify(data));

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
 * @returns {function(SHA256Hash):Promise<string>} Returns a function returns an asynchronous
 * function that accepts a SHA-256 hash and returns a promise that resolves with the ONE object
 * microdata string of the ONE object identified by the given SHA-256 hash
 */
export function createSendCrdtMetaObjectFn(
    logSentObject: (hash: SHA256Hash) => void,
    getAccessibleHashStatus: (hash: SHA256Hash<HashTypes>) => void | boolean,
    addToUnacknowledgedList: (hash: SHA256Hash<HashTypes>) => void
): SendObjectFn {
    return async function SendObject(data) {
        MessageBus.send('log', 'SEND-CRDT-META-OBJECT: ' + JSON.stringify(data));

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
 * @returns {AcknowledgeFn} Returns a function that handles ACKNOWLEDGE requests
 */
export function createAcknowledgeFn(
    onAcknowledgeMsg: (hashes: Array<SHA256Hash<HashTypes>>) => void
): AcknowledgeFn {
    return function Acknowledge(data) {
        MessageBus.send('log', 'ACKNOWLEDGE: ' + JSON.stringify(data));

        // RECEIVES NETWORK DATA - check that it is an array of SHA256Hash
        onAcknowledgeMsg(ensureArrayOfSHA256Hash(data));
    };
}
