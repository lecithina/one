// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from '../object-recipes';
// import type {FileCreationResult} from '../storage';
import type {SimpleReadStream, SimpleWriteStream} from '../storage-base-common';

const RNFetchBlob = require('react-native-fetch-blob').default;

const MessageBus = require('../message-bus.js').create('react-native/storage-raw-files');
// const StorageBaseCommon = require('../storage-base-common.js');
const StorageBase = require('./storage-base.js');
// const StorageBaseDeleteFile = require('./storage-base-delete-file.js');

/**
 * <b>Note:</b> RNFB streams don't have any flow control: Once started, a new chunk of the given
 * buffer size is read every given number of milliseconds. It only stops if there is an error or
 * when the file is completely read.
 * @param {SHA256Hash} hash Hash (and filename) of a ONE object, CLOB or BLOB
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleReadStream} Returns a system-dependent readable stream.
 */
module.exports.createFileReadStream = function (
    hash: SHA256Hash,
    encoding?: 'base64'
): SimpleReadStream {
    // https://github.com/wkh237/react-native-fetch-blob/wiki/File-System-Access-API
    // RNFetchBlobReadStream
    const stream = RNFetchBlob.fs.readStream(
        StorageBase.STORAGE_DIR.objects + '/' + hash,
        'base64',
        // Fixed reading rate formula: BufferSize * (1000 / milliseconds)
        // 256 kB * (1000/200) = 1,280 kB/s = 1,25 MB/s
        262144,  // 256 kByte chunks
        200  // Read chunk size data every ... milliseconds
    );

    const API: SimpleReadStream = (Object.create(
        null,
        {
            // Flow issue https://github.com/facebook/flow/issues/4742 (":Object" is a workaround)
            ondata: ({
                enumerable: true,
                configurable: false,
                // The "listeners" array has 0 or 1 entry, we don't allow more
                get: () => stream.listeners('data')[0] || null,
                // This property needs a setter because having an event listener for the "data"
                // event triggers "flow mode" in node.js streams, which means the underlying
                // node.js ReadStream would send data but we don't have a callback to send the
                // data to. That is why a setting of "null" also pauses the stream.
                set: (fn: null | (data: string | Array<number>) => void) => {
                    if (typeof fn === 'function') {
                        // Remove any existing listeners: The higher-level context of how we
                        // advertise "ondata" requires that there can only be one function, or null.
                        stream.onData(fn);
                        // Give the caller time to also attach error and finish event handlers
                        // (if they don't... well, it's their own fault).
                        // I think this is actually not necessary because stream.open() calls a
                        // native method from Javascript, and that method sends the data back to
                        // Javascript by emitting an event - surely this won't happen in the current
                        // Javascript "tick". However, taking this extra precaution doesn't hurt.
                        setImmediate(stream.open);
                    } else {
                        stream.onData(null);
                    }
                }
            }: Object),
            onerror: {
                enumerable: true,
                configurable: false,
                writable: true,
                value: null
            },
            onfinished: {
                enumerable: true,
                configurable: false,
                writable: true,
                value: null
            },
            pause: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'pause() called - not implemented in RNFB');
                }
            },
            resume: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'resume() called - not implemented in RNFB');
                }
            },
            close: {
                enumerable: true,
                configurable: false,
                writable: false,
                value: () => {
                    MessageBus.send('alert', 'close() called - not implemented in RNFB');
                }
            }
        }
    ): any);  // Flow does not understand Object.create()'s return type

    stream.onError = (err: Error) => {
        if (API.onerror) {
            err.stack += (new Error()).stack;
            API.onerror(err);
        }
    };

    stream.onEnd = () => {
        if (API.onfinished) {
            API.onfinished();
        }
    };

    return API;
};

/**
 * @param {'base64'} [encoding] 'base64' or undefined for binary (buffer based)
 * @returns {SimpleWriteStream} Returns a simple platform-independent writable stream.
 */
module.exports.createFileWriteStream = function (encoding?: 'base64'): SimpleWriteStream {
    throw new Error('TODO');
};
