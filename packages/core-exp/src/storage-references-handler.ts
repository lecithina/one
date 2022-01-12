/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {createError} from './errors';
import type {OneObjectTypeNames, OneObjectTypes} from './recipes';
import {createReverseMapOrAppendEntry} from './reverse-map-updater';
import type {FileCreation} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {getIdHash} from './storage-id-hash-cache';
import {concatArrays} from './util/function';
import {findLinkedHashesAndItempropsInObject} from './util/object-find-links';
import type {SHA256IdHash} from './util/type-checks';

/**
 * For these ONE core parent object types that reference other (core or non-core) objects
 * reverse maps must always be written.
 * @private
 * @type {Array<Array<OneObjectTypeNames,null>>}
 */
const CORE_RVMAPS: ReadonlyArray<[OneObjectTypeNames, Set<string>]> = [
    ['Access', new Set(['*'])],
    ['Group', new Set(['*'])],
    ['IdAccess', new Set(['*'])],
    ['Keys', new Set(['*'])]
];

/**
 * Reverse maps are written only for types listed here.
 * @private
 * @type {Map<OneObjectTypeNames,null|Set<string>>}
 */
const enabledRvMapTypes: Map<OneObjectTypeNames, Set<string>> = new Map(CORE_RVMAPS);

/**
 * Add a ONE object type name for which reverse maps should be written. Adding a type more than
 * once is considered an error. This initialization should be done at startup exactly once and
 * completely. It would be too hard to tell here if receiving the same type twice is just bad
 * coding or an error, and to just do "magic" silently, like overriding the existing entry or
 * adding to the Set in the value part could just lead to hard-to-debug problems because
 * problems will manifest not here but somewhere down the line.
 * @static
 * @param {OneObjectTypeNames} type
 * @param {undefined | string[]} props
 * @returns {undefined}
 */
export function addEnabledRvMapType(type: OneObjectTypeNames, props: Set<string>): void {
    if (enabledRvMapTypes.has(type)) {
        throw createError('SRH-AEMAP1', {type, props});
    }

    enabledRvMapTypes.set(type, props === null ? new Set(['*']) : props);
}

/**
 * To support closing an Instance the map of types for which to write reverse maps needs to be
 * cleared.
 * @static
 * @returns {undefined}
 */
export function clearRvMapTypes(): void {
    enabledRvMapTypes.clear();
    CORE_RVMAPS.forEach(([type, props]) => enabledRvMapTypes.set(type, props));
}

/**
 * Helper for `storeUnversionedObject()` and `storeVersionedObject()` that takes care of creating
 * ReverseMap entries for all "Reference[To(Id|Blob|Clob)]" objects in the object being stored.
 *
 * For each object that contains reference objects create or update a reverse map for each
 * referenced object pointing back from the referenced object to the referencing object.
 *
 * Background: We can easily find which objects we reference by looking at this object being
 * written right here, but when we want to know from an object which other objects reference
 * it we would have to look at every single object ever written and check if it references
 * the object. So to make that reverse lookup easier we maintain reverse maps for each file
 * which are updated each time it is referenced.
 * @static
 * @async
 * @param {OneObjectTypes} obj - The object is used to find all its references to other objects or
 * ID objects. The referenced objects each become the "from", the object becomes the "to".
 * @param {FileCreation} writeResult - Hash and creation status ("new", "exists"). When the object
 * is new we create a reverse map entry (back) to(!) this hash, from each of the references in
 * the object.
 * @param {SHA256IdHash} [objIdHash] - **Note: This relies on the caller acting responsibly!**
 * If the referencing object `obj` is versioned we get its ID hash too, and it will also be
 * written to the reverse map. This hash represents the version map, which is useful to check if
 * this reference comes from the most current version of the object. This in turn is needed for
 * access checks, for example, where the versioned object types Access and Group determine
 * access, but only there most current version should be used.
 * @returns {Promise<undefined>}
 */
