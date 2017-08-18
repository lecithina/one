// @flow
'use strict';

/**
 * This module provides functions that let a caller check if a person identified by the SHA-256
 * of the Person hash has access to a ONE object.
 *
 * Access checks are only necessary for network access - i.e. for Chum exchanges. Locally the
 * owner of the instance has full access, they control the device and the storage anyway. That
 * means this module is specifically made for Chum exchanges between instances.
 *
 * Access checks have multiple parts, of which this module only does one - a check against the
 * given Person hash. Authentication has to happen elsewhere, when a Person hash gets here that
 * step is presumed to have succeeded, otherwise there would be no point calling this module.
 *
 * There are three functions, and they are used in that sequence during a Chum exchange:
 *
 * 1. `findAccessibleObjHashes` finds all <i>versioned</i> ONE objects that a given Person hash has
 * access to. Unversioned objects, CLOBs and BLOBs don't have any direct access rights
 * associated with them, they gain them from the versioned objects that link to them (by SHA-256)
 *
 * 2. `hasAccess` returns true or false to verify that a given Person hash has the right to
 *    access a given object (both identified by concrete non-ID hashes)
 *
 * 3. `hasPathAccess` returns true or false to verify that a given Person hash has the right to
 *    access a given unversioned object, CLOB or BLOB because access is granted through a
 *    versioned object higher up in the tree of linked objects, given by a concrete path through
 *    the tree (we won't bother to go look for a possible path here)
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    AccessObj,
    OneObjectTypes,
    RecipeRuleObj,
    SHA256Hash,
    UnversionedReferenceObj
} from './object-recipes';
import type {VersionedObjectResult} from './storage';
import type {ReverseMapUpdateFn} from './reverse-map-updater';

const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const ReverseMapQuery = require('./reverse-map-query.js');
const ReverseMapUpdater = require('./reverse-map-updater.js');
// const ObjectHelpers = require('./object-helpers.js');
const ObjectRecipes = require('./object-recipes.js');

/**
 * This caches the set of all Grant objects (i.e. their hashes) referencing a concrete (non-ID)
 * Person object (hash).
 *
 * Written and used by hasAccess(), updated by reverse-map updates from storage-versioned-object
 * when writing automatic reverse indexes when a (versioned) object that was stored contained
 * Reference objects.
 *
 * We will have very few different Person identities to check access for, so the cache will remain
 * very small. On the other hand, we will have to do a lot of access checks. This makes it very
 * appealing to cache the search for the Grant object for a given Person hash, which not only
 * requires I/O but also requires us to find the ID-hash for the given Person hash, which may be
 * yet another I/O operation.
 *
 * The kind of ReverseMap that is cached: "Person => Grant". There can be more than one Grant
 * object referencing any one concrete Person object, so it is a 1:n map.
 *
 * Key: Person hash
 * Value: Set of Grant hashes
 *
 * @private
 * @type {Map.<SHA256Hash, Set.<SHA256Hash>>}
 */
const personAndGrantCache: Map<SHA256Hash, Set<SHA256Hash>> = new Map();

/**
 * Returns a function that when given a new key and value updates the personGrantCache. We put
 * the reference to "personAndGrantCache" into the closure even though it is available in the
 * module-scope. This is done to minimize the size of the closure, otherwise it would be the
 * whole module.
 * @private
 * @param {Map.<SHA256Hash, Set.<SHA256Hash>>} cache
 * @returns {function(SHA256Hash, SHA256Hash, SHA256Hash):void} A function for onReverseUpdate
 */
const createCacheUpdateFn = function (cache: Map<SHA256Hash, Set<SHA256Hash>>): ReverseMapUpdateFn {
    return (reverseMapHash: SHA256Hash, newKey: SHA256Hash, newValue: SHA256Hash): void => {
        // We ignore the hash of the "Person => Grant" reverse-map, we look at the concrete Person
        // hash immediately: "newKey" is a concrete Person hash, "newValue" a Grant object hash
        const entry: ?Set<SHA256Hash> = cache.get(newKey);

        // Note: We could create a new Set for any thus far not encountered Person hash if we
        // assume there will be enough cases that it will eventually be useful. For now, only
        // act if we already encountered this Person hash in an access-lookup.

        if (entry instanceof Set) {
            cache.set(newKey, entry.add(newValue));
        }
    };
};

