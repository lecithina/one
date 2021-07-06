/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
import type { HashTypes } from '../recipes';
import type { SimpleReadStream, SimpleWriteStream } from '../storage-base-common';
import type { SHA256Hash } from '../util/type-checks';
/**
 * Platform feature detection: This flag can is queried by chum-importers sendGetBlobRequest
 * function. When it exists and is true requests can are made for base64 streams when BLOBs are
 * requested. This flag is `true` on React Native and not set (i.e. undefined) on all other
 * platforms.
 * @static
 * @type {boolean|undefined}
 */
export declare const USE_BASE64: undefined;
export declare function createFileReadStream(hash: SHA256Hash<HashTypes>): SimpleReadStream<undefined>;
export declare function createFileReadStream(hash: SHA256Hash<HashTypes>, encoding: undefined): SimpleReadStream<undefined>;
export declare function createFileReadStream(hash: SHA256Hash<HashTypes>, encoding: 'base64'): SimpleReadStream<'base64'>;
export declare function createFileReadStream(hash: SHA256Hash<HashTypes>, encoding: 'utf8'): SimpleReadStream<'utf8'>;
export declare function createFileReadStream(hash: SHA256Hash<HashTypes>, encoding?: undefined | 'base64' | 'utf8'): SimpleReadStream;
export declare function createFileWriteStream(): SimpleWriteStream<undefined>;
export declare function createFileWriteStream(encoding: undefined): SimpleWriteStream<undefined>;
export declare function createFileWriteStream(encoding: 'base64'): SimpleWriteStream<'base64'>;
export declare function createFileWriteStream(encoding: 'utf8'): SimpleWriteStream<'utf8'>;
export declare function createFileWriteStream(encoding?: undefined | 'base64' | 'utf8'): SimpleWriteStream;
/**
 * **This method is available on node.js**
 *
 * This method stores streams in binary format. While this is a very low-level function it still
 * belongs here and not into low-level storage module. Direct access to (potentially large)
 * files is sometimes needed by apps, but the low-level storage module is for "internal use" and
 * should not be imported by apps.
 * @static
 * @type {undefined}
 */
export declare const storeNodeJSReadStream: undefined;
//# sourceMappingURL=storage-streams.d.ts.map