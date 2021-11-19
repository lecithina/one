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
 * promise, because then we would not have to roll back that Plan. However, the difficulty is
 * that object creation within the Plan is asynchronous and can take a long time. Therefore, it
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

/*
 * NOTE ABOUT ERRORS
 *
 * Low-level functions for file-access don't throw standard Javascript errors, they throw SYSTEM
 * errors: see https://nodejs.org/api/errors.html#errors_system_errors for details.
 *
 * General errors are just passed through as-is with the current function added to the stacktrace.
 * Some errors, at this point FileNotFoundError, are "normalized" - created new, and they will be
 * platform-independent.
 */

import {createError} from '../errors';
import {closeInstance} from '../instance';
import type {CLOB, HashTypes, Instance, OneObjectTypes} from '../recipes';
import type {FileCreation, FileCreationStatus} from '../storage';
import type {StorageDirTypes} from '../storage-base-common';
import {CREATION_STATUS} from '../storage-base-common';
import {calculateIdHashOfObj, getTypeFromMicrodata} from '../util/object';
import {stringify} from '../util/sorted-stringify';
import {substrForceMemCopy} from '../util/string';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks';
import {isInteger, isString} from '../util/type-checks-basic';
import {createCryptoHash} from './crypto-helpers';
import {
    decrypt,
    decryptKey,
    encrypt,
    encryptKey,
    getEncryptAllStorageFlag,
    initEncryption
} from './storage-crypto';

let DB: undefined | IDBDatabase;
let DB_NAME: undefined | string;

// NOTE: "meta" is a storage type that exists only for the browser/IndexedDB system. Other
// systems based on a filesystem simply use the
const STORAGE_TYPES = ['objects', 'tmp', 'version-maps', 'reverse-maps', 'private'];

const DEFAULT_DB_NAME = 'OneDB';

/**
 * The directory given to initInstance() that holds all instance directories. The directory for
 * the current instance named with its Instance ID hash is in this directory, and so are any
 * other instances that were given the same directory in their instance options.
 * This exists for compatibility with the node.js storage-base, where this is the base directory.
 * @type {string|undefined}
 */
let BASE_NAME: string | undefined;

/**
 * Internally this is synchronous for the browser since directory creation is not necessary.
 * @private
 * @param {string} name
 * @returns {undefined}
 */
export function syncSetBaseDirOrName(name: string): void {
    if (BASE_NAME !== undefined && BASE_NAME !== name) {
        throw createError('SB-SETDIR', {dir: BASE_NAME});
    }

    BASE_NAME = name;
}

/**
 * Set the base DB name, but it can only be set once. Calling this function again with a
 * different value than the first time causes an error. This exists for compatibility with the
 * node.js storage-base, where this is the base directory, and it can be set before storageInti
 * (instanceInit) for the SettingsStore. The browser SettingsStore uses localStorage and does
 * not require this information.
 * It is asynchronous because the node.js version has to create the directory.
 * @static
 * @async
 * @param {string} [name=DEFAULT_DB_NAME]
 * @returns {Promise<undefined>}
 */
export async function setBaseDirOrName(name: string = DEFAULT_DB_NAME): Promise<void> {
    syncSetBaseDirOrName(name);
}

/**
 * **BROWSER ONLY**
 * This function is not part of the public ONE API. It is exported for other one.core system-browser
 * storage modules.
 * @static
 * @returns {IDBDatabase} Returns the database instance
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getDbInstance(): IDBDatabase {
    if (DB === undefined) {
        throw createError('SB-NO-INIT1');
    }

    return DB;
}

/**
 * **BROWSER ONLY**
 * This function is not part of the public ONE API. It is exported for other one.core system-browser
 * storage modules, mostly for the delete-db module.
 * @static
 * @returns {string} Returns the database name
 * @throws {Error} Throws an error if the database has not yet been initialized
 */
