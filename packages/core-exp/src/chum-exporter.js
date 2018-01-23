// @flow
'use strict';

/**
 * This module provides a number of function-generating functions. The generated functions will be
 * called by other (remote) ONE instances through WebSocket connections (see module
 * {@link module:websocket-promisifier|websocket-promisifier}. Code importing this module must
 * provide the context and call the generator functions to get the actual Chum-exporter
 * functions providing export services.
 *
 * The functions will be bound to a specific websocket connection. Initially only the
 * authentication function should be available. Only after successful authentication should the
 * other functions be made available on that same websocket, now bound to the specific Person ID
 * hash the remote ONE instance used for authentication.
 *
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {LinkedObjectsList} from './object-helpers';

/**
 * @typedef {Object} ChumExporterApi
 * @property {function(number):Function} getService
 * @property {function():Promise.<LinkedObjectsList>} run
 */
export type ChumExporterApi = {|
    getService: (id: number) => ?Function,
    run: () => Promise<LinkedObjectsList>
|};

/**
 * Manually constructed execution context for the functions called to provide the Chum exporter
 * services.
 * @private
 * @typedef {Object} ContextObj
 * @property {Map.<number,Function>} CommunicationServices
 * @property {SHA256Hash} authenticatedPersonId
 * @property {Set.<SHA256Hash>} accessibleHashes
 * @property {Set.<SHA256Hash>} sentFilesLog The chum-sync partner is supposed to tell us at the
 * end which files it successfully received. This is because if we used the list of files we
 * sent there may be errors on the remote preventing it from saving them, or any other
 * decisions, e.g. made by user intervention, that they decide not to keep a file that was
 * transferred during the sync. Since we don't want to completely rely on what the sync partner
 * tells us we still keep our own log though.
 * @property {function():undefined} stop Set the "cancel" Flag to true to signal to any running
 * asynchronous functions to stop
 * @property {function():boolean} isCanceled Initially the flag is set to `false`. When it is
 * `true` all running promises are rejected and no new downloads are started.
 */
type ContextObj = {|
    CommunicationServices: Map<number, Function>,
    authenticatedId: () => SHA256Hash,
    accessibleHashes: Set<SHA256Hash>,
    sentFilesLog: Set<SHA256Hash>,
    stop: () => void,
    isCanceled: () => boolean
|};

// const MessageBus = require('./message-bus.js').create('chum-server');

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isReferenceObject = TypeChecks.isReferenceObject;


// NOTE: ALL PARAMETERS ARE OF TYPE "mixed" - the data comes from the network and needs to be
// checked!


/**
 * Creates a function that handles the authentication of the remote site
 * @private
 * @param {ContextObj} context
 * @param {*} data Untrusted network data - expecting a Person ID hash
 * @param {*} personSecret Untrusted network data - expecting a password
 * @returns {Promise<boolean>}
 */
