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

import {OneObjectTypes, SHA256Hash} from '@OneCoreTypes';
import {createReverseMapOrAppendEntryAtomic} from './reverse-map-updater';
import {FileCreation} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {getIdHash} from './storage-id-hash-cache';
import {concatArrays} from './util/function';
import {findLinkedHashesInObject} from './util/object-find-links';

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
 *
 * TODO Make per-instance configurable if/which reverse maps are written
 * @static
 * @async
 * @param {OneObjectTypes} obj - The object is used to find all its references to other objects or
 * ID objects. The referenced objects each become the "from", the object becomes the "to".
 * @param {FileCreation} writeResult - Hash and creation status ("new", "exists"). When the object
 * is new we create a reverse map entry (back) to(!) this hash, from each of the references in
 * the object.
 * @param {SHA256Hash} [objIdHash] - **Note: This relies on the caller acting responsibly!** If the
 * referencing object `obj` is versioned we get its ID hash too, and it will also be written to the
 * reverse map. This hash represents the version map, which is useful to check if this reference
 * comes from the most current version of the object. This in turn is needed for access checks,
 * for example, where the versioned object types Access and Group determine access, but only
 * there most current version should be used.
 * @returns {Promise<undefined>}
 */
export async function referenceObjectsHandler(
    obj: Readonly<OneObjectTypes>,
    writeResult: FileCreation,
    objIdHash?: SHA256Hash
): Promise<void> {
    if (writeResult.status === CREATION_STATUS.EXISTS) {
        // No change in the references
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

    const allLinks = findLinkedHashesInObject(obj);

    // Do for each Reference[To(Id|Blob|Clob)] object:
    //     Update the reverse map belonging to the referenced object by adding an entry
    //     that points back to the current object `obj`

    const reverseIndexReferenceWriterPromises = allLinks.references.map(async hash => {
        // undefined for unversioned object
        const idHash = await getIdHash(hash);

        await createReverseMapOrAppendEntryAtomic(
            // #1: Map name depends on the reference target hash and the referencing object's type
            // A reverse map belongs to the referenced object. Reverse maps of versioned objects
            // are for all versions and their names are therefore based on the ID hash instead of
            // the object hash.
            idHash === undefined ? hash + '.H.to.' + obj.type : idHash + '.I.to.' + obj.type,
            // #2: (Back) from hash - target of the reference (object hash)
            hash,
            // #3: (Back) to hash - the new object that contains the reference
            writeResult.hash,
            // #4: (Back) to ID hash, if the #3 referencing object is versioned
            objIdHash
        );
    });

    const reverseIndexIdReferenceWriterPromises = allLinks.idReferences.map(async hash => {
        // A reverse map belongs to the referenced object. Reverse maps of versioned objects
        // are for all versions and their names are therefore based on the ID hash.
        await createReverseMapOrAppendEntryAtomic(
            // #1: Map name depends on the reference target hash and the referencing object's type
            hash + '.I.to.' + obj.type,
            // #2: (Back) from hash - target of the reference (ID reference)
            hash,
            // #3: (Back) to hash - the new object that contains the reference
            writeResult.hash,
            // #4: (Back) to ID hash, if the #3 referencing object is versioned
            objIdHash
        );
    });

    const reverseIndexBlobReferenceWriterPromises = concatArrays(
        allLinks.blobs,
        allLinks.clobs
    ).map(async hash => {
        await createReverseMapOrAppendEntryAtomic(
            // #1: Map name depends on the reference target hash and the referencing object's type
            hash + '.H.to.' + obj.type,
            // #2: (Back) from hash - target of the reference (BLOB/CLOB hash)
            hash,
            // #3: (Back) to hash - the new object that contains the reference
            writeResult.hash,
            // #4: (Back) to ID hash, if the #3 referencing object is versioned
            objIdHash
        );
    });

    // Synchronous process of creating the promises deliberately kept out of this try/catch.
    // All results are discarded, only errors (as rejections) matter
    // The "await" allows a complete async. stacktrace (in V8 at least)
    await Promise.all(
        concatArrays(
            reverseIndexReferenceWriterPromises,
            reverseIndexIdReferenceWriterPromises,
            reverseIndexBlobReferenceWriterPromises
        )
    );
}
