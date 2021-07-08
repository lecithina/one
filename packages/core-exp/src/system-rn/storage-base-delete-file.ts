/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/* eslint-disable @typescript-eslint/no-unsafe-call */

/**
 * @private
 * @module
 */

// @ts-ignore
import {default as RNFetchBlob} from 'react-native-fetch-blob';

import {createError} from '../errors';
import type {StorageDirTypes} from '../storage-base-common';
import {getStorageDirForFileType} from './storage-base';

const {exists: fileExists, unlink} = RNFetchBlob.fs;

/**
 * Interface to react-native-fetch-blob's method unlink()
 * {@link https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API#unlinkpathstringpromise} This method removes an entry from storage. If the key does not exist nothing happens, no error is thrown.
 *
 * **Note:** There will be no error if the file to be deleted does not exist to begin with.
 * In package react-native-fetch-blob (last checked: version 0.10.9) the Android code uses the Java
 * File classes `delete()` function which won't complain, and the iOS code contains an explicit
 * check to return silently without error if the file does not exist.
 * @static
 * @async
 * @param {string} filename - Plain filename without directory
 * @param {StorageDirTypes} [type='objects']
 * @returns {Promise<undefined>} A promise resolving with `undefined`
 * @throws {Error} Throws an `Error` if no filename is given
 */
export async function deleteFile(
    filename: string,
    type: StorageDirTypes = 'objects'
): Promise<void> {
    if (filename === undefined) {
        throw createError('SBD-DEL1', {type});
    }

    const file = getStorageDirForFileType(type) + '/' + filename;

    try {
        return await unlink(file);
    } catch (err) {
        const exists: boolean = await fileExists(file);

        // Ignore errors if the file does not exist.
        if (exists) {
            throw err;
        }
    }
}