const authenticate = async function (
    context: $ReadOnly<ContextObj>,
    data: mixed,
    personSecret: mixed
): Promise<boolean> {
    // RECEIVES NETWORK DATA
    let storedPerson: PersonObj;

    if (!isHash(data) || typeof personSecret !== 'string') {
        throw new TypeError('Bad request: Invalid personIdHash and/or personSecret parameter');
    }

    // For Flow, which does not understand that the above is a type refinement check
    const personIdHash: SHA256Hash = ((data: any): SHA256Hash);

    try {
        storedPerson = await StorageVersionedObjects.getObjectByIdHash(
            personIdHash, 'Person'
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (storedPerson.type !== 'Person') {
        return false;
    }

    // The Math.random() is a quick protection against a missing secret. We chose random()
    // because a fixed string could be found in the source code. Of course this should not be
    // the security strategy, but it's a quick, cheap and easy _additional_ protection against
    // somebody messing up somewhere else. There should not be any missing secrets.
    return personSecret === (storedPerson.secret || String(Math.random()));
};

/**
 * If parameter "sendUpdateEvents" is set to true during the lifetime of the websocket
 * connection the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT` events whenever new objects
 * are created by this instance that are accessible to the connected instance.
 * @private
 * @param {ContextObj} context
 * @param {AccessibleObjectsRequestOptions} options
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`
 */
const accessibleObjectsEventsRequest = async function (
    context: $ReadOnly<ContextObj>,
    options: mixed = {}  // expecting type AccessibleObjectsRequestOptions
): Promise<void> {
    // RECEIVES (no) NETWORK DATA
    if (typeof options !== 'object' || options === null) {
        throw new TypeError('Bad request: expected options object');
    }

    // For the options see documentation for type AccessibleObjectsRequestOptions (chum-base)

    const since: number = typeof options.since === 'number' ?
        options.since :
        0;

    const idObjectsLatestOnly: boolean = typeof options.idObjectsLatestOnly === 'boolean' ?
        options.idObjectsLatestOnly :
        false;

    const sendUpdateEvents: boolean = typeof options.sendUpdateEvents === 'boolean' ?
        options.sendUpdateEvents :
        false;

    // While we are connected any new objects created by this instance that are accessible
    // to the remote instance trigger a notification sent to the other instance, which can
    // then decide to download the new object(s).
    if (sendUpdateEvents) {
        // ...
    }

    // await StorageAccess.findAccessibleAccessObjHashes(personIdHash, since);
};

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @private
 * @param {ContextObj} context
 * @param {*} type Untrusted network data - expecting a ONE object type string
 * @returns {string} Returns a ONE "Recipe" object in microdata string format
 */
const getRecipe = function (
    context: $ReadOnly<ContextObj>,
    type: mixed
): string {
    // RECEIVES NETWORK DATA
    if (typeof type !== 'string') {
        throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
    }

    const microdata = ObjectToMicrodata.convert(
        ObjectRecipes.getRecipe(type)
    );

    context.sentFilesLog.add(CryptoHelpers.createCryptoHash(microdata));

    return microdata;
};

/**
 * This function may return <i>any</i> object, including ONE microdata objects, through a read
 * stream. Unlike in getObjectAsString where we make sure it can only be used to return ONE
 * object microdata, here we don't check that the file really is a BLOB. There is no technical
 * reason to prevent sending a ONE microdata object through a stream, so this should be up to
 * the client. The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {ContextObj} context
 * @param {*} data Untrusted network data - expecting a SHA-256 hash (hex.) identifying a BLOB
 * @param {'base64'} [encoding]
 * @returns {Promise.<SimpleReadStream>}
 */
const getBLOB = async function (
    context: $ReadOnly<ContextObj>,
    data: mixed,  // expected: SHA256Hash
    encoding?: mixed
): Promise<SimpleReadStream> {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!context.accessibleHashes.has(hash)) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    if (encoding !== undefined && encoding !== 'base64') {
        throw new TypeError(
            'Bad request: Invalid "encoding" parameter: ' + String(encoding)
        );
    }

    let stream: SimpleReadStream;

    try {
        stream = await StorageStreams.createFileReadStream(hash, encoding);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // Ignore stream errors, we are only interested in the success event
    stream.promise
    .then(() => context.sentFilesLog.add(hash))
    .catch(() => undefined);

    return stream;
};


/**
 * ONE microdata objects could be returned through a read stream using the getBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @private
 * @param {ContextObj} context
 * @param {*} data Untrusted network data - expecting a SHA-256 hash (hex.) identifying a BLOB
 * @returns {Promise.<string>} Returns a promise that resolves with the ONE object microdata
 * string of the ONE object identified by the given SHA 256 hash
 */
const getObjectAsString = async function (
    context: $ReadOnly<ContextObj>,
    data: mixed
): Promise<string> {
    if (!isHash(data)) {
        throw new TypeError('Bad request: Invalid "hash" parameter: ' + JSON.stringify(data));
    }

    // For Flow, which does not understand that the above is a type refinement check
    const hash: SHA256Hash = ((data: any): SHA256Hash);

    if (!context.accessibleHashes.has(hash)) {
        // NOTE: The remote instance will not receive the concrete error message
        throw new Error('Unauthorized');
    }

    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!microdata.startsWith(StorageBaseCommon.MICRODATA_START)) {
        throw new Error('Requested file is not a ONE microdata object');
    }

    context.sentFilesLog.add(hash);

    return microdata;
};

/**
 * Creates a function that handles the final "done" post of the remote site, in which it sends
 * the transfer list it created of all the objects it successfully received and saved from us
 * @private
 * @returns {function(Array.<LinkedObjectsList>):undefined} Returns "done" handler function
 */
const done = function (
    context: $ReadOnly<ContextObj>,
    data: mixed  // Expect LinkedObjectsList
): void {
    // RECEIVES NETWORK DATA - check type to ensure LinkedObjectsList
    if (
        typeof data === 'object' && data !== null &&

        Object.keys(data).length === 4 &&

        ['unversionedReferences', 'versionedReferences']
        .every((prop: string): boolean =>
            Array.isArray(data[prop]) && data[prop].every(isReferenceObject)
        ) &&

        Array.isArray(data.hashes) && data.hashes.every(isHash)
    ) {
        // Flow type cast to force it to accept our type refinement check
        // chumExporterPromiseResolve(
        //     ((data: any): LinkedObjectsList)
        // );
    } else {
        // chumExporterPromiseReject(
        //     new Error('No or wrong type transfer-list: ' + JSON.stringify(data))
        // );
    }
};

/**
 * Function that creates a ChumExporter instance. It returns an object with API functions to use
 * the exporter.
 *
 * @returns {ChumExporterApi} Returns an object with methods of the Chum exporter instance
 */
module.exports.create = function (): ChumExporterApi {
    // Used read-only through the context object, but placed here so that it can be written only
    // from code within this function.
    let cancelFlag: boolean = false;

    let authenticatedPersonId: SHA256Hash;

    // Common context (object) for all functions that we call. See JSDoc comment for the
    // ContextObj type definition.
    const context: $ReadOnly<ContextObj> = {
        CommunicationServices: new Map(),
        authenticatedId: () => authenticatedPersonId,
        accessibleHashes: new Set(),
        sentFilesLog: new Set(),
        stop: () => {
            cancelFlag = true;
        },
        isCanceled: () => cancelFlag
    };

    // These are the services we make available to remote ONE instances. Initially only the
    // "authenticate" service is available!
    context.CommunicationServices.set(
        MESSAGE_TYPES.AUTHENTICATE,
        authenticate
    );

    return {
        getService: (id: number): ?Function => context.CommunicationServices.get(id),

        run: async (): Promise<LinkedObjectsList> => {
            // CommunicationServices.delete(MESSAGE_TYPES.AUTHENTICATE);

            // ... instead, now provide the actual services.
            // CommunicationServices.set(
            //     MESSAGE_TYPES.RECIPE,
            //     ChumExporter.createGetRecipeFn()
            // );
            // CommunicationServices.set(
            //     MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENTS_REQUEST,
            //     ChumExporter.createAccessibleObjectsEventsRequestFn(personIdHash)
            // );
            // CommunicationServices.set(
            //     MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
            //     onAccessibleObjectsEvent
            // );
            // CommunicationServices.set(
            //     MESSAGE_TYPES.GET_OBJECT,
            //     getObjectAsString
            // );
            // CommunicationServices.set(
            //     MESSAGE_TYPES.GET_BLOB,
            //     getBLOB
            // );
            // CommunicationServices.set(
            //     MESSAGE_TYPES.DONE,
            //     done
            // );
            return {
                unversionedReferences: [],
                versionedReferences: [],
                idReferences: [],
                hashes: []
            };
        }
    };
};
