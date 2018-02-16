// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * WARNING: NO DIRECT IMPORT!!!
 * During module import the values we want are not yet set. That's why we import an object -
 * its properties can be changed by the exporting module during runtime.
 * @type {{database:IDBDatabase,name:string}}
 */
const DB = require('./storage-base.js').db;

/**
 * This method removes an entry from the IndexedDB database. If the key does not exist nothing
 * happens, no error is thrown.
 *
 * <b>Note:</b> There will be no error if the file to be deleted does not exist to begin with.
 *
 * @param {string} filename The key to be deleted from the database
 * @param {('objects'|'blobs'|'tmp'|'reverse-maps'|'version-maps')} [type='objects')]
 * @returns {Promise.<undefined>} Returns a promise that resolves with `undefined`.
 * @throws {TypeError} Throws a `TypeError` if no filename is given of the IndexedDB database
 * has not yet been initialized
 */
module.exports.deleteFile = function (
    filename: string,
    type: 'objects' | 'blobs' | 'tmp' | 'reverse-maps' | 'version-maps' = 'objects'
): Promise<void> {
    return new Promise((resolve, reject): void => {
        // Errors created inside the promise because this could legitimately happen in production.
        // NOTE: throw synchronous errors (also prevents any further execution of the function),
        // reject() is used for ASYNCHRONOUS errors.
        if (filename === undefined) {
            throw new TypeError('No filename given');
        }

        if (!DB.database || !DB.name) {
            throw new Error('IndexedDB database has not been initialized');
        }

        const transaction: IDBTransaction = DB.database.transaction(DB.name, 'readwrite');

        // Note: IndexedDB transactions are not safe, i.e. when we get this event the contents
        // may not be on the disk yet. At this point the browser told the OS to write the data
        // but there is no guarantee it actually happened.
        transaction.oncomplete = (): void => {
            resolve();
        };

        const objectStore: IDBObjectStore = transaction.objectStore(DB.name);

        // According to https://stackoverflow.com/a/14636293/544779 there will be no error if
        // the key does not exist - which is what we want.
        const request: IDBRequest = objectStore.delete(filename);

        request.onerror = (): void => {
            reject(request.error);
        };

        // Unused, because the delete is not final yet, only when the transaction is complete.
        // request.onsuccess = event => {};
    });
};
