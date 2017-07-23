// @flow
'use strict';

/**
 *
 * ### Reliability of IndexedDB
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
 * ### Transactions in IndexedDB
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
 * ### Requests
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
 * ### Errors and successes of requests
 *
 * Because of transactions we need the `oncomplete` event of the transaction to confirm success.
 * We only have one request per transaction.
 *
 * Errors can be reported on the `onerror` handler of the request (since they are "final").
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {UnversionedObjectCreationStatus} from '../storage';

const SBC = require('../storage-base-common.js');

// For the delete() function in ./storage-base-delete.js and for the browser test runner
// (an open IndexedDB database needs to be closed before it can be deleted after running a test).
// The values are the same as for the local variables dbGlobal and dbNameGlobal.
module.exports.db = {
    database: null,
    name: undefined
};

let dbGlobal: IDBDatabase;

let dbNameGlobal: string;

/**
 * @param {string} [name='OneDB')]
 * @returns {Promise.<undefined>}
 */
module.exports.init = function (name: string = 'OneDB'): Promise<void> {
    return new Promise((resolve, reject): void => {
        // Remember throughout the lifetime of this module instance.
        dbNameGlobal = name;

        module.exports.db.name = name;

        const request: IDBOpenDBRequest = window.indexedDB.open(dbNameGlobal, 1);

        request.onerror = (): void => {
            reject(request.error);
        };

        request.onblocked = (): void => {
            reject(
                new Error(
                    `Upgrade of database "${dbNameGlobal}" is blocked by open connections`
                )
            );
        };

        // Create the ObjectStore. If the event handler exits successfully, the success-handler
        // of the "open database" request will then be triggered.
        // See https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
        // Section "Creating or updating the version of the database"
        request.onupgradeneeded = (event: IDBVersionChangeEvent): void => {
            const db: IDBDatabase = request.result;

            // Now store is available to be populated
            // Unused because the onsuccess handler is automatically called.
            // request.transaction.oncomplete = event => {};

            if (!db.objectStoreNames.contains(dbNameGlobal)) {
                // We don't have keys (or structured data), nor indexes, so we do not need the
                // IDBObjectStore object returned by the function. See
                // https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/createObjectStore#Example
                // const objectStore: IDBObjectStore =
                db.createObjectStore(dbNameGlobal);
            }
        };

        request.onsuccess = (): void => {
            dbGlobal = request.result;

            module.exports.db.database = request.result;

            dbGlobal.onerror = function (event) {
                reject(new Error(`Error in database "${dbNameGlobal}"`));
            };

            resolve();
        };
    });
};

/**
 * @param {string} filename
 * @param {string} caller Debug string
 * @returns {Promise.<(string|Buffer)>} Resolves with a string if an encoding is given, or a
 * Buffer object if not. The promise is rejected if the file does not exist.
 */
module.exports.readUTF8TextFile = function (filename: string, caller: string): Promise<string> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            // NOTE: throw synchronous errors (also prevents any further execution of the
            // function), reject() is used for ASYNCHRONOUS errors.
            throw new TypeError('No file name given (caller: ' + caller + ')');
        }

        const transaction: IDBTransaction = dbGlobal.transaction(dbNameGlobal);

        transaction.onerror = (): void => {
            reject(transaction.error);
        };

        const objectStore: IDBObjectStore = transaction.objectStore(dbNameGlobal);

        const request: IDBRequest = objectStore.get(filename);

        request.onerror = (): void => {
            reject(request.error);
        };

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        request.onsuccess = (): void => {
            if (request.result === undefined) {
                reject(
                    new SBC.FileNotFoundError(
                        'File not found: ' + filename + ' (caller: ' + caller + ')', filename
                    )
                );
            } else {
                // For a read task we can resolve from the request's success handler, no need to
                // wait for the transaction's "oncomplete" handler.
                resolve(request.result);
            }
        };
    });
};

const readUTF8TextFile = module.exports.readUTF8TextFile;

/**
 * <b>NOTE: Unless "force" is true existing files will not be overwritten!</b> That is because this
 * function is made for our special context, where all files are stored under their SHA-256 hash
 * as name, so overwriting a file would make no sense. The "force:true" flag is for maps, which
 * are stored under the fixed SHA-256 hash of their empty version regardless of what key/value
 * entries they eventually may contain.
 * @param {(string|Buffer)} contents
 * @param {string} filename Plain file name without directory
 * @param {{force:boolean}} [options={force:false}] When 'force' is true there will be no error
 * if the file already exists. Instead, the existing file is silently overwritten.
 * @returns {Promise.<UnversionedObjectCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists). If "force" was true the status always is "new" because an
 * existing file does not cause an EEXIST error.
 */
