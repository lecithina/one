/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
/**
 * Helper functions for (ONE) objects. Most of them are only useful for ONE objects, except for
 * `createReadonlyTrackingObj()` which works for any Javascript object.
 * @module
 */
import type { OneVersionedObjectInterfaces } from '@OneObjectInterfaces';
import type { OneIdObjectTypes, OneObjectTypes, OneVersionedObjectTypes } from '../recipes';
import type { SHA256Hash, SHA256IdHash } from './type-checks';
/**
 * The generic type "Object" was deprecated, but having a simple word is much more readable than
 * the complex syntax that is supposed to be used instead. That is why we create our own
 * alias name.
 * @private
 * @typedef {object} AnyObject
 */
export declare type AnyObject = Record<string, any>;
/**
 * A string constant containing the string any ONE microdata object would start with.
 * @static
 * @type {'<span itemscope itemtype="//refin.io/'}
 */
export declare const MICRODATA_START = "<span itemscope itemtype=\"//refin.io/";
/**
 * ID objects have an attribute data-id-object="true" in their outer span tag. This replaces
 * the beginning of the outer span tag to make ONE ID object microdata from mere ONE object
 * data. The purpose of the (never written, purely virtual!) attribute is to make ID objects
 * and ID hashes different from the hash of an ordinary ONE object that happens to have only
 * the properties that also are ID properties, so that no (concrete) ONE object's SHA-256 is
 * the same as its ID hash.
 *
 * Normal object:
 *
 *   `<span itemScope itemType="//refin.io/MyType">...</span>`
 *
 * ID object (purely virtual):
 *
 *   `<span data-id-object="true" itemScope itemType="//refin.io/MyType">...</span>`
 *
 * @static
 * @type {'data-id-object="true"'}
 */
export declare const ID_OBJECT_ATTR = "data-id-object=\"true\"";
/**
 * A string constant containing the string any ONE microdata object would start with.
 * @static
 * @type {'<span itemscope itemtype="//refin.io/'}
 */
export declare const ID_OBJ_MICRODATA_START: string;
/**
 * Given a ONE object in JS object notation, this function converts the object to microdata
 * format and then calculates and returns the crypto-hash over that string.
 * @static
 * @async
 * @param {OneObjectTypes} obj - A ONE object in Javascript object format (if it was microdata
 * format one could calculate the hash directly).
 * @returns {Promise<SHA256Hash>} Returns a promise that resolves with the SHA-256 hash
 */
export declare function calculateHashOfObj<T extends OneObjectTypes>(obj: T): Promise<SHA256Hash<T>>;
/**
 * This function takes a ONE object in Javascript object representation, converts it into an
 * ID object (i.e. it only has fields defined as "ID fields in object-recipes.js for the given
 * type of ONE object), converts that into a microdata string, and then calculates the
 * crypto-hash of that string.
 * @static
 * @async
 * @param {(OneVersionedObjectTypes|OneIdObjectTypes)} obj - A versioned ONE object or an ID
 * object for such an object
 * @returns {Promise<SHA256IdHash>} ID hash of the given versioned ONE object
 */
export declare function calculateIdHashOfObj<T extends OneVersionedObjectTypes | OneIdObjectTypes>(obj: T): Promise<SHA256IdHash<OneVersionedObjectInterfaces[T['$type$']]>>;
/**
 * This function extracts the ONE object type name string from the "itemtype" attribute of the
 * span tag surrounding ONE object data in its microdata HTML string representation.
 * The function does <i>not</i> check if the type has a known recipe in the current runtime! That
 * is why the return type only is `string` and not the much stronger `OneObjectTypeNames`.
 * @static
 * @param {string} microdata - A ONE microdata object, or the part of it at the beginning. Only
 * the full opening <span> tag up to and including its ">" closing character are needed and used.
 * @returns {(string|'BLOB')} The type string of the given microdata object, the type string
 * plus " [ID]" if it is an ID object, or 'BLOB' if the given string does not look like ONE
 * object microdata
 */
export declare function getTypeFromMicrodata(microdata: string): string | 'BLOB';
/**
 * Creates a read-only object tracking the top-level properties of another object. The use case
 * is if you need an object that is read-write in one context but read-only in another. This is
 * not possible, but we can create an object with no setters and with getters that deliver the
 * values of the respective property of the original object, as a real-time and read-only copy
 * of the object.
 * @static
 * @param {object} obj - An object whose top-level enumerable properties will be made available
 * through a new read-only object
 * @param {boolean} [includeMutableReferences=false] - Only the basic types `number`, `boolean` and
 * `string` can be tracked read-only, because objects are reference values. By default we leave
 * them out of the tracking object because we cannot guarantee the read-only status.
 * @returns {object} A read-only object whose top-level properties track the values of the
 * top-level properties of the given object
 */
export declare function createReadonlyTrackingObj<T extends AnyObject>(obj: Readonly<T>, includeMutableReferences?: boolean): Readonly<T>;
//# sourceMappingURL=object.d.ts.map