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

import type {OneObjectTypeNames, PersonObj, SHA256Hash} from './object-recipes';
import type {SimpleReadStream} from './storage-base-common';
import type {LinkedObjectsList} from './object-helpers';
// import type {AccessibleObjectsRequestOptions} from './chum-base';

// const MessageBus = require('./message-bus.js').create('chum-server');

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const StorageAccess = require('./storage-access.js');
const StorageStreams = require('./system/storage-streams.js');
const ObjectRecipes = require('./object-recipes.js');
const TypeChecks = require('./type-checks.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
const ObjectToMicrodata = require('./object-to-microdata.js');
// const VersionMapQuery = require('./version-map-query.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isReferenceObject = TypeChecks.isReferenceObject;


// NOTE: ALL PARAMETERS ARE OF TYPE "mixed" - the data comes from the network and needs to be
// checked!


/**
 * Creates a function that handles the authentication of the remote site
 * @param {Function} authenticatePromiseResolve The `resolve` function of a
 * {@link module:promise-helpers.createTrackingPromise|tracking promise}
 * @param {Function} authenticatePromiseReject The `reject` function of a
 * {@link module:promise-helpers.createTrackingPromise|tracking promise}
 * @returns {function} Returns "authenticate" handler function
 */
module.exports.createAuthenticateFn = function (
    authenticatePromiseResolve: (result: Promise<SHA256Hash> | SHA256Hash) => void,
    authenticatePromiseReject: (error: any) => void
): (
    personIdHash: mixed,
    personSecret: mixed
) => Promise<boolean> {
    if (
        typeof authenticatePromiseResolve !== 'function' ||
        typeof authenticatePromiseReject !== 'function'
    ) {
        throw new TypeError('Invalid parameters, expected promise resolve and reject functions');
    }

    // RECEIVES NETWORK DATA
    return async (data: mixed, personSecret: mixed): Promise<boolean> => {
        let storedPerson: PersonObj;

        if (!isHash(data) || typeof personSecret !== 'string') {
            authenticatePromiseReject(new Error('Unauthorized'));
            throw new TypeError('Bad request: Invalid personIdHash and/or personSecret parameter');
        }

        // For Flow, which does not understand that the above is a type refinement check
        const personIdHash: SHA256Hash = ((data: any): SHA256Hash);

        try {
            storedPerson = await StorageVersionedObjects.getObjectByIdHash(
                personIdHash, 'Person'
            );
        } catch (err) {
            authenticatePromiseReject(new Error('Unauthorized'));
            err.stack += (new Error()).stack;
            throw err;
        }

        if (storedPerson.type !== 'Person') {
            authenticatePromiseReject(new Error('Unauthorized'));
            return false;
        }

        // The Math.random() is a quick protection against a missing secret. We chose random()
        // because a fixed string could be found in the source code. Of course this should not be
        // the security strategy, but it's a quick, cheap and easy _additional_ protection against
        // somebody messing up somewhere else. There should not be any missing secrets.
        const authenticated: boolean = personSecret === (storedPerson.secret || String(Math.random()));

        if (authenticated) {
            authenticatePromiseResolve(personIdHash);
        } else {
            authenticatePromiseReject(new Error('Unauthorized'));
        }

        return authenticated;
    };
};

/**
 * If parameter "sendUpdateEvents" is set to true during the lifetime of the websocket
 * connection the Chum exporter will send `ACCESSIBLE_OBJECTS_EVENT` events whenever new objects
 * are created by this instance that are accessible to the connected instance.
 * @returns {function(AccessibleObjectsRequestOptions):Promise.<Array.<SHA256Hash>>}
 * Returns "listAccessibleObjects" handler function (optional SIDE EFFECT: trigger update events)
 */
module.exports.createAccessibleObjectsEventsRequestFn = function (
    personIdHash: SHA256Hash
): (
    options: mixed  // expecting type AccessibleObjectsRequestOptions
) => Promise<void> {
    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + JSON.stringify(personIdHash));
    }

    // RECEIVES (no) NETWORK DATA
    return async (options: mixed = {}): Promise<void> => {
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

        await StorageAccess.findAccessibleAccessObjHashes(personIdHash, since);
    };
};

/**
 * This function returns a Recipe for objects transferred to another ONE instance via Chum-sync
 * if that instance does not have the recipe for that type of object yet. In this case it first
 * has to get (and locally register) the recipe before it can proceed with the processing of the
 * transferred ONE object.
 * @returns {function(string): Promise.<string>} Returns "getRecipe" handler function
 */