module.exports.writeUTF8TextFile = function (
    contents: string | Buffer,
    filename: string,
    options: {force: boolean} = {force: false}
): Promise<UnversionedObjectCreationStatus> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        // NOTE: throw synchronous errors (also prevents any further execution of the function),
        // reject() is used for ASYNCHRONOUS errors.
        if (filename === undefined) {
            throw new TypeError('No file name given');
        }

        if (contents === undefined) {
            throw new TypeError('No contents given');
        }

        const transaction: IDBTransaction = dbGlobal.transaction(dbNameGlobal, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = (): void => {
            resolve(SBC.CREATION_STATUS.NEW);
        };

        transaction.onerror = (): void => {
            reject(transaction.error);
        };

        const objectStore: IDBObjectStore = transaction.objectStore(dbNameGlobal);

        // If force=false we use add() to get an error if the object already exists, so that we
        // can send back the creation-status "exists".
        const request: IDBRequest = options.force ?
            // From (green box just ABOVE!) https://w3c.github.io/IndexedDB/#dom-idbobjectstore-put
            //   "If put() is used, any existing record with the key will be replaced. If add() is
            //    used, and if a record with the key already exists the request will fail, with
            //    request’s error set to a "ConstraintError" DOMException.
            //    If successful, request’s result will be the record's key."
            objectStore.put(contents, filename) :  // replace
            objectStore.add(contents, filename);

        // We report success from "oncomplete" of the transaction, but we can report failure
        // from the request event.
        request.onerror = (event: Event): void => {
            if (request.error.name === 'ConstraintError') {
                // Key already exists in the object store.
                event.preventDefault();
                event.stopPropagation();
                resolve(SBC.CREATION_STATUS.EXISTS);
            } else {
                reject(request.error);
            }
        };

        // Unused, because the write is not final yet, only when the transaction is complete.
        // request.onsuccess = () => {};
    });
};

/**
 * This function is not available on this platform.
 * @type {undefined}
 */
module.exports.appendUTF8TextFile = undefined;

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise.<string>} Returns length characters of the contents of the given file.
 */
module.exports.getNCharacters = async function (
    filename: string,
    position?: number = 0,
    length?: number = 100
): Promise<string> {
    const value: string = await readUTF8TextFile(filename, module.id + ':getNCharacters');

    return value.substr(position, length);
};

/**
 * @param {string} filename
 * @returns {Promise.<boolean>}
 */
module.exports.exists = function (filename: string): Promise<boolean> {
    return new Promise((resolve, reject): void => {
        if (filename === undefined) {
            // NOTE: throw synchronous errors (also prevents any further execution of the
            // function), reject() is used for ASYNCHRONOUS errors.
            throw new TypeError('No file name given');
        }

        const transaction: IDBTransaction = dbGlobal.transaction(dbNameGlobal);

        transaction.onerror = (): void => {
            reject(transaction.error);
        };

        const objectStore: IDBObjectStore = transaction.objectStore(dbNameGlobal);

        const request: IDBRequest = objectStore.count(filename);

        request.onerror = (): void => {
            reject(request.error);
        };

        request.onsuccess = (): void => {
            // For a read task we can resolve from the request's success handler, no need to
            // wait for the transaction's "oncomplete" handler.
            resolve(request.result !== 0);
        };
    });
};

/**
 * @returns {Promise.<string[]>} Returns an array of all SHA-256 hashes representing objects in
 * storage.
 */
module.exports.listAllHashes = function (): Promise<string[]> {
    return new Promise((resolve, reject): void => {
        const transaction: IDBTransaction = dbGlobal.transaction(dbNameGlobal);

        transaction.onerror = (): void => {
            reject(transaction.error);
        };

        const objectStore: IDBObjectStore = transaction.objectStore(dbNameGlobal);

        const request: IDBRequest = objectStore.getAllKeys();

        request.onerror = (): void => {
            reject(request.error);
        };

        request.onsuccess = (): void => {
            // For a read task we can resolve from the request's success handler, no need to
            // wait for the transaction's "oncomplete" handler.
            resolve(request.result);
        };
    });
};
