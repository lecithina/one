// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash, LinkObj} from '../object-recipes';
import type {
    UnversionedObjectCreationResult,
    FileCreationResult,
    VersionedObjectCreationResult,
    WriteStorageApiObj
} from '../storage';
import type {LinkedObjectsTreeObj, LinkedObjectsTypes} from '../object-helpers';

const MessageBus = require('../message-bus.js').create('chum-clilent-http');
const StorageBase = require('./storage-base.js');
const MicrodataToObject = require('../microdata-to-object.js');
const CryptoHelpers = require('./crypto-helpers.js');
const PromiseHelpers = require('../promise-helpers.js');
const HttpPromisifier = require('./http-promisifier.js');
const ObjectRecipes = require('../object-recipes.js');
const ObjectHelpers = require('../object-helpers.js');

const STATUS_CODES = require('./chum-server-http').STATUS_CODES;

/**
 * @extends Error
 * @property {SHA256Hash} personHash
 */
class PersonNotFoundError extends Error {
    personHash: SHA256Hash;

    constructor (personHash: SHA256Hash) {
        super(`Person with hash ${personHash} not found`);
        this.name = 'PersonNotFoundError';
        this.personHash = personHash;
    }
}

module.exports.PersonNotFoundError = PersonNotFoundError;

/**
 * @extends Error
 * @property {SHA256Hash} personHash
 */
class LoginError extends Error {
    personHash: SHA256Hash;

    constructor (personHash: SHA256Hash) {
        super(`Could not login as person ${personHash}`);
        this.name = 'LoginError';
        this.personHash = personHash;
    }
}

module.exports.LoginError = LoginError;

/**
 * The Chum-server listens on the given port for connections from a Chum-client. Upon connecting
 * the client should supply the ID (hash) and the password for the user it is connecting as. The
 * Chum server is going to locate all objects that that user (ID) has been granted access to.
 * 1) Login to server
 * 2) Get list of accessible objects
 * 3) For each object
 *    - Check if it already exists, if not
 *    - Retrieve the object
 *    - Retrieve all objects pointed to or referenced by this object
 *
 * <b>Coding Style:</b>
 * This function provides a lexical per-function scope for an entire Chum client (vs. module
 * scope, or no scope and everything is given to individual functions as parameters). Also see
 * comment "GLOBAL VARIABLE ALERT" inside the function.
 * @param {WriteStorageApiObj} WriteStorageApiObj Storage API object with write functions
 * @param {string} host The remote server to connect to
 * @param {number} port The remote port to connect to on the server
 * @param {SHA256Hash} personHash
 * @param {string} personPassword
 * @param {string} remoteInstanceName
 * @returns {Promise.<LinkObj[]>}
 */
