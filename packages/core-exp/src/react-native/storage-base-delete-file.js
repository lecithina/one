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
// $FlowFixMe
const RNFetchBlob = require('react-native-fetch-blob').default;

// WARNING: NO DIRECT IMPORT!!!
// We want STORAGE_DIR which is only set during runtime. During module import it is not yet set!
const SB = require('./storage-base');

/**
 * Interface to react-native-fetch-blob's method unlink()
 * {@link https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API#unlinkpathstringpromise}
 * This method removes an entry from storage. If the key does not exist nothing happens, no
 * error is thrown.
 * @param {string} filename Plain file name without directory
 * @returns {Promise.<undefined>} A promise resolving with `undefined`
 */
module.exports.deleteFile = async function (filename: string): Promise<void> {
    if (filename === undefined) {
        throw new TypeError('No file name given');
    }

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await RNFetchBlob.fs.unlink(SB.STORAGE_DIR + filename, 'utf8');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }
};