export function getDbName(): string {
    if (DB_NAME === undefined) {
        throw createError('SB-NO-INIT2');
    }

    return DB_NAME;
}

/**
 * @private
 * @static
 * @returns {Promise<undefined>}
 */
function wipeStorageFn(): Promise<void> {
    return new Promise((resolve, reject) => {
        for (const type of STORAGE_TYPES) {
            const transaction = getDbInstance().transaction(type, 'readwrite');

            // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
            // may not be on the disk yet. At this point the browser told the OS to write the data
            // but there is no guarantee it actually happened.
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(createError('SB-WIPE1', transaction.error));

            const objectStore = transaction.objectStore(type);
            const getAllKeysRequest = objectStore.getAllKeys();

            getAllKeysRequest.onerror = () =>
                reject(createError('SB-WIPE2', getAllKeysRequest.error));

            // For a read task we can resolve from the request's success handler, no need to wait
            // for the transaction's "oncomplete" handler.
            getAllKeysRequest.onsuccess = () => {
                for (const file of getAllKeysRequest.result) {
                    const deleteRequest = objectStore.delete(file);
                    deleteRequest.onerror = () =>
                        reject(createError('SB-WIPE3', deleteRequest.error));
                }
            };
        }
    });
}

/**
 * @static
 * @param {object} options
 * @param {SHA256IdHash} options.instanceIdHash
 * @param {boolean} [options.wipeStorage=false] - If `true` **all files in storage will be
 * deleted** when the instance is initialized. All files means *every single file*. Storage is
 * wiped clean.
 * @param {string} [options.name='OneDB')]
 * @param {number} [options.nHashCharsForSubDirs=0] - In "object" storage, the first `n` characters
 * of o files name - a hexadecimal SHA-256 hash string - are used to locate the file in a
 * subdirectory of that name. For example, if a file name (hash) starts with "0fe123...." and
 * n=2, then the file will be located not in directory `objects/` but in directory
 * `objects/0f/`. This hierarchical storage option is only offered on *some* platforms. When
 * this option has a number higher than 0 on a platform that does not support it an error is thrown.
 * **On this platform (browser) this option is not supported.**
 * @param {number} [options.storageInitTimeout=1000] - The browser platform accepts this
 * parameter to time out the `indexedDB.open()` attempt in case the request blocks (found on
 * Safari). Default is 1000ms. This can or should be used together with `one.core/util/promise
 * method` `retry`. On other platforms this parameter is ignored.
 * The value of 1000 as default was chosen after some testing done with different CPU loads (10-20%,
 * 50%, 80%+), on Chrome and Firefox. The highest values obtained were between 400-500ms.
 * @param {boolean} [options.encryptStorage=false] - **Only if the platform supports it.**
 * If set to `true` all items in all storage spaces are encrypted. Storage space "private" is
 * always encrypted.
 * @param {string|null} [options.secretForStorageKey] - This secret is used to derive a key to be
 * used to en- and decrypt all items in all storage spaces, or only the ones in "private",
 * depending on the value of `encryptStorage`.
 * @returns {Promise<undefined>}
 * @throws {Error} Throws an `Error` if the first parameter is not a hash
 */
