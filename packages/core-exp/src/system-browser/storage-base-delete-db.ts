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
import {getDbInstance} from './storage-base';

/**
 * @static
 * @async
 * @param {string} name
 * @returns {Promise<void>}
 */
export function deleteDatabase(name: string = 'OneDB'): Promise<void> {
    return new Promise((resolve, reject) => {
        closeInstance();

        let database = null;

        try {
            database = getDbInstance();
        } catch (ignore) {
            // ignore
        }

        // After tests the database still is open and must be closed. Before tests the value
        // is "null".
        if (database !== null) {
            database.close();
        }

        const request = indexedDB.deleteDatabase(name);

        request.onerror = event => {
            reject(event);
        };

        request.onblocked = event => {
            reject(event);
        };

        request.onsuccess = _event => {
            resolve();
        };
    });
}
