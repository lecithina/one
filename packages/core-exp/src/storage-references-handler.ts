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
import type {OneIdObjectTypes, OneObjectTypeNames, OneObjectTypes} from './recipes';
import {createReverseMapOrAppendEntry} from './reverse-map-updater';
import type {FileCreation, IdFileCreation} from './storage';
import {CREATION_STATUS} from './storage-base-common';
import {concatArrays} from './util/function';
import {findLinkedHashesAndItempropsInObject} from './util/object-find-links';

/**
 * For these ONE core parent object types that reference other (core or non-core) objects
 * reverse maps must always be written.
 * @private
 * @type {Array<Array<OneObjectTypeNames,Set<string>>>}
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
 * @type {Map<OneObjectTypeNames,Set<string>>}
 */
const enabledRvMapTypes: Map<OneObjectTypeNames, Set<string>> = new Map(CORE_RVMAPS);

/**
 * Add a ONE object type name for which reverse maps should be written. Adding a type more than
 * once is considered an error. This initialization should be done at start-up exactly once and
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

    enabledRvMapTypes.set(type, props);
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
 * For each object that contains [ID] hash links, create or update a reverse map for each
 * referenced object pointing back from the referenced [ID] object to the referencing [ID] object.
 *
 * Why: We can easily find which objects we reference by looking at this object being written
 * right here, but when we want to know from an object which other objects reference it we would
 * have to look at every single object ever written and check if it references the object. So to
 * make that reverse lookup easier we maintain reverse maps for each file which are updated each
 * time it is referenced.
 * @static
 * @async
 * @param {(OneObjectTypes|OneIdObjectTypes)} obj - The [ID] object that was just stored. It is
 * used to find all its references to other objects or ID objects. The referenced objects each
 * become the "from", the object becomes the "to".
 * @param {FileCreation} writeResult - Hash and creation status ("new", "exists"). When the object
 * is new we create a reverse map entry (back) to(!) this hash, from each of the references in
 * the object.
 * @returns {Promise<undefined>}
 */
export async function referenceObjectsHandler(
    obj: Readonly<OneObjectTypes | OneIdObjectTypes>,
    writeResult: FileCreation<OneObjectTypes> | IdFileCreation<any>
): Promise<void> {
    if (writeResult.status === CREATION_STATUS.EXISTS) {
        // If the object already exists then so do the reverse map entries
        return;
    }

    const rvMapEnabledProps = enabledRvMapTypes.get(obj.$type$);

    if (rvMapEnabledProps === undefined) {
        // Reverse maps are not enabled for this ONE object type
        return;
    }

    // The referencing object can be an ID object or a regular one
    const referencingObjHash = 'idHash' in writeResult ? writeResult.idHash : writeResult.hash;

    const allLinks = findLinkedHashesAndItempropsInObject(obj);

    await Promise.all(
        concatArrays(
            allLinks.references,
            allLinks.idReferences,
            allLinks.blobs,
            allLinks.clobs
        ).map(async ({itemprop, hash}) => {
            if (rvMapEnabledProps.has('*') || rvMapEnabledProps.has(itemprop)) {
                await createReverseMapOrAppendEntry(hash, obj.$type$, referencingObjHash);
            }
        })
    );
}
