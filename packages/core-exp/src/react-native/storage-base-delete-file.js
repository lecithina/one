// @flow
'use strict';

 /**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author <a href="wisgicklma@gmail.com">Maximilian Wisgickl</a>
 * @copyright REFINIO GmbH 2017 and Maximilian Wisgickl 2017
 * @license https://opensource.org/licenses/MIT
 * Copyright (c) 2017 Michael Hasenstein and Maximilian Wisgickl
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * @version 0.0.1
 */

// Yes that module is not available, it's okay...
const RNFetchBlob = require('react-native-fetch-blob').default;

// WARNING: NO DIRECT IMPORT!!! We need to import the "exports" object in its entirety.
// We want STORAGE_DIR which is only set during runtime. During module import it is not yet set!
const SB = require('./storage-base');

/**
 * Interface to react-native-fetch-blob's method unlink()
 * {@link https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API#unlinkpathstringpromise}
 * This method removes an entry from storage. If the key does not exist nothing happens, no
 * error is thrown.
 *
 * <b>Note:</b> There will be no error if the file to be deleted does not exist to begin with.
 * In package react-native-fetch-blob (last checked: version 0.10.9) the Android code uses the Java
 * File classes `delete()` function which won't complain, and the iOS code contains an explicit
 * check to return silently without error if the file does not exist.
 *
 * @param {string} filename Plain filename without directory
 * @param {('objects'|'blobs'|'tmp'|'reverse-maps'|'version-maps')} [type='objects')]
 * @returns {Promise.<undefined>} A promise resolving with `undefined`
 * @throws {TypeError} Throws a `TypeError` if no filename is given
 */
module.exports.deleteFile = async function (
    filename: string,
    type: 'objects' | 'blobs' | 'tmp' | 'reverse-maps' | 'version-maps' = 'objects'
): Promise<void> {
    if (filename === undefined) {
        throw new TypeError('No filename given');
    }

    try {
        // The silly-looking "await" enables the try/catch for this promise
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
};