/**
 * This internal helper function takes an ID Person hash and returns the hashes of the Grant
 * objects for that person.
 * @private
 * @param {SHA256Hash} personIdHash
 * @returns {Promise.<Set.<SHA256Hash>>} Hashes of Grant objects.
 */
const findGrantObjHashes = async function (personIdHash: SHA256Hash): Promise<Set<SHA256Hash>> {
    if (personIdHash === undefined) {
        throw new TypeError('"personIdHash" parameter is undefined');
    }

    // TODO: When Grant objects are extended to include conditions/limitations, filter out Grant
    //       objects whose conditions are not met.

    // Cached values for personIdHash and grantMapHash are used when we already have an entry in
    // the cache but the list of Grant hashes is obsolete.
    const cachedHashes: ?Set<SHA256Hash> = personAndGrantCache.get(personIdHash);

    if (cachedHashes instanceof Set) {
        return cachedHashes;
    }

    // Reverse maps (up the tree) are internal objects stored for the target object of a Reference
    // object link, for all its versions (i.e. by ID hash, not by a concrete hash), using the
    // microdata of the empty(!) map to get the SHA-256 hash of the map. The ID hash of the
    // object they belong to must be included or they would all be the exact same microdata and
    // SHA-256.
    const personGrantReverseMapHash: SHA256Hash = ReverseMapUpdater.calculateReverseMapHash(
        personIdHash, 'Grant'
    );

    // Load the 1:n ReverseMap object with key/value pairs where the keys are hashes of instances
    // of the Person identified by the ID hash. The respective values point to all Grant objects
    // referencing that (concrete) person.
    let personToGrantMap: Map<SHA256Hash, SHA256Hash[]>;

    try {
        personToGrantMap = await ReverseMapQuery.allEntries(
            personGrantReverseMapHash
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const grantHashesForPerson: Set<SHA256Hash> = new Set(
        Array.from(personToGrantMap.values())
        .reduce((prev: SHA256Hash[], curr: SHA256Hash[]): SHA256Hash[] => prev.concat(curr))
    );

    personAndGrantCache.set(personIdHash, grantHashesForPerson);

    // We keep this cached forever so we need a way to update the cache in case the Person gets
    // more Grants.
    ReverseMapUpdater.onReverseMapUpdate(
        personGrantReverseMapHash,
        // Will be called with three arguments (reverse-map-hash, Person-hash, Grant-hash)
        createCacheUpdateFn(personAndGrantCache)
    );

    return grantHashesForPerson;
};

/**
 * This function uses the reverse index "Person => Grant" that maps a Person ID hash to all Grant
 * object hashes for that user - one for each Person object belonging to the given person ID hash.
 * @param {SHA256Hash} personIdHash The ID hash of a Person object
 * @return {Promise.<SHA256Hash[]>} A promise resolving with an array of SHA-256 hashes of
 * accessible objects
 */
module.exports.findAccessibleObjHashes = async function (
    personIdHash: SHA256Hash
): Promise<SHA256Hash[]> {
    let grantHashes: Set<SHA256Hash>;
    let latestAccessObjs: Array<VersionedObjectResult<AccessObj>>;

    // There are only asynchronous calls inside the try/catch. Okay - except for the array
    // operations that create the promises.
    try {
        // There is one unversioned Grant object for a given concrete Person object and type of
        // grant (limitations).
        grantHashes = await findGrantObjHashes(personIdHash);

        // For each Grant object:
        // - Find the hash (filename) for the Grant => Access ReverseMap
        // - Load the Grant => Access reverse 1:n map created and updated whenever the Grant object
        //   is referenced by an Access object.
        const accessHashesReferecingGrants: Array<Array<SHA256Hash>> = await Promise.all(
            Array.from(grantHashes).map(
                (grantHash: SHA256Hash): Promise<Array<SHA256Hash>> =>
                    ReverseMapQuery.allValues(
                        ReverseMapUpdater.calculateReverseMapHash(grantHash, 'Access')
                    )
            )
        );

        // Create a (flat) list of all Access objects from the access-(reverse-)maps from the Grant
        // objects.
        const accessObjs: AccessObj[] = await Promise.all(
            accessHashesReferecingGrants
            // Flatten: SHA256Hash[][] => SHA256Hash[]
            .reduce((prev, curr): SHA256Hash[] => prev.concat(curr))
            .map(
                (hash: SHA256Hash): Promise<AccessObj> =>
                    StorageUnversionedObjects.getObjectAsObjectWithType(hash, 'Access')
            )
        );

        // For each Access object
        // - Find the ID-hash
        // - Get the latest version of the Access object
        latestAccessObjs = await Promise.all(
            accessObjs.map(
                (obj: AccessObj): Promise<VersionedObjectResult<AccessObj>> =>
                    StorageVersionedObjects.getObjectByIdObj(obj)
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // We don't want the synchronous code in the try/catch that adds to the stack trace.

    return latestAccessObjs
    // It is not enough that we found an Access object, because since those are versioned a
    // newer version could have removed access by removing the reference to the Grant. We need
    // to test if any of the Grant objects of the Person are referenced by the latest Access
    // object version. We test each (latest) Access object against the list of all Grant object
    // hashes.
    .filter(
        ({obj}: {obj: AccessObj}): boolean => {
            if (Array.isArray(obj.grant)) {
                // Is any of the Grant hashes for the given person listed in the Grant
                // references of the latest Access object for the given object? If yes, access
                // is granted.
                return obj.grant.some(
                    (grantReference: UnversionedReferenceObj): boolean =>
                        grantHashes.has(grantReference.hash)
                );
            } else {
                // There are no references to Grant objects.
                return false;
            }
        }
    )
    // Return only the hash of the object that the Access object is for.
    // THESE ARE ALL SHA-256 HASHES THE GIVEN PERSON HAS ACCESS TO *RIGHT NOW*.
    .map(
        ({obj}: {obj: AccessObj}): SHA256Hash => {
            // Flow forces us to be verbose and specific, in pure Javascript this could be a
            // single line: obj.object.hash || obj.object.id
            if (obj.object.hash === undefined) {
                return obj.object.id;
            } else {
                return obj.object.hash;
            }
        }
    );
};

/**
 * A person identified by the hash of the Person object has access to the object identified
 * through its hash if there is a Grant object for the Person object (exactly one but it can
 * have different versions) that is listed in the most current version of the Access object for
 * the given object. If the optional type string and the ID hash of the object are not provided
 * we will get them - which requires actually loading the object.
 * @param {SHA256Hash} personIdHash Hash of a concrete (non-ID) "Person" object
 * @param {SHA256Hash} objHash Hash of a concrete (non-ID) object of any type.
 * @param {SHA256Hash} [objIdHash] The ID-hash of the object - only if that access-granting
 * object is a versioned object (then this parameter is mandatory)
 * @returns {Promise.<boolean>} True if the person has access, false otherwise.
 */
module.exports.hasAccess = async function (
    personIdHash: SHA256Hash,
    objHash: SHA256Hash,
    objIdHash?: SHA256Hash
): Promise<boolean> {
    // There is exactly one Grant object for a Person object. An Access object has to include a
    // reference to that Grant object to grant access.
    let grantHashes: Set<SHA256Hash>;

    let accessObjResult: VersionedObjectResult<AccessObj>;

    try {
        grantHashes = await findGrantObjHashes(personIdHash);

        accessObjResult = await StorageVersionedObjects.getObjectByIdObj({
            type: 'Access',
            object: {
                type: 'Reference',
                hash: objHash,
                id: (objIdHash: any)
            }
        });
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return false;
        } else {
            // A method to get a full stack trace from async. function calls
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    if (Array.isArray(accessObjResult.obj.grant)) {
        // Is any of the Grant hashes for the given person listed in the Grant-references of the
        // latest Access object for the given object? If yes, access is granted.
        return accessObjResult.obj.grant.some(
            (ref: UnversionedReferenceObj): boolean => grantHashes.has(ref.hash)
        );
    } else {
        // There are no references to Grant objects.
        return false;
    }
};

const hasAccess = module.exports.hasAccess;

/**
 * Checks all link-properties (incl. references) in the given object against the given hash. If
 * one of them has that same hash as value return true, if after looking at all link-properties
 * the hash is not found in the object return false.
 * @private
 * @param {OneObjectTypes} obj
 * @param {SHA256Hash} hash
 * @returns {boolean} True if the objects links to the given hash, false otherwise.
 */
const isHashLinkedByObject = function (obj: OneObjectTypes, hash: SHA256Hash): boolean {
    if (hash === undefined) {
        throw new TypeError('"hash" parameter is undefined');
    }

    // If there is _any_ rule for which there is a property in the object that is a link (hash,
    // ID-hash, CLOB or BLOB) that equals the given hash the link from the given object to the
    // object identified by the given hash can be confirmed to exist. All rules can be checked
    // independent of one another.

    return ObjectRecipes.getRecipeRules(obj.type).some((rule: RecipeRuleObj) => {
        if (obj[rule.itemprop] === undefined) {
            // No property for the given rule => quick exit
            return false;
        }

        if (rule.includedType instanceof Set) {
            // One or more included objects: Recursion
            // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
            return rule.multiple === true ?
                obj[rule.itemprop].some((o: OneObjectTypes) => isHashLinkedByObject(o, hash)) :
                isHashLinkedByObject(obj[rule.itemprop], hash);
        }

        // THE ONLY WAY TO RETURN TRUE: Finding 1) a link property and 2) with a matching hash
        if (
            // Using an explicit check to satisfy Flow, the variable is "boolean | undefined".
        rule.hashLink === true ||
        rule.idLink === true ||
        rule.clobLink === true ||
        rule.blobLink === true
        ) {
            return rule.multiple === true ?
                obj[rule.itemprop].some((h: SHA256Hash) => h === hash) :
                obj[rule.itemprop] === hash;
        }

        // The rule neither is a link nor has an included object that could still have one.
        return false;
    });
};

/**
 * A person identified by the hash to the Person object has access to the object identified
 * through its hash if there is a Grant object for the Person object (exactly one but it can
 * have different versions) that is listed in the most current version of the Access object for
 * the given object. If the optional type string and the ID hash of the object are not provided
 * we will get them - which requires actually loading the object.
 * @param {SHA256Hash} personIdHash ID hash of "Person" object
 * @param {SHA256Hash[]} path Array of hashes of concrete (non-ID) objects of any type. If there is
 * only a single hash in this array calling this function is equivalent to calling hasAccess().
 * @param {SHA256Hash} [objIdHash] The ID-hash of the top-level object (array position at index
 * 0) - only if that access-granting object is a versioned object (then this parameter is mandatory)
 * @returns {Promise.<boolean>} True if the person has access, false otherwise.
 */
module.exports.hasPathAccess = async function (
    personIdHash: SHA256Hash,
    path: SHA256Hash[],  // Element [0] is the parent object from which access rights are derived
    objIdHash?: SHA256Hash
): Promise<boolean> {
    // Access rights for the last element in path[] are derived from the first element - so that
    // is the only one that we need to check for rights based on Access and Grant objects.
    let hasRootElementAccess: boolean;

    try {
        hasRootElementAccess = await hasAccess(personIdHash, path[0], objIdHash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!hasRootElementAccess) {
        // We can stop right here since access rights derive from the root element
        return false;
    }

    if (path.length === 1) {
        // SPECIAL CASE: hasPathAccess() could be replaced by hasAccess()
        // Just a shortcut saving a microsecond because the Promise.all and its "await" and the
        // array iteration are skipped. The same result would be returned either way though.
        return hasRootElementAccess;
    }

    // If the parent object is accessible to the Person ID-hash check the given path from left to
    // right if each object in the path indeed contains a link to the next one.

    // OPTIMISTIC CHECKS: We expect the vast majority of requests, or even all of them, to
    // return true. Therefore we optimistically check all path elements at once (which has an
    // I/O cost, but in the "true" result case we need to check them all anyway).
    let pathElementExistence: boolean[];

    try {
        pathElementExistence = await Promise.all(
            path.map(
                (hash: SHA256Hash, index: number): Promise<boolean> | boolean => {
                    if (index < path.length - 1) {
                        // n-1 checks: Does the object identified by the current hash contain a
                        // link to the next hash in the list? Note: The asynchronous step is
                        // deliberately not in the hashes-checking function so that it can be both
                        // recursive and synchronous without having to deal with the I/O step at
                        // the beginning.
                        return StorageUnversionedObjects
                        .getObjectAsObject(hash)
                        .then((obj: OneObjectTypes): boolean =>
                            isHashLinkedByObject(obj, path[index + 1])
                        );
                    } else {
                        // We only have n-1 checks. By making the n-th item "true" it does not
                        // influence the final result which sums up all results with logical AND.
                        return true;
                    }
                }
            )
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // True if every single link in the path to the root element at index [0] exists
    return pathElementExistence.every((linkExists: boolean): boolean => linkExists);
};