export function initStorage({
    instanceIdHash,
    wipeStorage = false,
    name = DEFAULT_DB_NAME,
    nHashCharsForSubDirs = 0,
    storageInitTimeout = 1000,
    encryptStorage = false,
    secretForStorageKey
}: {
    instanceIdHash: SHA256IdHash<Instance>;
    wipeStorage: boolean;
    name: string;
    nHashCharsForSubDirs: number;
    storageInitTimeout: number;
    encryptStorage: boolean;
    secretForStorageKey: string | null;
}): Promise<void> {
    return new Promise((resolve, reject) => {
        if (nHashCharsForSubDirs > 0) {
            throw createError('SB-INIT4', {nHashCharsForSubDirs});
        }

        if (secretForStorageKey === null) {
            throw createError('SB-INIT6');
        }

        // This initStorage() call is a re-initialization of the instance: First close the old
        // database. SUCCESS NOT GUARANTEED: The function returns right away, but the actual
        // closing is done in a separate thread and waits until any remaining transactions finish.
        if (DB !== undefined) {
            DB.close();
            DB = undefined;
        }

        syncSetBaseDirOrName(name);

        DB_NAME = `${BASE_NAME}#${instanceIdHash}`;

        // https://developer.mozilla.org/en-US/docs/Web/API/IDBOpenDBRequest
        const request = indexedDB.open(DB_NAME, 1);

        // Special IDBOpenDBRequest event
        request.onblocked = () => reject(createError('SB-INIIT11', {dbName: name}));

        // Create the ObjectStores. If the event handler exits successfully, the success-handler
        // of the "open database" request will then be triggered.
        // See https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
        // Section "Creating or updating the version of the database"
        // Special IDBOpenDBRequest event
        request.onupgradeneeded = _event => {
            const db = request.result;

            // See https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/onerror
            db.onerror = () => reject(createError('SB-INIIT12"', {dbName: name}));
            db.onabort = () => reject(createError('SB-INIIT13', {dbName: name}));

            // "close" is fired only for unexpected events
            db.onclose = () => reject(createError('SB-INIIT14', {dbName: name}));

            db.onversionchange = _vc_event => {
                // Nothing here yet.
            };

            // Now store is available to be populated
            // Unused because the onsuccess handler is automatically called.
            // request.transaction.oncomplete = event => {};
            for (const type of STORAGE_TYPES) {
                if (!db.objectStoreNames.contains(type)) {
                    // We don't have keys (or structured data), nor indexes, so we do not need the
                    // IDBObjectStore object returned by the function. See
                    // https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/createObjectStore#Example
                    // const objectStore: IDBObjectStore =
                    db.createObjectStore(type);
                }
            }
        };

        // Standard IDBRequest event (inherited by IDBOpenDBRequest)
        request.onerror = () => reject(createError('SB-INIT10', request.error));

        // Standard IDBRequest event (inherited by IDBOpenDBRequest)
        request.onsuccess = () => {
            DB = request.result;

            // Firefox does not have indexedDB.databases implemented, so we must persist the
            // instanceIdHash in the SettingsStore. Reference
            // (https://bugzilla.mozilla.org/show_bug.cgi?id=934640)
            const wipePromise = wipeStorage ? wipeStorageFn() : Promise.resolve();
            wipePromise
                .then(() => {
                    initEncryption(secretForStorageKey, encryptStorage)
                        .then(() => {
                            // Firefox does not have this call implemented
                            // Reference (https://bugzilla.mozilla.org/show_bug.cgi?id=934640)
                            // We need to manually store each DB to be able to know which ones
                            // we have.
                            if (indexedDB.databases === undefined) {
                                persistInstanceIdHashToStore(instanceIdHash);
                            }
                            resolve();
                        })
                        .catch(reject);
                })
                .catch(reject);
        };

        // Start a race between resolve and reject (first one wins the Promise)
        setTimeout(() => {
            // This property can be null for certain requests, for example those returned from
            // IDBFactory.open unless an upgrade is needed.
            // https://developer.mozilla.org/en-US/docs/Web/API/IDBRequest
            if (request.transaction !== null) {
                request.transaction.abort();
            }

            reject(new Error(`Timeout after ${storageInitTimeout} ms`));
        }, storageInitTimeout);
    });
}

/**
 * Closes the IndexedDB once all running transactions have finished.
 */
export function closeStorage(): void {
    try {
        // throws error if the db instance is null
        const dbInstance = getDbInstance();
        dbInstance.close();
    } catch (_) {
        // ignored
    }
}

/**
 * Deletes the storage by the given instance name & email if it exists.
 * @param {string} instanceName
 * @param {string} email
 * @param {string} databaseName
 * @returns {Promise<void>}
 */
