// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import type {StorageDirTypes} from '../storage-base-common';

// Yes that module is not available, it's okay...
import {default as RNFetchBlob} from 'react-native-fetch-blob';

// WARNING: NO DIRECT IMPORT!!! We need to import the "exports" object in its entirety.
// We want STORAGE_DIR which is only set during runtime. During module import it is not yet set!
import * as SB from './storage-base.js';

/**
 * Interface to react-native-fetch-blob's method unlink()
 * {@link https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API#unlinkpathstringpromise} This method removes an entry from storage. If the key does not exist nothing happens, no error is thrown.
 *
 * **Note:** There will be no error if the file to be deleted does not exist to begin with.
 * In package react-native-fetch-blob (last checked: version 0.10.9) the Android code uses the Java
 * File classes `delete()` function which won't complain, and the iOS code contains an explicit
 * check to return silently without error if the file does not exist.
 * @static
 * @param {string} filename Plain filename without directory
 * @param {StorageDirTypes} [type='objects')]
 * @returns {Promise<undefined>} A promise resolving with `undefined`
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
export async function deleteFile (
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<void> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    try {
        // The "await" enables the try/catch for this promise.
        return await RNFetchBlob.fs.unlink(SB.STORAGE_DIR[type] + '/' + filename);
    } catch (err) {
        const exists: boolean = await RNFetchBlob.fs.exists(
            SB.STORAGE_DIR[type] + '/' + filename
        );

        // Ignore errors if the file does not exist.
        if (exists) {
            err.stack += (new Error()).stack;
            throw err;
        }
    }
}
