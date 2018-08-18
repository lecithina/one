// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    ReferenceToIdObj,
    OneObjectTypeNames,
    OneObjectTypes,
    ReferenceObj
} from './core-types.js';
import type {FileCreation} from './storage.js';
import type {LinkedObjectsList} from './object-helpers.js';
import type {Void} from './type-checks.js';

const StorageBaseCommon = require('./storage-base-common.js');
const ReverseMapUpdater = require('./reverse-map-updater.js');
const ObjectHelpers = require('./object-helpers.js');

/**
 * Caching this imported property saves approximately half a femtosecond each time this property is
 * accessed /s
 * @private
 * @see {@link module:storage-base-common.CREATION_STATUS}
 * @type {ObjectCreationStatusEnum}
 */
const CREATION_STATUS = StorageBaseCommon.CREATION_STATUS;

/**
 * Helper for referenceObjectsHandler() which does the actual write operation of the "ReverseMap"
 * from the referenced object back to the object we just wrote.
 * **NOTE:** This writes into maps that belong to *other objects*!
 * @private
 * @param {OneObjectTypes} fromType Type of the object that was written and is the target of the
 * reverse map entries. From the point of view of the referenced object it is the "To" type though!
 * @param {SHA256Hash} objHash Hash of the object that was written and is the target of the
 * reverse map entries.
 * @param {ReferenceObj} refObj
 * @param {SHA256Hash} [objIdHash] If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise.<undefined>} Resolves with the key and value, and with status EXISTS or NEW
 * if the ReverseMap exists and the new entry already exists or is appended
 */
const writeReverseIndex = async function (
    fromType: OneObjectTypeNames,
    objHash: SHA256Hash,
    refObj: ReferenceObj | ReferenceToIdObj,
    objIdHash?: SHA256Hash
): Promise<void> {
    // The hash:
    // - VERSIONED object reference: MANDATORY
    // - UNVERSIONED object reference: MANDATORY
    // - ID object reference: undefined
    //
    // The ID hash:
    // - VERSIONED object reference: MANDATORY
    // - UNVERSIONED object reference: undefined
    // - ID object reference: MANDATORY
    //
    // If the hash exists the reference is for that particular concrete object. Only if it does
    // not exist and the ID hash does is the Reference to a virtual "ID object", i.e. to all
    // versions of an object at once.

    // NOTE: The hash that we want to use for the actual "from => to" map entry should be as
    // concrete as possible: If we have an actual object hash we use it. The opposite is true
    // below where we choose a hash to create the map hash: The more general the better! Because
    // if there is an ID hash the Map can be used for all objects (versions) belonging to the ID
    // hash (versioned objects). With a concrete object hash every single object gets its own
    // ReverseMap (unversioned objects, each one stands alone).

    // $FlowExpectedError - It is okay that "hash" and/or "id" may not exist
    const refHash: Void<SHA256Hash> = refObj.hash || refObj.id;

    if (refHash === undefined) {
        throw new TypeError('No hash in "Reference" object: ' + JSON.stringify(refObj));
    }

    // FROM: The concrete object the Reference object points to. Note that the entire map is for
    // all versions of the object, so all hashes in that map will be for objects that have the
    // same object-ID (hash).
    // TO: The freshly created object that we just wrote.

    try {
        // Ignore the returned ObjectCreationStatus value
        await ReverseMapUpdater.createMapOrAppendEntry(
            // Right here the more general ID hash is needed if it is a versioned object. A reverse
            // map is used for all versions of an object. An unversioned object only has its own
            // hash.
            refObj.id === undefined ?
                refObj.hash + '.H.to.' + fromType :
                refObj.id + '.I.to.' + fromType,
            refHash,   // to this object
            objHash,   // from this object
            objIdHash  // from this ID object, if it is a versioned object
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Helper for storeUnversionedObject() and storeVersionedObject() that takes care of creating
 * ReverseMap entries for all "Reference" objects in the object being stored.
 *
 * For each object that contains "Reference" objects, i.e. hashes pointing to other
 * versioned objects of this special type instead of just a hash treated like any other
 * piece of data, create a reverse index on and for the referenced object.
 *
 * Background: We can easily find which objects we reference by looking at this object being
 * written right here, but when we want to know from an object which other objects reference
 * it we would have to look at every single object ever written and check if it references
 * the object. So to make that reverse lookup easier we maintain reverse index maps for each
 * file which are updated each time it is referenced.
 *
 * @param {OneObjectTypes} obj
 * @param {FileCreation} writeResult Hash and creation status ("new", "exists")
 * @param {SHA256Hash} [objIdHash] If the referencing object is versioned we get its ID hash
 * too, and it will also be written to the reverse map. This hash represents the version map,
 * which is useful to check if this reference comes from the most current version of the object.
 * This in turn is needed for access checks, for example, where the versioned object types
 * Access and Group determine access, but only there most current version should be used.
 * @returns {Promise.<Array.<undefined>>}
 */
module.exports.referenceObjectsHandler = async function (
    obj: OneObjectTypes,
    writeResult: FileCreation,
    objIdHash?: SHA256Hash
): Promise<Array<void>> {
    if (writeResult.status === CREATION_STATUS.EXISTS) {
        // There is no need to run the index updater if the exact same object already exists.
        return [];
    }

    const allLinks: LinkedObjectsList = ObjectHelpers.findLinks(obj);

    // We want the synchronous promise creation itself outside the try/catch
    const reverseIndexWriterPromises: Promise<Array<void>> = Promise.all(
        [
            ...allLinks.unversionedReferences,
            ...allLinks.versionedReferences,
            ...allLinks.idReferences
        ]
        // Constant: current object; Do for each "Reference" object: update the reverse index
        // belonging to the referenced object by adding an entry that points back to the
        // current object => Result: Array<undefined>
        .map((refObj: ReferenceObj | ReferenceToIdObj): Promise<void> => writeReverseIndex(
            obj.type,
            writeResult.objHash,
            refObj,
            objIdHash
        ))
    );

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await reverseIndexWriterPromises;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};