module.exports.runChumClient = async function (
    WriteStorageApiObj: WriteStorageApiObj,
    host: string,
    port: number,
    personHash: SHA256Hash,
    personPassword: string,
    remoteInstanceName: string
): Promise<Array<LinkObj>> {
    // Prevent multiple requests for the same object: Before starting a GET request we can check
    // this map if there already is a request for this same object (identified by hash). Objects
    // can be
    //  - a versioned object (VersionedObjectCreationResult),
    //  - an unversioned object (UnversionedObjectCreationResult), or
    //  - a UTF-8 CLOB or BLOB (FileCreationResult).
    // Key: Hash of an object to be retrieved from the server
    // Value: Promise of the request retrieving the object
    const linkObjTransferRequestCache: Map<SHA256Hash, Promise<LinkObj>> = new Map();
    const blobTransferRequestCache: Map<SHA256Hash, Promise<SHA256Hash>> = new Map();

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
     * from login to "/done".
     *
     * IMHO in this particular case dropping some of functional purity and individual testability
     * and using the lexical scope provided by a wrapper function is preferable.
     */

    // The login function returns a string token received from the server. All subsequent
    // requests must include this token to be considered valid by the server.
    let token: string = '';

    // ==========================================================================================
    //   DEFINE FUNCTIONS IN THIS LEXICAL SCOPE
    // ==========================================================================================

    //noinspection FunctionWithInconsistentReturnsJS
    /**
     * Keep trying to reach the host:port until it responds. Try every 2 seconds until the given
     * number of retries has been exhausted. The remote server must respond with its instance
     * name, which must be exactly the one we expect.
     * The other side may not yet be ready for our request since Chum exchange is done on-demand
     * and a server runs only for one exchange and is then shutdown again. Therefore we need to
     * keep trying to reach the other Chum party and only proceed when that is possible.
     * @param {number} retries
     * @returns {Promise.<undefined>}
     */
    const pingUntilConnectedFn = async function (retries: number): Promise<void> {
        let requestResult: string;
        try {
            requestResult = await HttpPromisifier.request({
                hostname: host,
                port,
                path: '/ping'
            });
        } catch (err) {
            if (retries > 0 && err.name === 'ConnectError') {
                // Try again after 2 seconds - but only if we could not connect. If we could
                // connect and there was an error something wrong and retrying is useless.
                await PromiseHelpers.wait(2000);
                return pingUntilConnectedFn(retries - 1);
            } else {
                throw err;
            }
        }

        if (requestResult !== remoteInstanceName) {
            throw new Error(
                `Expected remote instance name ${remoteInstanceName}, got "${requestResult}"`
            );
        }
    };

    /**
     * Promise resolving with the session token. This must be included in all subsequent requests.
     * @returns {Promise.<string>}
     */
    const loginFn = async function (): Promise<string> {
        // We expect the server to return an object through a JSON string (decoding is automatic)
        let requestResult;
        try {
            // This returns an object in an automatically parsed JSON string.
            requestResult = await HttpPromisifier.request({
                hostname: host,
                port,
                path: '/login?user=' + personHash + '&password=' + personPassword
            });
        } catch (err) {
            let error: Error = err;

            // These errors are special so they get their own Error class. The parent probably
            // wants to treat such errors differently from others. We cannot simply do nothing
            // because the caller won't know which request it is - and we don't want the parent
            // to figure it out from the URL string which should be a hidden implementation
            // detail that no higher module (than this one) should care about (except for
            // logging maybe, but not actively use it).
            if (err.name === 'HttpError') {
                if (err.statusCode === STATUS_CODES.NOT_FOUND) {
                    error = new PersonNotFoundError(personHash);
                } else if (err.statusCode === STATUS_CODES.UNAUTHORIZED) {
                    error = new LoginError(personHash);
                }
            }

            throw error;
        }

        if (typeof requestResult === 'object' &&
            requestResult !== null &&
            typeof requestResult.token === 'string'
        ) {
            MessageBus.send('log', `Logged in: ${JSON.stringify(requestResult)}`);
            return requestResult.token;
        } else {
            throw new Error('Error trying to login: ' + JSON.stringify(requestResult));
        }
    };

    /**
     * Array os hashes of all ONE objects directly accessible on the other system. Not
     * included are indirectly accessible objects, those included by the directly accessible
     * ones to which we have access through these parents.
     * Note: All directly accessible objects are ONE objects. Indirectly accessible objects
     * can include CLOB and BLOB files.
     * @returns {Promise.<SHA256Hash[]>}
     */
    const listAccessibleObjectsFn = async function (): Promise<SHA256Hash[]> {
        // This returns an array in an automatically parsed JSON string.
        const requestResult = await HttpPromisifier.request({
            hostname: host,
            port,
            path: '/listObjects?token=' + token
        });

        if (Array.isArray(requestResult)) {
            MessageBus.send('log', `Accessible objects: ${requestResult.toString()}`);
            return requestResult;
        } else {
            throw new Error(
                'Error getting list of accessible objects from sync partner: ' +
                JSON.stringify(requestResult)
            );
        }
    };

    /**
     * Finds all hashes linking to another object (Link object), UTF-8 CLOB (hash), BLOB (hash).
     * Uses recursion when it finds an included (not just linked!) object.
     * @param {OneObjectTypes} obj A ONE object.
     * @param {SHA256Hash[]} path
     * @returns {Promise.<LinkedObjectsTreeObj>}
     */
    const getLinkedObjects = async function (
        obj: OneObjectTypes,
        path: SHA256Hash[] = []
    ): Promise<LinkedObjectsTreeObj> {
        // If we have a recipe for such a type we accept it. We check the string against RECIPES as
        // a more complete test: The type string can be anything at this point given how we still
        // have to look for the two characters ">
        if (!ObjectRecipes.hasType(obj.type)) {
            throw new Error(`Object type "${obj.type}" not found in recipes`);
        }

        const linkLists: {[LinkedObjectsTypes]: SHA256Hash[]} = ObjectHelpers.findLinks(obj);

        // We will filter out and ignore any objects that we already have.
        // NOTE: We deliberately don't "await" any promises for I/O parallelism.
        const existsChecks: {[LinkedObjectsTypes]: Promise<boolean[]>} =
            Object.keys(linkLists).reduce(
                (obj, prop: LinkedObjectsTypes) => {
                    obj[prop] = Promise.all(
                        linkLists[prop].map(StorageBase.exists)
                    );
                    return obj;
                },
                {}  // This is the starter-object being filled.
            );

        // Map helper to select the right function to request objects:
        // Versioned-object, Versioned-or-unversioned-object, CLOB and BLOB.
        const FN_MAP: {[LinkedObjectsTypes]: Function} = {
            // Objects linked through a Reference object *must* be versioned objects. Tell
            // getObject() to check if it is (if not the recipes both sides use may be
            // different), by setting the 2nd parameter "mustBeVersioned" to true.
            'refs': getVersionedObject,
            // Simple hash-links can point to versioned or unversioned objects, this function
            // accepts either and stores as either versioned or unversioned according to our
            // recipes.
            'objs': getObject,
            // Everything else:
            'clobs': getBLOB,
            'blobs': getBLOB
        };

        // NOTE: We deliberately don't "await" any promises for I/O parallelism (now for the
        // getVersionedObjectByHash() calls).
        const transfers: {[LinkedObjectsTypes]: Promise<*>} = Object.keys(linkLists).reduce(
            (obj, prop: LinkedObjectsTypes) => {
                // THE CORE PART, called once for each component (refs, objs, clobs, blobs)
                obj[prop] = existsChecks[prop].then((exist: boolean[]) =>
                    Promise.all(
                        linkLists[prop]
                        .filter((hash: SHA256Hash, index: number) => !exist[index])
                        .map(
                            (hash: SHA256Hash) => FN_MAP[prop](path.concat(hash))
                        )
                    )
                );
                // END OF THE CORE PART
                return obj;
            },
            {}  // This is the starter-object being filled.
        );

        // If - and only if! - all transfers of linked objects and (CLOB, BLOB) items succeeded
        // return the lists of their respective hashes. A single failure will result in a
        // rejected promise, which will cause the linking parent object not to be written. This
        // will leave the successfully transferred files as orphans though.
        const [refs, objs, clobs, blobs] = await Promise.all(
            [transfers.refs, transfers.objs, transfers.clobs, transfers.blobs]
        );

        return {
            refs: refs,
            objs: objs,
            clobs: clobs,
            blobs: blobs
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
     * @param {boolean} [mustBeVersioned=false] If this is true the object we get <b>must</b> be
     * a versioned object according to our recipe for its type.
     * @returns {Promise.<LinkObj>}
     */
    const getObject = function (
        path: SHA256Hash[] = [],
        mustBeVersioned: boolean = false
    ): Promise<LinkObj> {
        const objHash: SHA256Hash = path[path.length - 1];

        /*
         * NOTE: We cannot "await" the promise results, we need the actual Promise object and
         * put it into the transfer cache right away (synchronously) for the cache to actually
         * work reliably.
         */

        const cached: ?Promise<*> = linkObjTransferRequestCache.get(objHash);

        if (cached instanceof Promise) {
            return cached;
        }

        // A ONE object in microdata format - at least it should be, we need to check it
        // before we can safe it.
        const getObject: Promise<*> = HttpPromisifier.request({
            hostname: host,
            port: port,
            path: '/getObject?token=' + token + '&path=' + path.join('-')
        });

        // Instead of storing the string directly we convert the microdata to Javascript object
        // form. This step ensures that the microdata really is a syntactically correct ONE
        // object.
        // We also check that we were told the correct hash. We don't use the hash that we could
        // get back from the storeObjFn(obj) function because if the hash doesn't match we don't
        // want to write the object in the first place!
        const checkObject: Promise<OneObjectTypes> =
            getObject.then((microdata: string) => {
                // This operation throws an Error (object) if it cannot completely parse the
                // microdata to the last character, which leads to a rejected promise - so we don't
                // need to add any additional "if"-checks.
                const obj: OneObjectTypes = MicrodataToObject.convert(microdata);

                const calculatedHash: SHA256Hash = CryptoHelpers.createCryptoHash(microdata);

                if (mustBeVersioned && !ObjectRecipes.isVersionedObjectType(obj.type)) {
                    return Promise.reject(
                        new Error(`Expected referenced object to be versioned: ${microdata}`)
                    );
                }

                if (calculatedHash !== objHash) {
                    return Promise.reject(
                        new Error(`Hash mismatch, as told: ${objHash}, actual: ${calculatedHash}`)
                    );
                }

                // Checks passed: Microdata correct, hash correct.
                return obj;
            });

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
        const getAndStoreLinkedObjs: Promise<LinkedObjectsTreeObj> =
            checkObject.then((obj: OneObjectTypes) => getLinkedObjects(obj, path));

        // Once all referenced/linked sub-objects have been stored
        const storeObj: Promise<VersionedObjectCreationResult<*> | UnversionedObjectCreationResult<*>> =
            Promise.all([
                // Provides the (checked!) object
                checkObject,
                // Included to make sure the process finished - we don't need that result here
                // though
                getAndStoreLinkedObjs
            ])
            .then(([obj, links]: [OneObjectTypes, LinkedObjectsTreeObj]) => {
                // We look at the object itself to find out if it's versioned, and not how it is
                // linked (by Reference object, suitable only for versioned objects, or by simple
                // hash-link). This allows us to accept mere hash-links to versioned objects
                // (instead of insisting they are always linked through Reference object). The
                // other possible mismatch, a reference to an unversioned object, is caught in
                // checkObject above.
                switch (obj.type) {
                    case 'Access':
                    case 'Chum':
                    case 'EGaitEventLabels':
                    case 'EGaitFullSensorData':
                    case 'EGaitSegmentation':
                    case 'EGaitTrajectory3D':
                    case 'EGaitFeatures':
                    case 'Email':
                    case 'Grant':
                    case 'ImapAccount':
                    case 'Instance':
                    case 'Mailbox':
                    case 'Module':
                    case 'Person':
                    case 'Picture':
                    case 'PictureList':
                        return WriteStorageApiObj.storeVersionedObject(obj);
                    default:
                        return WriteStorageApiObj.storeUnversionedObject(obj);
                }
            });

        const result: Promise<LinkObj> =
            Promise.all([storeObj, getAndStoreLinkedObjs])
            .then(([objResult, links]) => ({
                type: 'Link',
                object: {
                    type: 'Reference',
                    // maybe undefined for ID objects
                    hash: objResult.objHash,
                    // $FlowFixMe maybe undefined for unversioned objects
                    id: objResult.id
                },
                referenceLink: links.refs,
                clobLink: links.clobs,
                blobLink: links.blobs
            }));

        linkObjTransferRequestCache.set(objHash, result);

        return result;
    };

    /**
     * Convenience function to have its additional functionality in the name and not in an anonymous
     * parameter. This function returns a rejected promise if the object it retrieves is not
     * versioned according to our recipes for the object's type.
     * @param {SHA256Hash[]} path
     * @returns {Promise.<LinkObj>}
     */
    const getVersionedObject = function (path: SHA256Hash[] = []): Promise<LinkObj> {
        return getObject(path, true);
    };

    /**
     * @param {SHA256Hash[]} path
     * @returns {Promise.<SHA256Hash>}
     */
    const getBLOB = function (path: SHA256Hash[]): Promise<SHA256Hash> {
        const blobHash: SHA256Hash = path[path.length - 1];

        /*
         * NOTE: We cannot "await" the promise results, we need the actual Promise object and
         * put it into the transfer cache right away (synchronously) for the cache to actually
         * work reliably.
         */

        const cached: ?Promise<*> = blobTransferRequestCache.get(blobHash);

        if (cached instanceof Promise) {
            return cached;
        }

        const getBlob: Promise<FileCreationResult> = HttpPromisifier.download({
            hostname: host,
            port: port,
            path: '/getObject?token=' + token + '&path=' + path.join('-')
        });

        const resultPromise = getBlob.then((blobResult: FileCreationResult) => {
            if (blobResult.objHash === blobHash) {
                return blobHash;
            } else {
                MessageBus.send('error', `BLOB ${blobResult.objHash}`);
                return Promise.reject(
                    new Error(`Hash mismatch, as told: ${blobHash}, actual: ${blobResult.objHash}`)
                );
            }
        });

        blobTransferRequestCache.set(blobHash, resultPromise);

        return resultPromise;
    };


    // ==========================================================================================
    //   RUN THE CLIENT
    // ==========================================================================================

    MessageBus.send('log', `Starting Chum client for http://${host}:${port}/`);

    await pingUntilConnectedFn(60);

    token = await loginFn();

    const accessibleHashes: SHA256Hash[] = await listAccessibleObjectsFn();

    const exists: boolean[] = await Promise.all(
        accessibleHashes.map((hash: SHA256Hash) => StorageBase.exists(hash))
    );

    // Array of ONE object Link and Error objects (for failed object retrievals). Those
    // retrievals are recursive - referenced and linked objects/CLOBs/BLOBs are retrieved first,
    // and any error trying to get and save them causes the parent object to fail, since we will
    // only write an object if all its dependencies are there. Only hashes we don't already have
    // are requested.
    const missingObjectsResults: Array<LinkObj | Error> =
        await PromiseHelpers.settleParallel(
            accessibleHashes
            .filter((hash: SHA256Hash, index: number) => !exists[index])
            .map((hash: SHA256Hash) =>
                getObject([hash])
            )
        );

    // TODO: This may leave orphans in storage that no object links to if an included hash is
    // retrieved but the object linking it later fails. Ultimately this requires a user
    // decision, delete orphans or retry sync? We know they are orphans because if they weren't
    // we would already have them.
    // At least log failures and create a clean array without the Error objects (if there are
    // any). Unfortunately Flow does not understand that an array.filter(...) can remove them so
    // this also is a workaround for limitations in this type checker tool.
    const goodResults: Array<LinkObj> = [];

    missingObjectsResults.forEach((result: LinkObj | Error) => {
        // NOTE: We only need to look at the top level because any errors in lower level objects are
        // escalated upwards.
        if (result instanceof Error) {
            MessageBus.send('log', 'Error while retrieving object:');
            MessageBus.send('error', result);
        } else {
            goodResults.push(result);
        }
    });

    // Be nice and tell the other system we are done so that it does not have to wait for a
    // timeout. The remote system can now shut down its web-server and conclude the Chum-object
    // creation, once it too finished retrieving objects from us. The return value is not used,
    // it is a string only to make the protocol more human-readable for developers looking at
    // the GET requests. The code only uses the HTTP status code (bad ones lead to a rejected
    // error throwing promise).
    await HttpPromisifier.request(
        {
            hostname: host,
            port: port,
            path: '/done?token=' + token
        },
        missingObjectsResults
    );

    return goodResults;
};
