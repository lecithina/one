/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
/**
 * A module with functions that perform runtime type checks. There are very simple checks such
 * as `isString()`, there also are complex checks.
 * @module
 */
/**
 * (Simulated) opaque type name alias for strings that are SHA-256 hashes _pointing to
 * concrete objects_.
 *
 * This type has a generic parameter: A member or a union of {@link OneObjectTypes} as well
 * as the virtual types {@link BLOB} and {@link CLOB}.
 *
 * This generic parameter is used by and passed through all major one.core functions' type
 * definitions. For example, after storing an object the hashes in the object creation
 * result object will be tagged with the typed of the object.
 * @global
 * @typedef {string} SHA256Hash
 */
export declare type SHA256Hash<T extends HashTypes = OneObjectTypes> = string & {
    _: 'SHA256Hash';
    type: T;
};
/**
 * (Simulated) opaque type name alias for strings that are SHA-256 hashes _pointing to ID
 * objects, i.e. to all past, present and future versions of a versioned object_.
 *
 * This type has a generic parameter: A member or a union of {@link OneObjectTypes} as well
 * as the virtual types {@link BLOB} and {@link CLOB}.
 * @global
 * @typedef {string} SHA256IdHash
 */
export declare type SHA256IdHash<T extends OneVersionedObjectTypes | OneIdObjectTypes = OneVersionedObjectTypes> = string & {
    _: 'SHA256IdHash';
    type: T;
};
import type { HashTypes, OneIdObjectTypes, OneObjectTypes, OneVersionedObjectTypes } from '../recipes';
import type { FileCreation } from '../storage';
import type { SimpleReadStream } from '../storage-base-common';
import type { OneEventSource, OneEventSourceConsumer } from './one-event-source';
/**
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isEncoding(thing: unknown): thing is undefined | 'base64' | 'utf8';
/**
 * ONE uses SHA-256 hashes in hexadecimal lowercase format to represent the contents of files.
 * This functions tests a given "thing" of any type if it is such a string.
 *
 * For the curious: Why a function?
 *
 * While one might simply test against a regular expression using myRegEx.test(thing) this
 * method has one more or less theoretical problem: If the thing is an object with a toString()
 * method that returns a matching string the test will return "true" even though the thing is an
 * object and not a string. For example,
 * ```javascript
 * /^s+$/.test( {toString: () => 'sss'} );
 * ```
 * will return true.
 * @static
 * @param {*} thing - An argument that can be of any type
 * @returns {boolean} True if the argument is a SHA-256 lowercase hexadecimal string, false if not
 */
export declare function isHash<T extends HashTypes>(thing: unknown): thing is SHA256Hash<T> | SHA256IdHash<T extends OneVersionedObjectTypes ? T : never>;
/**
 * The function returns the given value after making sure it is a SHA-256 hexadecimal string. It
 * throws an Error if this is not the case.
 * @static
 * @param {*} thing
 * @returns {SHA256Hash}
 * @throws {Error}
 */
export declare function ensureHash<T extends HashTypes>(thing: unknown): SHA256Hash<T>;
/**
 * The function returns the given value after making sure it is a SHA-256 hexadecimal string. It
 * throws an Error if this is not the case.
 * @static
 * @param {*} thing
 * @returns {SHA256Hash}
 * @throws {Error}
 */
export declare function ensureIdHash<T extends OneVersionedObjectTypes = any>(thing: unknown): SHA256IdHash<T>;
/**
 * Checks if a given object is a ONE.core {@link OneEventSourceConsumer} object by testing the
 * properties (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isEventSourceConsumer(thing: unknown): thing is OneEventSourceConsumer<unknown>;
/**
 * Checks if a given object is a ONE.core {@link OneEventSource} object by testing the properties
 * (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isEventSource(thing: unknown): thing is OneEventSource<unknown>;
/**
 * Checks if a given object is a ONE.core {@link SimpleReadStream} object by testing the
 * properties (duck typing).
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isSimpleReadStream(thing: unknown): thing is SimpleReadStream;
/**
 * Checks for {@link FileCreation} objects. They are used to return the result of saving BLOBs
 * and CLOBs to storage.
 * @static
 * @param {*} thing
 * @returns {boolean}
 */
export declare function isFileCreationResult(thing: unknown): thing is FileCreation<any>;
/**
 * @static
 * @param {*} thing - Data e.g. from a network connection expected to be of format SHA256Hash[]
 * @returns {SHA256Hash[]} Returns the data now confirmed to be of type Array of SHA256Hash
 * @throws {Error} Throws an Error when the given data is not an array of (only) SHA-256
 * hashes
 */
export declare function ensureArrayOfSHA256Hash(thing: unknown): Array<SHA256Hash<HashTypes>>;
//# sourceMappingURL=type-checks.d.ts.map