export async function deleteStorage(
    instanceName: string,
    email: string,
    databaseName: string = DEFAULT_DB_NAME
): Promise<void> {
    const storage = await doesStorageExist(instanceName, email, databaseName);

    if (!storage) {
        // if the storage does not exist, do nothing
        return;
    }

    const instanceIdHash = await calculateIdHashOfObj({
        $type$: 'Instance',
        name: instanceName,
        owner: await calculateIdHashOfObj({$type$: 'Person', email: email})
    });

    await new Promise<void>((resolve, reject) => {
        const dbName = `${databaseName}#${instanceIdHash}`;
        let dbInstance: null | IDBDatabase = null;

        try {
            // If it's the current instance
            if (dbName === getDbName()) {
                dbInstance = getDbInstance();
                closeInstance();
            }
        } catch (_ignore) {
            // ignore
        }

        if (dbInstance === null) {
            dbInstance = indexedDB.open(dbName).result;
        }

        // Give close() some time
        setTimeout(function innerDelIndexedDB() {
            const request = indexedDB.deleteDatabase(dbName);

            request.onerror = event => {
                reject(event);
            };

            request.onblocked = _event => {
                reject(new Error('Database deletion blocked'));
            };

            request.onsuccess = _event => {
                resolve();
            };
        }, 10);
    });
}

/**
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<string>} Resolves with a string. The promise is rejected if the file does
 * not exist.
 * @throws {Error} Throws an `Error` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export function readUTF8TextFile(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (filename === undefined) {
            // NOTE: throw synchronous errors (also prevents any further execution of the
            // function), reject() is used for ASYNCHRONOUS errors.
            throw createError('SB-READ1');
        }

        const transaction = getDbInstance().transaction(type);

        transaction.onerror = () =>
            reject(createError('SB-READ4', {err: transaction.error, filename, type}));

        const objectStore = transaction.objectStore(type);
        const request =
            getEncryptAllStorageFlag() || type === 'private'
                ? objectStore.get(encryptKey(filename))
                : objectStore.get(filename);

        request.onerror = () =>
            reject(createError('SB-READ5', {err: transaction.error, filename, type}));

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        // We should not have any "undefined" values for any key in the database.
        request.onsuccess = () => {
            try {
                if (request.result === undefined) {
                    return reject(
                        createError('SB-READ2', {name: 'FileNotFoundError', filename, type})
                    );
                }

                if (getEncryptAllStorageFlag() || type === 'private') {
                    const contents = decrypt(request.result);

                    if (!isString(contents)) {
                        return reject(createError('SB-RD-NOSTR', {filename}));
                    }

                    resolve(contents);
                } else {
                    // For a read task we can resolve from the request's success handler, no need to
                    // wait for the transaction's "oncomplete" handler.
                    resolve(request.result);
                }
            } catch (err) {
                reject(err);
            }
        };
    });
}

/**
 * Read *a section* of the given UTF-8 encoded file as string.
 * @static
 * @async
 * @param {string} filename
 * @param {number} offset - Where to start reading the UTF-8 encoded file. On this platform
 * this is a character offset, since strings are stored as-is in IndexedDB, and we don't have
 * access to their byte representation. If the offset is negative it is counted backwards from
 * the end of the file.
 * @param {number} length - How many characters to read (same as bytes assuming UTF-8 encoded
 * ASCII set characters) starting at the given offset (always forward).
 * @returns {Promise<string>} - Returns the given string section
 * @param {StorageDirTypes} [type='objects']
 * @throws {Error} Throws an `Error` if a parameter is missing
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function readASCIITextFileSection(
    filename: string,
    offset: number,
    length: number,
    type: StorageDirTypes = 'objects'
): Promise<string> {
    if (!isString(filename) || !isInteger(offset) || !isInteger(length)) {
        throw createError('SB-RASEC1', {filename, type, offset, length});
    }

    const contents = await readUTF8TextFile(filename, type);

    if (offset < 0) {
        if (-offset < length) {
            throw createError('SB-RASEC3', {filename, type, offset, length});
        }

        if (-offset > contents.length) {
            throw createError('SB-RASEC4', {filename, type, offset, length, size: contents.length});
        }
    } else if (offset + length > contents.length) {
        throw createError('SB-RASEC5', {filename, type, offset, length, size: contents.length});
    }

    return contents.substr(offset, length);
}

/**
 * **Note that existing files will not be overwritten!** That is because this function is
 * made for our special context, where all files are stored under their SHA-256 hash as name, so
 * overwriting a file would make no sense.
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new, exists).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given
 */