module.exports.createGetRecipeFn = function (
    sentFilesLog: Set<SHA256Hash>
): (
    type: mixed
) => string {
    if (!(sentFilesLog instanceof Set)) {
        throw new TypeError('Invalid "sentFilesLog" parameter: ' + JSON.stringify(sentFilesLog));
    }

    // RECEIVES NETWORK DATA
    return (type: mixed): string => {
        if (typeof type !== 'string') {
            throw new TypeError('Bad request: Invalid "type" parameter: ' + String(type));
        }

        const microdata = ObjectToMicrodata.convert(
            ObjectRecipes.getRecipe(type)
        );

        sentFilesLog.add(CryptoHelpers.createCryptoHash(microdata));

        return microdata;
    };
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
 * @returns {function(string,?string): Promise.<SimpleReadStream>} Returns "getBLOB" handler
 * function
 */
module.exports.createGetBLOBFn = function (
    personIdHash: SHA256Hash,
    sentFilesLog: Set<SHA256Hash>
): (
    path: mixed,
    encoding?: mixed
) => Promise<SimpleReadStream> {
    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + JSON.stringify(personIdHash));
    }

    if (!(sentFilesLog instanceof Set)) {
        throw new TypeError('Invalid "sentFilesLog" parameter: ' + JSON.stringify(sentFilesLog));
    }

    // RECEIVES NETWORK DATA
    return async (path: mixed, encoding?: mixed): Promise<SimpleReadStream> => {
        if (!Array.isArray(path) || !path.every(isHash)) {
            throw new TypeError('Bad request: Invalid "path" parameter: ' + JSON.stringify(path));
        }

        if (encoding !== undefined && encoding !== 'base64') {
            throw new TypeError(
                'Bad request: Invalid "encoding" parameter: ' + String(encoding)
            );
        }

        // The actual object the client wants
        // $FlowExpectedError - Flow does not understand our type refinement for "path" above
        const objHash: SHA256Hash = path[path.length - 1];

        let hasAccess: boolean;

        try {
            // $FlowExpectedError - Flow does not understand our type refinement above for "path"
            hasAccess = await StorageAccess.hasPathAccess(personIdHash, path);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (!hasAccess) {
            // NOTE: The remote instance will not receive the concrete error message
            throw new Error('Unauthorized');
        }

        let stream: SimpleReadStream;

        try {
            stream = await StorageStreams.createFileReadStream(objHash, encoding);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        // Ignore stream errors, we are only interested in the success event
        stream.promise
        .then(() => sentFilesLog.add(objHash))
        .catch(() => undefined);

        return stream;
    };
};


/**
 * ONE microdata objects could be returned through a read stream using the getBLOB method, or
 * they can be returned as UTF-8 string all at once with this method.
 * The point of sending ONE objects as strings is that before they are saved their
 * dependencies or possibly their type definition can be obtained and saved first and checks can be
 * performed. BLOBs (actual ones) don't have either and saving the incoming stream always ends
 * in the BLOB object having been created right away on the receiving side.
 * @returns {function(string): Promise.<string>} Returns "getObjectAsString" handler function
 */
module.exports.createGetObjectAsStringFn = function (
    personIdHash: SHA256Hash,
    sentFilesLog: Set<SHA256Hash>
): (
    path: mixed
) => Promise<string> {
    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + JSON.stringify(personIdHash));
    }

    if (!(sentFilesLog instanceof Set)) {
        throw new TypeError('Invalid "sentFilesLog" parameter: ' + JSON.stringify(sentFilesLog));
    }

    // RECEIVES NETWORK DATA
    return async (path: mixed): Promise<string> => {
        if (!Array.isArray(path) || !path.every(isHash)) {
            throw new TypeError('Bad request: Invalid "path" parameter: ' + JSON.stringify(path));
        }

        // The actual object the client wants
        // $FlowExpectedError - Flow does not understand our type refinement for "path" above
        const objHash: SHA256Hash = path[path.length - 1];

        // Don't "await": Let this run in parallel with the access checks. We need to limit this
        // function to be used on ONE microdata objects: Imagine what would happen if a large binary
        // BLOB would be allowed to be returned...
        const getTypePromise: Promise<OneObjectTypeNames | 'BINARY'> = StorageBaseCommon.getFileType(
            objHash
        );

        let hasAccess: boolean;

        try {
            // $FlowExpectedError - Flow does not understand our type refinement for "path" above
            hasAccess = await StorageAccess.hasPathAccess(personIdHash, path);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        if (!hasAccess) {
            // NOTE: The remote instance will not receive the concrete error message
            throw new Error('Unauthorized');
        }

        if (await getTypePromise === 'BINARY') {
            throw new Error('Requested file is not a ONE microdata object');
        }

        let microdata: string;

        try {
            microdata = await StorageBase.readUTF8TextFile(objHash);
        } catch (err) {
            err.stack += (new Error()).stack;
            throw err;
        }

        sentFilesLog.add(objHash);

        return microdata;
    };
};

/**
 * Creates a function that handles the final "done" post of the remote site, in which it sends
 * the transfer list it created of all the objects it successfully received and saved from us
 * @param {Function} chumExporterPromiseResolve
 * @param {Function} chumExporterPromiseReject
 * @returns {function(Array.<LinkedObjectsList>): undefined} Returns "done" handler function
 */
module.exports.createDoneFn = function (
    chumExporterPromiseResolve: (result: Promise<LinkedObjectsList> | LinkedObjectsList) => void,
    chumExporterPromiseReject: (error: any) => void
): (
    clientTransferList: mixed  // Expect LinkedObjectsList
) => void {
    if (typeof chumExporterPromiseResolve !== 'function' || typeof chumExporterPromiseReject !== 'function') {
        throw new TypeError('Invalid parameters, expected promise resolve and reject functions');
    }

    // RECEIVES NETWORK DATA
    return (data: mixed): void => {
        // Type check for LinkedObjectsList
        if (
            typeof data === 'object' && data !== null &&

            Object.keys(data).length === 4 &&

            ['unversionedReferences', 'versionedReferences', 'idReferences']
            .every((prop: string): boolean =>
                Array.isArray(data[prop]) && data[prop].every(isReferenceObject)
            ) &&

            Array.isArray(data.hashes) && data.hashes.every(isHash)
        ) {
            // Flow type cast to force it to accept our type refinement check
            chumExporterPromiseResolve(
                ((data: any): LinkedObjectsList)
            );
        } else {
            chumExporterPromiseReject(
                new Error('No or wrong type transfer-list: ' + JSON.stringify(data))
            );
        }
    };
};
