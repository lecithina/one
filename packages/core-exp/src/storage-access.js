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
 * 1. `findAccessibleAccessObjHashes` finds all <i>versioned</i> ONE objects that a given Person
 * hash has access to. Unversioned objects, CLOBs and BLOBs don't have any direct access rights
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
import type {ReverseMapUpdateFn, ReverseMapValue} from './reverse-map-updater';

const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const ReverseMapQuery = require('./reverse-map-query.js');
const ReverseMapUpdater = require('./reverse-map-updater.js');
const ObjectRecipes = require('./object-recipes.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = require('./type-checks.js').isHash;

/**
 * String constants for {@link SetAccessParam}'s `mode` parameter.
 * @type {{REPLACE: 'replace', ADD: 'add'}}
 */
module.exports.SET_ACCESS_MODE = {
    REPLACE: 'replace',
    ADD: 'add'
};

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
 * requires I/O but also requires us to find the ID hash for the given Person hash, which may be
 * yet another I/O operation.
 *
 * Key: Person ID hash
 * Value: Set of Grant hashes
 *
 * NOTE: Set and not Array for values because of potential insertions through a cache update
 * function after the cache was initially populated, and the Set ensures unique values without
 * extra code.
 *
 * @private
 * @type {Map.<SHA256Hash, Set.<SHA256Hash>>}
 */
const personAndGrantCache: Map<SHA256Hash, Set<SHA256Hash>> = new Map();

/**
 * Function that when given a new key (Person ID hash) and value (Grant hash) updates the
 * personGrantCache - but only if we already encountered this Person ID.
 * @private
 * @param {SHA256Hash} personIdHash A Person ID hash
 * @param {SHA256Hash} newGrantHash A Grant object hash referencing the Person (ID hash)
 * @param {SHA256Hash} unusedIdHash This will be `undefined` because Grant objects are unversioned
 * @returns {void} Returns nothing
 */
const personAndGrantCacheUpdateFn: ReverseMapUpdateFn = function (
    personIdHash: SHA256Hash,
    [newGrantHash, unusedIdHash]: ReverseMapValue
): void {
    // We ignore the hash of the "Person => Grant" reverse-map, we look at the concrete Person
    // hash immediately: "newKey" is a concrete Person hash, "newValue" a Grant object hash
    const entry: ?Set<SHA256Hash> = personAndGrantCache.get(personIdHash);

    // NOTE: We could create a new Set for any thus far not encountered Person hash if we
    // assume there will be enough cases that it will eventually be useful. For now, only
    // act if we already encountered this Person ID hash in an access-lookup.
    if (entry instanceof Set) {
        personAndGrantCache.set(personIdHash, entry.add(newGrantHash));
    }
};

/**
 * Function that when given a new key (Person ID hash) and value (Group ID hash) updates the
 * personGrantCache - but only if we already encountered this Person ID.
 * @private
 * @param {SHA256Hash} personIdHash A Person ID hash
 * @param {SHA256Hash} newGrantHash A Group object hash referencing the Person (ID hash)
 * @param {SHA256Hash} groupIdHash The ID hash of the Group - always available since this
 * function gets called for Person => Group reverse map updates (Group => Person references) and
 * Group is a versioned object type
 * @returns {Promise.<undefined>} Returns a promise resolving with nothing
 */
const personAndGroupCacheUpdateFn: ReverseMapUpdateFn = async function (
    personIdHash: SHA256Hash,
    [newGroupHash, groupIdHash]: ReverseMapValue
): Promise<void> {
    // We ignore the hash of the "Person => Grant" reverse-map, we look at the concrete Person
    // hash immediately: "newKey" is a concrete Person hash, "newValue" a Grant object hash
    const entry: ?Set<SHA256Hash> = personAndGrantCache.get(personIdHash);

    // NOTE: We could create a new Set for any thus far not encountered Person hash if we
    // assume there will be enough cases that it will eventually be useful. For now, only
    // act if we already encountered this Person ID hash in an access-lookup.
    if (entry instanceof Set) {
        const grantHashes: Array<ReverseMapValue> = await ReverseMapQuery.allValues(
            // $FlowExpectedError - We know groupIdHash always is available in this case
            groupIdHash + '.I.to.Grant'
        );

        grantHashes.forEach(([hash]) => entry.add(hash));
    }
};

/**
 * This internal helper function takes an ID Person hash and returns the hashes of the Grant
 * objects for that person.
 * @private
 * @param {SHA256Hash} personIdHash
 * @returns {Promise.<Array<SHA256Hash>>} Hashes of Grant objects
 */
const findGrantObjHashes = async function (
    personIdHash: SHA256Hash
): Promise<Set<SHA256Hash>> {
    if (!isHash(personIdHash)) {
        throw new TypeError('Invalid "personIdHash" parameter: ' + String(personIdHash));
    }

    // TODO: When Grant objects are extended to include conditions/limitations, filter out Grant
    // objects whose conditions are not met.

    // Cached values for personIdHash and grantMapHash are used when we already have an entry in
    // the cache but the list of Grant hashes is obsolete.
    const cachedHashes: ?Set<SHA256Hash> = personAndGrantCache.get(personIdHash);

    if (cachedHashes instanceof Set) {
        return cachedHashes;
    }

    // Reverse maps are stored in their own directory and follow this naming schema, where the
    // hash component shows which object (or objects, for versioned objects) they are for, the
    // the final component (here "Grant") shows which type of object has a link to the object
    // identified by the hash.
    const personGrantReverseMapName: string = personIdHash + '.I.to.Grant';
    const personGroupReverseMapName: string = personIdHash + '.I.to.Group';

    // Look for groups that include the person, include those groups in the Grant obj. search
    let groupHashes: Array<[SHA256Hash, SHA256Hash]>;

    try {
        // Group objects are versioned ONE objects, and only the most current version grants any
        // rights. Previous versions only record history.
        groupHashes = await ReverseMapQuery.allValuesLinkingMostCurrent(
            personGroupReverseMapName
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    const grantHashes: Set<SHA256Hash> = new Set();

    try {
        // 1) Hashes from Grant objects referencing the Person ID object directly. There is only
        //    one reverse map to check, the one for the Person ID.
        const directGrants: Array<ReverseMapValue> = await ReverseMapQuery.allValues(
            personGrantReverseMapName
        );

        directGrants.forEach(([hash]: ReverseMapValue) => grantHashes.add(hash));

        // 2) Hashes from Grant objects referencing Group objects that reference the Person ID.
        //    There are as many reverse maps to check as there are (current) Group objects
        //    referencing the Person ID.
        const grantHashesFromGroups: Array<Array<ReverseMapValue>> = await Promise.all(
            groupHashes.map(([hash, groupIdHash]: [SHA256Hash, SHA256Hash]) =>
                ReverseMapQuery.allValues(groupIdHash + '.I.to.Grant')
            )
        );

        grantHashesFromGroups
        .reduce((prev, curr) => prev.concat(curr), [])  // Can be empty => needs initial value
        .forEach(([hash]) => grantHashes.add(hash));
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    personAndGrantCache.set(personIdHash, grantHashes);

    // We keep this cached forever so we need a way to update the cache in case the Person gets
    // more Grants or becomes a member of additional groups.

    ReverseMapUpdater.onReverseMapUpdate(
        personGrantReverseMapName,
        // Will be called with two arguments: Person-ID-hash, [Grant-hash, undefined]
        personAndGrantCacheUpdateFn
    );

    // TODO: What about new Group object versions no longer referencing the Person? (revocations)

    ReverseMapUpdater.onReverseMapUpdate(
        personGroupReverseMapName,
        // Will be called with two arguments: Person-ID-hash, [Group-hash, Group-ID-hash]
        personAndGroupCacheUpdateFn
    );

    return grantHashes;
};

/**
 * This function returns an array of Access object hashes that set a positive Access right for
 * the given user - either directly or through a group membership. It only looks at the most
 * current version of the versioned Access object. By specifying a cutoff timestamp you can
 * limit the returned hashes to Access objects created after the given time (by timestamp entry
 * in the Access object's version map).
 * @param {SHA256Hash} personIdHash The ID hash of a Person object
 * @param {number} [cutoffTimestamp] Optional timestamp: Only include Access objects with a
 * version map timestamp <i>after</i> this time
 * @return {Promise.<AccessibleObjects>} A promise resolving with an array of SHA-256 hashes
 * of accessible objects, which can be unversioned, versioned or ID objects (i.e. all versions
 * of a versioned object)
 */
module.exports.findAccessibleAccessObjHashes = async function (
    personIdHash: SHA256Hash,
    cutoffTimestamp?: number
): Promise<Array<SHA256Hash>> {
    let grantHashes: Set<SHA256Hash>;
    let latestAccessObjHashes: Array<Array<[SHA256Hash, SHA256Hash]>>;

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
        latestAccessObjHashes = await Promise.all(
            Array.from(grantHashes)
            .map(
                (grantHash: SHA256Hash): Promise<Array<[SHA256Hash, SHA256Hash]>> =>
                    ReverseMapQuery.allValuesLinkingMostCurrent(
                        grantHash + '.H.to.Access',
                        cutoffTimestamp
                    )
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return latestAccessObjHashes
    .reduce((prev, curr) => prev.concat(curr), [])  // Can be empty => needs initial value
    .map(([hash, idHash]: [SHA256Hash, SHA256Hash]) => hash);
};

/**
 * A person identified by the hash of the Person ID hash has access to the object identified
 * through its hash if there is a Grant object for the Person object (exactly one but it can
 * have different versions), or for a (current) Group object the person is part of, that is listed
 * in the most current version of the Access object for the given object.
 * @private
 * @param {SHA256Hash} personIdHash Hash of a concrete (non-ID) "Person" object
 * @param {Object} obj The hash and/or ID hash of the object access rights are checked for is a
 * parameter object because either hash or ID may be undefined, and this fits the "Reference"
 * ONE object model perfectly, which this parameter object mimics.
 * @param {SHA256Hash} [obj.hash] Hash of a concrete (non-ID) object of any type. Undefined if
 * only an ID hash is given.
 * @param {SHA256Hash} [obj.idHash] ID hash - if the object access is granted to is a versioned
 * object (then this parameter is mandatory). Undefined if the object is unversioned.
 * @returns {Promise.<boolean>} True if the person has access, false otherwise.
 */
const hasAccess = async function (
    personIdHash: SHA256Hash,
    {
        hash,
        idHash
    }: {hash?: SHA256Hash, idHash?: SHA256Hash}
): Promise<boolean> {
    let grantHashes: Set<SHA256Hash>;
    let accessObj: AccessObj;

    try {
        grantHashes = await findGrantObjHashes(personIdHash);

        accessObj = await StorageVersionedObjects.getObjectByIdObj({
            type: 'Access',
            object: {
                type: 'Reference',
                // $FlowExpectedError - May be undefined for ID objects
                hash,
                // $FlowExpectedError - May be undefined for unversioned objects
                id: idHash
            }
        });
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return false;
        } else {
            err.stack += (new Error()).stack;
            throw err;
        }
    }

    if (!Array.isArray(accessObj.grant)) {
        // There are no references to Grant objects. On the surface it seems to make no sense
        // for an Access object to exist that has no grants, but first,
        return false;
    }

    // Is any of the Grant hashes for the given person listed in the Grant-references of the
    // latest Access object for the given object? If yes, access is granted.
    return accessObj.grant.some(
        (ref: UnversionedReferenceObj): boolean => grantHashes.has(ref.hash)
    );
};

/**
 * Checks all link-properties (incl. references) in the given object against the given hash. If
 * one of them has that same hash as value return true, if after looking at all link-properties
 * the hash is not found in the object return false.
 * @private
 * @param {OneObjectTypes} obj A ONE object
 * @param {SHA256Hash} hash An object hash or an ID hash
 * @returns {boolean} True if the objects links to the given hash, false otherwise.
 */
const isHashLinkedByObject = function (obj: OneObjectTypes, hash: SHA256Hash): boolean {
    // No need to check the "obj" parameter - if it's missing there will be an exception below
    if (hash === undefined) {
        throw new TypeError('"hash" parameter is undefined');
    }

    // If there is _any_ rule for which there is a property in the object that is a link (hash,
    // ID hash, CLOB or BLOB) that equals the given hash the link from the given object to the
    // object identified by the given hash can be confirmed to exist. All rules can be checked
    // independent of one another.

    return ObjectRecipes.getRecipe(obj.type)
    .rule  // Array<RecipeRuleObj>
    .some((rule: RecipeRuleObj) => {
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
        // Uses explicit checks to satisfy Flow, the properties are "boolean | undefined".
        if (
            rule.hashLink === true ||
            rule.idLink === true ||
            rule.clobLink === true ||
            rule.blobLink === true
        ) {
            return rule.multiple === true ?
                obj[rule.itemprop].some((h: SHA256Hash) => h === hash) :
                obj[rule.itemprop] === hash;
        }

        // TODO Enable if parent is ID hash and hash is a version of the ID object
        // if (rule.idLink === true) {
        //     return rule.multiple === true ?
        //         obj[rule.itemprop].some((h: SHA256Hash) => h === hash) :
        //         obj[rule.itemprop] === hash;
        // }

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
 * @param {SHA256Hash} [objIdHash] The ID hash of the top-level object (array position at index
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
        hasRootElementAccess = await hasAccess(personIdHash, {hash: path[0], idHash: objIdHash});
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!hasRootElementAccess) {
        // We can stop right here since access rights derive from the root element (Access object)
        return false;
    }

    if (path.length === 1) {
        // SPECIAL CASE: hasPathAccess() could be replaced by hasAccess()
        // Just a shortcut saving a microsecond because the Promise.all and its "await" and the
        // array iteration are skipped. The same result would be returned either way though.
        return hasRootElementAccess;
    }

    // If the parent object is accessible to the Person ID hash check the given path from left to
    // right if each object in the path indeed contains a link to the next one.

    // OPTIMISTIC CHECKS: We expect the vast majority of requests, or even all of them, to
    // return true. Therefore we optimistically check all path elements at once (which has an
    // I/O cost, but in the "true" result case we need to check them all anyway).
    let pathElementExistence: boolean[];

    try {
        pathElementExistence = await Promise.all(
            path.map(
                (hash: SHA256Hash, index: number): Promise<boolean> | boolean => {
                    if (index === path.length - 1) {
                        // We only have n-1 checks. By making the last (n-th) item "true" it
                        // does not influence the final result which sums up all results with
                        // logical AND.
                        return true;
                    }

                    // n-1 checks: Does the object identified by the current hash contain a
                    // link to the next hash in the list? Note: The asynchronous step is
                    // deliberately not in the hashes-checking function so that it can be both
                    // recursive and synchronous without having to deal with the I/O step at
                    // the beginning.
                    return StorageUnversionedObjects
                    .getObject(hash)
                    .then((obj: OneObjectTypes): boolean =>
                        // "obj" is the object for the hash at "index", check if it links to the
                        // next one
                        isHashLinkedByObject(obj, path[index + 1])
                    );
                }
            )
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    // True if every single link in the path to the root element at index [0] exists
    return pathElementExistence.every((linkExists: boolean): boolean => linkExists);
};