export function writeUTF8TextFile(
    contents: string,
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('SB-WRITE1');
        }

        if (filename === undefined) {
            throw createError('SB-WRITE2');
        }

        const transaction = getDbInstance().transaction(type, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = () => resolve(CREATION_STATUS.NEW);

        transaction.onerror = () => reject(createError('SB-WRITE', transaction.error));

        const objectStore = transaction.objectStore(type);

        // From (green box just ABOVE) https://w3c.github.io/IndexedDB/#dom-idbobjectstore-put
        //   "If put() is used, any existing record with the key will be replaced. If add() is
        //    used, and if a record with the key already exists the request will fail, with
        //    request’s error set to a "ConstraintError" DOMException.
        //    If successful, request’s result will be the record's key."
        const request =
            getEncryptAllStorageFlag() || type === 'private'
                ? objectStore.add(encrypt(contents), encryptKey(filename))
                : objectStore.add(contents, filename);

        // We report success from "oncomplete" of the transaction, but we can report failure
        // from the request event.
        request.onerror = event => {
            if ((request.error as DOMException).name === 'ConstraintError') {
                // Key already exists in the object store.
                event.preventDefault();
                event.stopPropagation();
                resolve(CREATION_STATUS.EXISTS);
            } else {
                reject(createError('SB-WRITE', request.error));
            }
        };

        // Unused, because writing is not final yet, only when the transaction is complete.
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
 * @static
 * @param {string} contents
 * @param {string} filename - Plain filename relative to STORAGE_DIR[type]
 * @param {('version-maps'|'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string (new).
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if
 * the 3rd parameter is not "reverse-maps" or "version-maps"
 */
export function writeUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('SB-WRITEM1');
        }

        if (filename === undefined) {
            throw createError('SB-WRITEM2');
        }

        if (type !== 'reverse-maps' && type !== 'version-maps') {
            throw createError('SB-WRITEM3', {type});
        }

        const transaction = getDbInstance().transaction(type, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = () => resolve(CREATION_STATUS.NEW);

        transaction.onerror = () => reject(createError('SB-WRITEM', transaction.error));

        const objectStore = transaction.objectStore(type);

        // From (green box just ABOVE) https://w3c.github.io/IndexedDB/#dom-idbobjectstore-put
        //   "If put() is used, any existing record with the key will be replaced. If add() is
        //    used, and if a record with the key already exists the request will fail, with
        //    request’s error set to a "ConstraintError" DOMException.
        //    If successful, request’s result will be the record's key."
        const request = objectStore.put(
            getEncryptAllStorageFlag() ? encrypt(contents) : contents,
            getEncryptAllStorageFlag() ? encryptKey(filename) : filename
        );

        // We report success from "oncomplete" of the transaction, but we can report failure
        // from the request event.
        request.onerror = _event => {
            reject(createError('SB-WRITEM', request.error));
        };

        // Unused, because writing is not final yet, only when the transaction is complete.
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
 * @param {('version-maps'|'reverse-maps')} type
 * @returns {Promise<FileCreationStatus>} A promise resolving with the enum-type
 * creation status string which always is "new" to be consistent with the writeUTF8TextFile()
 * method
 * @throws {Error} Throws an `Error` if no filename and/or no contents is given, or if the 3rd
 * parameter is not "reverse-maps" or "version-maps"
 */
export function appendUTF8SystemMapFile(
    contents: string,
    filename: string,
    type: 'version-maps' | 'reverse-maps'
): Promise<FileCreationStatus> {
    return new Promise((resolve, reject) => {
        if (contents === undefined) {
            throw createError('SB-APPEND1');
        }

        if (filename === undefined) {
            throw createError('SB-APPEND2');
        }

        if (type !== 'version-maps' && type !== 'reverse-maps') {
            throw createError('SB-APPEND3', {type});
        }

        // Transaction for a read followed by a write operation
        const transaction = getDbInstance().transaction(type, 'readwrite');

        transaction.onerror = () => reject(createError('SB-APPEND', transaction.error));

        let status: FileCreationStatus = CREATION_STATUS.EXISTS;

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = () => resolve(status);

        const objectStore = transaction.objectStore(type);

        // If "filename" does not exist:
        // See https://www.w3.org/TR/IndexedDB-2/#dom-idbobjectstore-get
        //   "This method produces the same result if a record with the given key doesn't exist
        //    as when a record exists, but has undefined as value."
        // We don't save "undefined" as object contents so for us undefined as result always
        // means "file not found".
        const readRequest = objectStore.get(
            getEncryptAllStorageFlag() ? encryptKey(filename) : filename
        );

        readRequest.onerror = () => reject(createError('SB-APPEND', readRequest.error));

        readRequest.onsuccess = () => {
            try {
                if (readRequest.result === undefined) {
                    status = CREATION_STATUS.NEW;
                }

                const prevContents =
                    readRequest.result === undefined
                        ? ''
                        : getEncryptAllStorageFlag()
                        ? (decrypt(readRequest.result) as string)
                        : (readRequest.result as string);

                const contentsRaw = prevContents + contents;

                // If the object does not exist (result === undefined) silently create it.
                // See https://developer.mozilla.org/en-US/docs/Web/API/IDBObjectStore/put
                //  "The put() method of the IDBObjectStore interface updates a given record in a
                //   database, or inserts a new record if the given item does not already exist."
                const writeRequest = objectStore.put(
                    // undefined: "File not found" - that's okay
                    getEncryptAllStorageFlag() ? encrypt(contentsRaw) : contentsRaw,
                    getEncryptAllStorageFlag() ? encryptKey(filename) : filename
                );

                writeRequest.onerror = _ev => reject(createError('SB-APPEND', writeRequest.error));
                // writeRequest.onsuccess is unused because success is reported from the transaction
            } catch (err) {
                reject(err);
            }
        };
    });
}

/**
 * This function supports the higher-level storage function that determines a stored files type.
 * By default, the first 100 bytes are interpreted as UTF-8 characters and returned, but starting
 * position as well as the number of bytes can be adjusted.
 * If the function reads less than `length` characters it just returns what it was able to get
 * without raising an exception. If the file was shorter so be it, in the context of our main use
 * case, which is to get the beginning of the microdata string of a ONE object in storage to
 * determine the type, this is not an error condition.
 * @static
 * @async
 * @param {string} filename
 * @param {number} [position=0]
 * @param {number} [length=100]
 * @returns {Promise<string>} Returns length characters of the contents of the given file.
 * @throws {Error} Throws an `Error` if no filename is given
 * @throws {Error} Throws an Error whose name property is set to `FileNotFoundError` if the file
 * cannot be found
 */
export async function getNCharacters(
    filename: string,
    position: number = 0,
    length: number = 256
): Promise<string> {
    if (filename === undefined) {
        throw createError('SB-GETN1');
    }

    const value = await readUTF8TextFile(filename);

    // Force allocation of a new string: Otherwise the runtime may keep the entire potentially
    // large original string in memory.
    return substrForceMemCopy(value, position, length);
}

/**
 * @static
 * @param {string} filename
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<boolean>}
 * @throws {Error} Throws an `Error` if no filename is given
 */
export function exists(filename: string, type: StorageDirTypes = 'objects'): Promise<boolean> {
    return new Promise((resolve, reject) => {
        if (filename === undefined) {
            throw createError('SB-EXISTS');
        }

        const transaction = getDbInstance().transaction(type);

        transaction.onerror = () => reject(createError('SB-EXISTS1', transaction.error));

        const objectStore = transaction.objectStore(type);
        const request = objectStore.count(
            getEncryptAllStorageFlag() ? encryptKey(filename) : filename
        );

        request.onerror = () => reject(createError('SB-EXISTS1', request.error));

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = () => resolve(request.result !== 0);
    });
}

/**
 * @static
 * @returns {Promise<SHA256Hash[]>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllObjectHashes(): Promise<Array<SHA256Hash<HashTypes>>> {
    return new Promise((resolve, reject) => {
        const transaction = getDbInstance().transaction('objects');

        transaction.onerror = () => reject(createError('SB-LH', transaction.error));

        const objectStore = transaction.objectStore('objects');
        const request = objectStore.getAllKeys();

        request.onerror = () => reject(createError('SB-LH', request.error));

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = () => {
            try {
                resolve(
                    request.result.map(k =>
                        getEncryptAllStorageFlag() ? decryptKey(k as ArrayBuffer) : k
                    ) as Array<SHA256Hash<HashTypes>>
                );
            } catch (err) {
                reject(err);
            }
        };
    });
}

/**
 * @static
 * @returns {Promise<SHA256IdHash[]>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllIdHashes(): Promise<SHA256IdHash[]> {
    return new Promise((resolve, reject) => {
        const transaction = getDbInstance().transaction('version-maps');

        transaction.onerror = () => reject(createError('SB-LIH', transaction.error));

        const objectStore = transaction.objectStore('version-maps');
        const request = objectStore.getAllKeys();

        request.onerror = () => reject(createError('SB-LIH', request.error));

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = () => {
            try {
                resolve(
                    request.result.map(k =>
                        getEncryptAllStorageFlag() ? decryptKey(k as ArrayBuffer) : k
                    ) as SHA256IdHash[]
                );
            } catch (err) {
                reject(err);
            }
        };
    });
}

/**
 * @static
 * @returns {Promise<string[]>} Returns an array of all SHA-256 hashes representing objects
 * in storage.
 */
export function listAllReverseMapNames(): Promise<string[]> {
    return new Promise((resolve, reject) => {
        const transaction = getDbInstance().transaction('reverse-maps');

        transaction.onerror = () => reject(createError('SB-LM', transaction.error));

        const objectStore = transaction.objectStore('reverse-maps');
        const request = objectStore.getAllKeys();

        request.onerror = () => reject(createError('SB-LM', request.error));

        // For a read task we can resolve from the request's success handler, no need to wait
        // for the transaction's "oncomplete" handler.
        request.onsuccess = () => {
            try {
                resolve(
                    request.result.map(k =>
                        getEncryptAllStorageFlag() ? decryptKey(k as ArrayBuffer) : (k as string)
                    )
                );
            } catch (err) {
                reject(err);
            }
        };
    });
}

/**
 * Reads the first 100 characters of the given object and returns its type. If it is not a ONE
 * object it simply returns "BLOB".
 * @static
 * @async
 * @param {SHA256Hash} hash - Hash identifying a ONE object in storage
 * @returns {Promise<string|'BLOB'>} The type string of the given microdata object, or 'BLOB'
 * if the given string does not look like ONE object microdata
 */
export async function getFileType(hash: SHA256Hash<HashTypes>): Promise<string | 'BLOB'> {
    let firstChars;

    try {
        firstChars = await getNCharacters(hash);
    } catch (err) {
        if (err.code === 'SB-RD-NOSTR') {
            return 'BLOB';
        }

        throw err;
    }

    return getTypeFromMicrodata(firstChars);
}

/**
 * The string will be stored under the name resulting from calculation of a crypto-hash over the
 * string.
 *
 * This function is safe to be used in multistep asynchronous writing operations: It only
 * writes to files using their contents' SHA-256 as filename. That means even if, as part
 * of a parent function, we have a pattern of 1) read file, 2) process, 3) write file it is not
 * possible to lose anything.
 * @static
 * @async
 * @param {string} str - A UTF-8 string
 * @returns {Promise<FileCreation>} A promise with the result of the object creation.
 */
export async function storeUTF8Clob<T extends OneObjectTypes | CLOB = CLOB>(
    str: string
): Promise<FileCreation<T>> {
    if (str === undefined || str.length === 0) {
        throw createError('SB-STORE');
    }

    const hash = await createCryptoHash<T>(str);
    const status = await writeUTF8TextFile(str, hash);

    return {
        hash,
        status
    };
}

const INSTANCES_KEY_STORE = 'instances';

/**
 *
 * @returns {Array<SHA256IdHash<Instance>> | null}
 */
function retrieveInstanceIdHashesFromStore(): Array<SHA256IdHash<Instance>> {
    const content = localStorage.getItem(INSTANCES_KEY_STORE);

    if (content === null) {
        return [];
    }

    return JSON.parse(content);
}

/**
 * Persist the given instance id hash into the `localStorage` under the
 * {@link INSTANCES_STORE_KEY} key
 * @param {SHA256IdHash<Instance>} instanceIdHash
 */
function persistInstanceIdHashToStore(instanceIdHash: SHA256IdHash<Instance>): void {
    const instances = retrieveInstanceIdHashesFromStore();

    const foundInstance = instances.find(idHash => idHash === instanceIdHash);

    if (foundInstance === undefined) {
        instances.push(instanceIdHash);
        localStorage.setItem(INSTANCES_KEY_STORE, stringify(instances));
    }
}

/**
 * Checks if the given instanceIdHash exists or not in `localStorage` under the
 * {@link INSTANCES_KEY_STORE} key
 * @param {SHA256IdHash<Instance>} instanceIdHash
 * @returns {boolean}
 */
function isInstanceIdHashInStore(instanceIdHash: SHA256IdHash<Instance>): boolean {
    const instances = retrieveInstanceIdHashesFromStore();
    const foundInstance = instances.find(idHash => idHash === instanceIdHash);
    return foundInstance !== undefined;
}

/**
 * Checks if the instance exists or not.
 * @param {string} instanceName
 * @param {string} personEmail
 * @param {string} dbName - default is set to {@link DEFAULT_DB_NAME}
 * @returns {Promise<boolean>}
 */
export async function doesStorageExist(
    instanceName: string,
    personEmail: string,
    dbName: string = DEFAULT_DB_NAME
): Promise<boolean> {
    const instanceIdHash = await calculateIdHashOfObj({
        $type$: 'Instance',
        name: instanceName,
        owner: await calculateIdHashOfObj({$type$: 'Person', email: personEmail})
    });

    // Firefox does not have this call implemented, so we must check in `localStorage` for the DB
    // Reference (https://bugzilla.mozilla.org/show_bug.cgi?id=934640)
    if (indexedDB.databases === undefined) {
        return isInstanceIdHashInStore(instanceIdHash);
    }

    const presentIdHashes = (await indexedDB.databases()).reduce((result, db) => {
        if (db.name !== undefined) {
            result.push(db.name.replace(dbName + '#', '') as SHA256IdHash<Instance>);
        }

        return result;
    }, [] as Array<SHA256IdHash<Instance>>);

    const foundInstance = presentIdHashes.find(idHash => idHash === instanceIdHash);

    return foundInstance !== undefined;
}
