/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
/**
 * @module
 */
/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link util/object-find-links.module:ts.findLinkedHashesInObject|`findLinkedHashesInObject`},
 * the
 * Chum-sync modules
 * using this type list only those links that had to be transferred from the remote instance.
 *
 * **Note** that if a hash is referenced more than once it will also be included in the array
 * for its type more than once. We decided not to filter duplicates because that would mean
 * hiding information (how many links to the same hash there are).
 * @global
 * @typedef {object} LinkedObjectsHashList
 * @property {Array<SHA256Hash<OneObjectTypeNames>>} references - Array of SHA-256 hashes collected
 * from {@link Reference} objects
 * @property {Array<SHA256IdHash<OneVersionedObjectTypeNames>>} idReferences - Array of SHA-256
 * hashes collected from ID hash links
 * @property {Array<SHA256Hash<'BLOB'>>} blobs - Array of SHA-256 hashes of binary files collected
 * from hash links to BLOB files
 * @property {Array<SHA256Hash<'CLOB'>>} clobs - Array of SHA-256 hashes of UTF-8 text files
 * collected from hash links to CLOB files
 */
export interface LinkedObjectsHashList {
    references: SHA256Hash[];
    idReferences: SHA256IdHash[];
    blobs: Array<SHA256Hash<BLOB>>;
    clobs: Array<SHA256Hash<CLOB>>;
}
/**
 * This type is for an object that lists the collected links of one or more ONE objects,
 * separated into ONE object references (versioned, unversioned or ID-references) and BLOB or
 * CLOB links (only a hash, links to files that are not ONE microdata objects).
 *
 * The way this type is used the lists may include all or only a subset of the links found in a ONE
 * object. All links are present in the lists returned by
 * {@link util/object-find-links.module:ts.findLinkedHashesInObject|`findLinkedHashesInObject`},
 * the
 * Chum-sync modules
 * using this type list only those links that had to be transferred from the remote instance.
 *
 * **Note** that if a hash is referenced more than once it will also be included in the array
 * for its type more than once. We decided not to filter duplicates because that would mean
 * hiding information (how many links to the same hash there are).
 * @global
 * @typedef {object} LinkedObjectsHashAndItempropList
 * @property {Array<{itemprop:string,hash:SHA256Hash}>} references
 * @property {Array<{itemprop:string,hash:SHA256IdHash}>} idReferences
 * @property {Array<{itemprop:string,hash:SHA256Hash<'BLOB'>}>} blobs
 * @property {Array<{itemprop:string,hash:SHA256Hash<'CLOB'>}>} clobs
 */
export interface LinkedObjectsHashAndItempropList {
    references: Array<{
        itemprop: string;
        hash: SHA256Hash;
    }>;
    idReferences: Array<{
        itemprop: string;
        hash: SHA256IdHash;
    }>;
    blobs: Array<{
        itemprop: string;
        hash: SHA256Hash<BLOB>;
    }>;
    clobs: Array<{
        itemprop: string;
        hash: SHA256Hash<CLOB>;
    }>;
}
import type { BLOB, CLOB, OneObjectTypes } from '../recipes';
import type { SHA256Hash, SHA256IdHash } from './type-checks';
/**
 * Given a ONE object find all ONE Reference objects pointing to versioned or unversioned
 * ONE objects, to ID objects (all versions of a versioned object), or to CLOB/BLOB files. The
 * object is traversed using the order of the array of rules of the {@link Recipe|Recipe},
 * i.e. it is deterministic and independent of things like insertion order of the properties,
 * which is usually used when iterating over a Javascript object.
 * @static
 * @param {OneObjectTypes} obj - A ONE object
 * @returns {LinkedObjectsHashList} An object pointing to arrays of SHA-256 hashes for all
 * references, ID references, and all CLOB and BLOB links found in the object
 */
export declare function findLinkedHashesInObject(obj: Readonly<OneObjectTypes>): LinkedObjectsHashList;
/**
 * Given a ONE object find all ONE Reference objects pointing to versioned or unversioned
 * ONE objects, to ID objects (all versions of a versioned object), or to CLOB/BLOB files. The
 * object is traversed using the order of the array of rules of the {@link Recipe|Recipe},
 * i.e. it is deterministic and independent of things like insertion order of the properties,
 * which is usually used when iterating over a Javascript object.
 * @static
 * @param {OneObjectTypes} obj - A ONE object
 * @returns {LinkedObjectsHashList} An object pointing to arrays of SHA-256 hashes for all
 * references, ID references, and all CLOB and BLOB links found in the object
 */
export declare function findLinkedHashesAndItempropsInObject(obj: Readonly<OneObjectTypes>): LinkedObjectsHashAndItempropList;
//# sourceMappingURL=object-find-links.d.ts.map