/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2020
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {closeInstance} from '../instance';
import {getDbInstance, getDbName} from './storage-base';

/**
 * @static
 * @async
 * @returns {Promise<void>}
 */
export function deleteDatabase(): Promise<void> {
    return new Promise((resolve, reject) => {
        closeInstance();

        let dbInstance: null | IDBDatabase = null;
        let dbName: null | string = null;

        try {
            // Throws error if null (no active instance)
            dbInstance = getDbInstance();
        } catch (_ignore) {
            // ignore
        }

        try {
            // Throws error if null (no active instance)
            dbName = getDbName();
        } catch (_ignore) {
            // ignore
        }

        if (dbInstance !== null) {
            dbInstance.close();
        }

        if (dbName === null) {
            return resolve();
        }

        // Give close() a little bit of time
        setTimeout(function innerDelIndexedDB() {
            if (dbName === null) {
                return;
            }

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