export async function referenceObjectsHandler(
    obj: Readonly<OneObjectTypes>,
    writeResult: FileCreation<OneObjectTypes>,
    objIdHash?: SHA256IdHash
): Promise<void> {
    if (writeResult.status === CREATION_STATUS.EXISTS) {
        // No change in the references
        return;
    }

    const rvMapEnabledProps = enabledRvMapTypes.get(obj.$type$);

    if (rvMapEnabledProps === undefined) {
        // No entry => No reverse map. That is why we use null as the value for "all properties"
        // instead of undefined, so that we can use get() and still differentiate between no
        // entry and the empty value entry. If we used undefined as the value we would have to
        // use an additional has() check to see if an entry exists.
        return;
    }

    // NOTE #1: "from" and "to" are _reversed_ from here on:
    // - In the object that we get "from" is the object and "to" is the target of a reference
    //   object link in that object.
    // - In the reverse map "from" is the target of the reference and "to" is the object with
    //   the reference.

    // NOTE #2: The (reverse!) "from" hash that we want to use for the actual "from => to" map entry
    // should be as concrete as possible: If we have an actual object hash (from a "Reference"
    // object) we use it. Only when the reference is from a "ReferenceToId" will we use the ID
    // hash, since the reference did not target one particular version. This only applies when
    // the reference target is a versioned object.

    // NOTE #3: The reverse map name, which is based on the hash of the referenced object, on the
    // other hand requires the opposite approach: The more general the better! If the referenced
    // object is versioned there is an ID hash, and all versions of the object use the same map.
    // - The referenced object is versioned? Use the ID hash for the map name.
    //   - If the reference is "ReferenceToId" we have the ID hash right aways
    //   - If the reference is "Reference" to a concrete version we have to get an ID hash for
    //     the given hash from the global ID hash cache

    const allLinks = findLinkedHashesAndItempropsInObject(obj);

    // Do for each Reference[To(Id|Blob|Clob)] object:
    //     Update the reverse map belonging to the referenced object by adding an entry
    //     that points back to the current object `obj`

    const reverseIndexReferenceWriterPromises = allLinks.references.map(
        async ({itemprop, hash}) => {
            if (!rvMapEnabledProps.has('*') && !rvMapEnabledProps.has(itemprop)) {
                return;
            }

            // undefined for unversioned object
            const idHash = await getIdHash(hash);

            await createReverseMapOrAppendEntry(
                // FROM - This is the target of the reference
                // #1: from hash - target of the reference (object hash); undefined if it was
                // an ID hash reference
                // #2: from ID hash if the referenced object is a versioned object (regardless of
                // whether the reference itself was to a concrete version or to the ID)
                hash,
                idHash,
                // TO - This is the object that has the reference
                // #3: to this type
                // #4: to hash - the new object that contains the reference
                // #5: to ID hash, if the #3 referencing object is versioned
                obj.$type$,
                writeResult.hash,
                objIdHash
            );
        }
    );

    const reverseIndexIdReferenceWriterPromises = allLinks.idReferences.map(
        async ({itemprop, hash: idHash}) => {
            if (!rvMapEnabledProps.has('*') && !rvMapEnabledProps.has(itemprop)) {
                return;
            }

            // A reverse map belongs to the referenced object. Reverse maps of versioned objects
            // are for all versions and their names are therefore based on the ID hash.
            await createReverseMapOrAppendEntry(
                // FROM - This is the target of the reference
                // #1: from target hash - undefined because it is an ID reference
                // #2: from target ID hash
                undefined,
                idHash,
                // TO - This is the object that has the reference
                // #3: to this type
                // #4: to hash - the new object that contains the reference
                // #5: to ID hash, if the #3 referencing object is versioned
                obj.$type$,
                writeResult.hash,
                objIdHash
            );
        }
    );

    const reverseIndexBlobReferenceWriterPromises = concatArrays(
        allLinks.blobs,
        allLinks.clobs
    ).map(async ({itemprop, hash}) => {
        if (!rvMapEnabledProps.has('*') && !rvMapEnabledProps.has(itemprop)) {
            return;
        }

        await createReverseMapOrAppendEntry(
            // FROM - This is the target of the reference
            // #1: from BLOB/CLOB hash - target of the reference
            // #2: from ID hash - undefined because these are not references to ID hashes
            hash,
            undefined,
            // TO - This is the object that has the reference
            // #3: to this type
            // #4: to hash - the new object that contains the reference
            // #5: to ID hash, if the #3 referencing object is versioned
            obj.$type$,
            writeResult.hash,
            objIdHash
        );
    });

    // Synchronous process of creating the promises deliberately kept out of this try/catch.
    // All results are discarded, only errors (as rejections) matter
    await Promise.all(
        concatArrays(
            reverseIndexReferenceWriterPromises,
            reverseIndexIdReferenceWriterPromises,
            reverseIndexBlobReferenceWriterPromises
        )
    );
}
