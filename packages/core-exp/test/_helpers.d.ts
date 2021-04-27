import type { Instance, Module, OneObjectTypeNames } from '../lib/recipes';
import type { VersionedObjectResult } from '../lib/storage';
import type { AnyObject } from '../lib/util/object';
import type { SHA256Hash } from '../lib/util/type-checks';
/**
 * @param {string} name
 * @param {string} code
 * @returns {Promise<VersionedObjectResult<Module>>}
 */
export declare function createCodeModule(name: string, code: string): Promise<VersionedObjectResult<Module>>;
export interface StorageHelpersInitOpts {
    email?: string;
    secret?: string | null;
    secretEncryptionKey?: string;
    publicEncryptionKey?: string;
    secretSignKey?: string;
    publicSignKey?: string;
    name?: string;
    dbKey?: string;
    addTypes?: boolean;
    deleteDb?: boolean;
    encryptStorage?: boolean;
    initiallyEnabledReverseMapTypes?: Array<[OneObjectTypeNames, null | Set<string>]>;
}
/**
 * @returns {Promise<void>}
 */
export declare function deleteTestDB(): Promise<void>;
/**
 * @param {object} [options={}]
 * @param {string} [options.email]
 * @param {string|null} [options.secret]
 * @param {string} [options.name]
 * @param {string} [options.dbKey]
 * @param {boolean} [options.addTypes=true]
 * @param {boolean} [options.deleteDb=true]
 * @param {boolean} [options.encryptStorage=false]
 * @param {Array} [options.initiallyEnabledReverseMapTypes]
 * @param {string|undefined} options.publicEncryptionKey
 * @param {string|undefined} options.publicSignKey
 * @returns {Promise<Instance>}
 */
export declare function init({ email, secret, secretEncryptionKey, publicEncryptionKey, secretSignKey, publicSignKey, name, dbKey, addTypes, deleteDb, encryptStorage, initiallyEnabledReverseMapTypes }?: StorageHelpersInitOpts): Promise<Instance>;
/**
 * @param {string} type
 * @returns {Promise<SHA256Hash[]>}
 */
export declare function getAllFileHashesOfType(type: string): Promise<SHA256Hash[]>;
/**
 * Converts a raw byte count number to an easily human readable string.
 * Thanks to {@link https://stackoverflow.com/a/20732091/544779}
 * @param {number} size
 * @returns {string}
 */
export declare function humanReadablyByteCount(size: number): string;
/**
 * Convert an object one level deep and with numeric values to a string for debugging output
 * with human readable numbers.
 * @param {AnyObject} obj
 * @returns {string}
 */
export declare function objWithNumberValuesToReadableStr(obj: AnyObject): string;
//# sourceMappingURL=_helpers.d.ts.map