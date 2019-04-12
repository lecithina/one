// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * # Storage module for browser platform
 *
 * ## Reliability of IndexedDB
 *
 * Writing data: When the "oncomplete" event of the transaction fires write operations are not
 * guaranteed to have been committed to disk. They were given to the OS to write but without
 * waiting for confirmation that the writes completed (See
 * {@link https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction}).
 *
 * There are wildly varying limits (quotas) on the amount of space available to an IndexedDB
 * database, and the data stored in it can be wiped out at any time. The storage of a
 * browser-based application should be considered secondary and/or a cache of data stored
 * elsewhere in a safer location.
 *
 * ## Transactions in IndexedDB
 *
 * In this module each function uses exactly one transaction, and each call produces a new one.
 * There are no transactions that spans across functions. The only place where transactions
 * across several writes would be useful would be to catch Plans that end up with a rejected
 * promise, because then we would not have to rollback that Plan. However, the difficulty is
 * that object creation within the Plan is asynchronous and can take a long time. Therefore it
 * is not possible to use IndexedDB transactions for ONE Plans, it all depends on the individual
 * application and use case.
 *
 * IndexedDB transactions auto-commit when the last success/error callback fires and
 * that callback schedules no more requests. It is not related to scope of any variables
 * (also see {@link https://stackoverflow.com/a/10405196/544779}).
 *
 * ## Requests
 *
 * See {@link https://www.w3.org/TR/IndexedDB-2/#request-construct}
 *
 * > When a request is made, a new request is returned with its done flag unset. If a request
 * > completes successfully, the done flag is set, the result is set to the result of the
 * > request, and an event with type success is fired at the request.
 *
 * > If an error occurs while performing the operation, the done flag is set, the error is set
 * > to the error, and an event with type error is fired at the request.
 *
 * This means we can use the `success` and `error` properties of the
 * {@link https://www.w3.org/TR/IndexedDB-2/#idbrequest|IDBRequest} object. The
 * {@link https://www.w3.org/TR/domcore/#concept-event|`target` property of the event object}
 * received by the `onerror`and `onsuccess` handlers points to the request object and can also
 * be used (and is the only choice if the request object is not available, for example when
 * using chaining instead of variables).
 *
 * ## Errors and successes of requests
 *
 * Because of transactions we need the `oncomplete` event of the transaction to confirm success.
 * We only have one request per transaction.
 *
 * Errors can be reported on the `onerror` handler of the request (since they are "final").
 * @private
 * @module
 */

import type {Null, OneUnversionedObjectTypes} from '../core-types.js';
import type {StorageDirTypes} from '../storage-base-common.js';
import type {FileCreation, ObjectCreationStatus, UnversionedObjectResult} from '../storage.js';

/*
 * NOTE ABOUT ERRORS
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw SYSTEM
 * errors: see https://nodejs.org/api/errors.html#errors_system_errors for details.
 *
 * General errors are just passed through as-is with the current function added to the stacktrace.
 * Some errors, at this point FileNotFoundError, are "normalized" - created new and they will be
 * platform-independent.
 */

import {createCryptoHash} from './crypto-helpers.js';
import {getTypeFromMicrodata} from '../util/object.js';
import {convertObjToMicrodata} from '../object-to-microdata.js';
import {CREATION_STATUS, decorateAsFileNotFoundError} from '../storage-base-common.js';
import {isHash} from '../util/type-checks.js';

let database: Null<IDBDatabase> = null;

const STORAGE_TYPES = ['objects', 'tmp', 'version-maps', 'reverse-maps'];

/**
 * @static
 * @returns {IDBDatabase} Returns the database instance
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getDbInstance (): IDBDatabase {
    if (database === null) {
        throw new Error('DB not initialized');
    }

    return database;
}

/**
 * @private
 * @static
 * @returns {Promise<undefined>}
 */
function wipeStorageFn (): Promise<void> {
    return new Promise((resolve, reject): void => {
        for (const type: string of STORAGE_TYPES) {
            const transaction: IDBTransaction = getDbInstance().transaction(type, 'readwrite');

            // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
            // may not be on the disk yet. At this point the browser told the OS to write the data
            // but there is no guarantee it actually happened.
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);

            const objectStore: IDBObjectStore = transaction.objectStore(type);
            const getAllKeysRequest: IDBRequest = objectStore.getAllKeys();

            getAllKeysRequest.onerror = () => reject(getAllKeysRequest.error);

            // For a read task we can resolve from the request's success handler, no need to wait
            // for the transaction's "oncomplete" handler.
            getAllKeysRequest.onsuccess = (): void => {
                for (const file: string of getAllKeysRequest.result) {
                    const deleteRequest: IDBRequest = objectStore.delete(file);
                    deleteRequest.onerror = (): void => reject(deleteRequest.error);
                }
            };
        }
    });
}

/**
 * @static
 * @param {SHA256Hash} instanceIdHash
 * @param {boolean} [_createIfMissing= false] - Ignored because on this platform it has no function
 * @param {boolean} [wipeStorage=false] - If `true` **all files in storage will be deleted** when
 * the instance is initialized. All files means *every single file*. Storage is wiped clean.
 * @param {string} [name='OneDB')]
 * @returns {Promise<undefined>}
 * @throws {TypeError} Throws a `TypeError` if the first parameter is not a hash
 */
export function initStorage (
    instanceIdHash: SHA256Hash,
    _createIfMissing?: boolean = false,
    wipeStorage?: boolean = false,
    name?: string = 'OneDB'
): Promise<void> {
    return new Promise((resolve, reject): void => {
        if (!isHash(instanceIdHash)) {
            throw new TypeError('The first parameter is not a hash');
        }

        // This initStorage() call is a re-initialization of the instance: First close the old
        // database
        if (database !== null) {
            database.close();
        }

        const request: IDBOpenDBRequest = window.indexedDB.open(name, 1);

        request.onerror = (): void => reject(request.error);

        request.onblocked = (): void => reject(
            new Error(`Upgrade of database "${name}" blocked by open connections`)
        );

        // Create the ObjectStores. If the event handler exits successfully, the success-handler
        // of the "open database" request will then be triggered.
        // See https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
        // Section "Creating or updating the version of the database"
        request.onupgradeneeded = (_event: IDBVersionChangeEvent): void => {
            const db: IDBDatabase = request.result;

            // See https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/onerror
            db.onerror = () => reject(
                new Error(`Error opening database "${db.name}"`)
            );
            db.onabort = () => reject(
                new Error(`Opening of database "${db.name}" aborted`)
            );

            // $FlowIssue - no entry for "onclose" in interface IDBDatabase
            db.onclose = ignore => undefined;

            db.onversionchange = (event: IDBVersionChangeEvent) => {
                if (event.newVersion === null) {
                    database = null;
                }
            };

            // Now store is available to be populated
            // Unused because the onsuccess handler is automatically called.
            // request.transaction.oncomplete = event => {};
            for (const type: string of STORAGE_TYPES) {
                if (!db.objectStoreNames.contains(type)) {
                    // We don't have keys (or structured data), nor indexes, so we do not need the
                    // IDBObjectStore object returned by the function. See
                    // https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/createObjectStore#Example
                    // const objectStore: IDBObjectStore =
                    db.createObjectStore(type);
                }
            }
        };

        request.onsuccess = (): void => {
            database = request.result;

            if (wipeStorage) {
                wipeStorageFn().then(resolve).catch(reject);
            } else {
                resolve();
            }
        };
    });
}

/**
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export function readUTF8TextFile (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<string> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            // NOTE: throw synchronous errors (also prevents any further execution of the
            // function), reject() is used for ASYNCHRONOUS errors.
            throw new TypeError('No filename given');
        }

        const transaction: IDBTransaction = getDbInstance().transaction(type);

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore(type);
        const request: IDBRequest = objectStore.get(filename);

        request.onerror = (): void => reject(request.error);

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        // We should not have any "undefined" values for any key in the database.
        request.onsuccess = (): void => {
            if (request.result === undefined) {
                reject(
                    decorateAsFileNotFoundError(new Error(), filename, type)
                );
            } else if (typeof request.result === 'string') {
                // For a read task we can resolve from the request's success handler, no need to
                // wait for the transaction's "oncomplete" handler.
                resolve(request.result);
            } else {
                reject(new Error('Requested file is not a string, filename: ' + filename));
            }
        };
    });
}

/**
 * **Note that existing files will not be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given
 */
export function writeUTF8TextFile (
    contents: string,
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        // Errors created inside the promise because this could legitimately happen in production.
        // NOTE: throw synchronous errors (also prevents any further execution of the function),
        // reject() is used for ASYNCHRONOUS errors.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        const transaction: IDBTransaction = getDbInstance().transaction(type, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = (): void => resolve(CREATION_STATUS.NEW);

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore(type);

        // From (green box just ABOVE) https://w3c.github.io/IndexedDB/#dom-idbobjectstore-put
        //   "If put() is used, any existing record with the key will be replaced. If add() is
        //    used, and if a record with the key already exists the request will fail, with
        //    request’s error set to a "ConstraintError" DOMException.
        //    If successful, request’s result will be the record's key."
        const request: IDBRequest = objectStore.add(contents, filename);

        // We report success from "oncomplete" of the transaction, but we can report failure
        // from the request event.
        request.onerror = (event: Event): void => {
            if (request.error.name === 'ConstraintError') {
                // Key already exists in the object store.
                event.preventDefault();
                event.stopPropagation();
                resolve(CREATION_STATUS.EXISTS);
            } else {
                reject(request.error);
            }
        };

        // Unused, because the write is not final yet, only when the transaction is complete.
        // request.onsuccess = () => undefined;
    });
}

/**
 * Used in version-map-updater and reverse-map-updater when removing entries from maps as part
 * of Plan rollback.
 *
 * **Note that existing files will be overwritten!** That is because this function is made
 * for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 *
 * **This function MUST be called from a "serialized" parent function that limits access to
 * the given filename to one function (promise) at a time!**
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {('version-maps' | 'reverse-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export function writeUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw new TypeError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        const transaction: IDBTransaction = getDbInstance().transaction(type, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = (): void => resolve(CREATION_STATUS.NEW);

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore(type);

        // From (green box just ABOVE) https://w3c.github.io/IndexedDB/#dom-idbobjectstore-put
        //   "If put() is used, any existing record with the key will be replaced. If add() is
        //    used, and if a record with the key already exists the request will fail, with
        //    request’s error set to a "ConstraintError" DOMException.
        //    If successful, request’s result will be the record's key."
        const request: IDBRequest = objectStore.put(contents, filename);

        // We report success from "oncomplete" of the transaction, but we can report failure
        // from the request event.
        request.onerror = (_event: Event): void => {
            reject(request.error);
        };

        // Unused, because the write is not final yet, only when the transaction is complete.
        // request.onsuccess = () => undefined;
    });
}

/**
 * **This function is reserved for system internal version-map and reverse-map files.** All other
 * files written by ONE are static, and apart from Plan object files saved under the SHA-256
 * hash of the initial temporary Plan object.
 * @static
 * @param {string} contents - The string to append
 * @param {string} filename - Plain filename
 * @param {('reverse-maps'|'version-maps')} type
 * @returns {Promise<ObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {TypeError} Throws a `TypeError` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export function appendUTF8SystemMapFile (
    contents: string,
    filename: string,
    type: 'reverse-maps' | 'version-maps'
): Promise<ObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw new TypeError(
                `Appending to files only supported for VersionMap and ReverseMap (found ${type})`
            );
        }

        // Transaction for a read followed by a write operation
        const transaction: IDBTransaction = getDbInstance().transaction(type, 'readwrite');

        transaction.onerror = (): void => reject(transaction.error);

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = (): void => resolve(CREATION_STATUS.NEW);

        const objectStore: IDBObjectStore = transaction.objectStore(type);

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        // We don't save "undefined" as object contents so for us undefined as result always
        // means "file not found".
        const readRequest: IDBRequest = objectStore.get(filename);

        readRequest.onerror = (): void => reject(readRequest.error);

        readRequest.onsuccess = (): void => {
            // If the object does not exist (result === undefined) silently create it.
            // See https://developer.mozilla.org/en-US/docs/Web/API/IDBObjectStore/put
            //  "The put() method of the IDBObjectStore interface updates a given record in a
            //   database, or inserts a new record if the given item does not already exist."
            const writeRequest = objectStore.put(
                (readRequest.result === undefined ? '' : readRequest.result) + contents,
                filename
            );
            writeRequest.onerror = (_event: Event): void => reject(writeRequest.error);
            // writeRequest.onsuccess is unused because success is reported from the transaction
        };
    });
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @static
 * @async
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function getNCharacters (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    const value: string = await readUTF8TextFile(filename);

    return value.substr(position, length);
}

/**
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
export function exists (
    filename: string,
    type?: StorageDirTypes = 'objects'
): Promise<boolean> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        const transaction: IDBTransaction = getDbInstance().transaction(type);

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore(type);
        const request: IDBRequest = objectStore.count(filename);

        request.onerror = (): void => reject(request.error);

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = (): void => resolve(request.result !== 0);
    });
}

/**
 * @static
 * @returns {Promise<Array<string>>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllObjectHashes (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, reject): void => {
        const transaction: IDBTransaction = getDbInstance().transaction('objects');

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore('objects');
        const request: IDBRequest = objectStore.getAllKeys();

        request.onerror = (): void => reject(request.error);

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = (): void => resolve(request.result);
    });
}

/**
 * @static
 * @returns {Promise<Array<string>>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllIdHashes (): Promise<Array<SHA256Hash>> {
    return new Promise((resolve, reject): void => {
        const transaction: IDBTransaction = getDbInstance().transaction('version-maps');

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore('version-maps');
        const request: IDBRequest = objectStore.getAllKeys();

        request.onerror = (): void => reject(request.error);

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = (): void => resolve(request.result);
    });
}

/**
 * @static
 * @returns {Promise<Array<string>>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllReverseMapNames (): Promise<Array<string>> {
    return new Promise((resolve, reject): void => {
        const transaction: IDBTransaction = getDbInstance().transaction('reverse-maps');

        transaction.onerror = (): void => reject(transaction.error);

        const objectStore: IDBObjectStore = transaction.objectStore('reverse-maps');
        const request: IDBRequest = objectStore.getAllKeys();

        request.onerror = (): void => reject(request.error);

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = (): void => resolve(request.result);
    });
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BINARY".
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BINARY'>} The type string of the given microdata object, or 'BINARY'
 * if the given string does not look like ONE object microdata
 */
export async function getFileType (
    hash: SHA256Hash
): Promise<string | 'BINARY'> {
    const firstChars: string = await getNCharacters(hash);

    return getTypeFromMicrodata(firstChars);
}

/**
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string.
 *
 * This function is safe to be used in multi-step asynchronous writing operations: It only
 * writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
 * @static
 * @async
 * @param {string} str - A UTF-8 string
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
export async function storeUTF8Clob (str: string): Promise<FileCreation> {
    if (str === undefined || str.length === 0) {
        throw new TypeError('String undefined or it has zero length');
    }

    // The name for the microdata object is the crypto-hash over its text representation
    const hash: SHA256Hash = await createCryptoHash(str);
    const status: ObjectCreationStatus = await writeUTF8TextFile(str, hash);

    return {
        hash,
        status
    };
}

/**
 * Three items as triple in an array structure: `[OneUnversionedObjectTypes, string, SHA256Hash]`
 *
 * This type is used to send data from the outer storeUnversionedObjects function which can use
 * promises to the inner one which had to be created because IndexedDB operations have to be
 * translated into a promise result.
 * @private
 * @typedef {Array}
 */
type StoreObjTriple<T: OneUnversionedObjectTypes> = [T, string, SHA256Hash];

/**
 * @private
 * @param {Array<*>} data
 * @returns {Promise<UnversionedObjectResult>}
 */
function storeObjs<T: OneUnversionedObjectTypes> (
    data: Array<[T, string, SHA256Hash]>
): Promise<Array<UnversionedObjectResult<T>>> {
    return new Promise((resolve, reject): void => {
        const results: Array<UnversionedObjectResult<T>> = [];
        const transaction: IDBTransaction = getDbInstance().transaction('objects', 'readwrite');
        const objectStore: IDBObjectStore = transaction.objectStore('objects');

        transaction.oncomplete = (): void => resolve(results);
        transaction.onerror = (): void => reject(transaction.error);

        data.forEach(([obj, microdata, hash]: StoreObjTriple<T>, index: number) => {
            const request: IDBRequest = objectStore.add(microdata, hash);

            request.onerror = (event: Event): void => {
                if (request.error.name === 'ConstraintError') {
                    event.preventDefault();
                    event.stopPropagation();
                    results[index] = {
                        obj,
                        hash,
                        status: CREATION_STATUS.EXISTS
                    };
                } else {
                    reject(new Error(request.error));
                }
            };

            request.onsuccess = () => {
                results[index] = {
                    obj,
                    hash,
                    status: CREATION_STATUS.NEW
                };
            };
        });
    });
}

/**
 * **TESTING ONLY**
 *
 * **No reverse map updates**
 *
 * Bulk-store a number of unversioned objects all at once and in one IndexedDB transaction.
 * @static
 * @async
 * @param {Array<OneUnversionedObjectTypes>} objs - Unversioned ONE objects in Javascript object
 * form.
 * @returns {Promise<Array<UnversionedObjectResult>>} A promise with the result of the object
 * creation.
 */
export async function storeUnversionedObjects <T: OneUnversionedObjectTypes> (
    objs: $ReadOnlyArray<T>
): Promise<Array<UnversionedObjectResult<T>>> {
    return storeObjs(
        await Promise.all(
            objs.map(
                async (obj: T): Promise<StoreObjTriple<T>> => {
                    const microdata: string = convertObjToMicrodata(obj);

                    return [
                        obj,
                        microdata,
                        await createCryptoHash(microdata)
                    ];
                }
            )
        )
    );
}
