/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This is a module that when an Access object is written creates cached meta-data for the graph
 * under the object, or objects in case of ID access. The data contains the hashes of all
 * objects, CLOBs, BLOBs in the graph and their type and size and is used by chums.
 * @private
 * @module
 */

export type AccessCacheData = Array<
    [hash: SHA256Hash | SHA256IdHash, type: string, distance: number, size: number]
>;

import type {IteratorCbParam} from './object-graph-bottom-up-iterator';
import {ID_LINK_ITERATION} from './object-graph-bottom-up-iterator';
import {iterateGraphFromObjectDFS} from './object-graph-dfs-iterator';
import {HashLinkType} from './object-to-microdata';
import type {CLOB} from './recipes';
import type {FileCreation} from './storage-base-common';
import {CREATION_STATUS, STORAGE} from './storage-base-common';
import {exists} from './system/storage-base';
import {createFileWriteStream} from './system/storage-streams';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';

/**
 * Iterate the object graph top-down starting from the given hash. For each object reached,
 * write a line into a meta access-cache file. The file is a JSON format array of 4-tuples (array).
 * Each line has the format `["hash",path-length,"type",size]`
 * - Hash of the current object (string)
 * - Length of the path that it took to get to this object in the graph starting from the
 * starting hash
 * - ONE object type of the object, or "BLOB" or "CLOB"
 * - Size in bytes of the file
 *
 * **Note** that already existing access cache files will not be overwritten. With the root hash
 * pointing to a concrete object, the accessible tree underneath it is constant, because ID
 * objects are not resolved but added as actual ID objects, disregarding any concrete versions.
 * @param {SHA256Hash} hash
 * @returns {Promise<void>}
 */
export async function createCachedMetaDataForObj(hash: SHA256Hash): Promise<FileCreation<CLOB>> {
    if (await exists(hash, STORAGE.ACACHE)) {
        return {
            hash: hash as unknown as SHA256Hash<CLOB>,
            status: CREATION_STATUS.EXISTS
        };
    }

    const stream = createFileWriteStream('utf8', hash, STORAGE.ACACHE);

    stream.write('[');

    let lineNr = 0;

    async function collector(data: IteratorCbParam): Promise<void> {
        // Convert path of hashes to line numbers. Top-down iteration means we should already
        // have seen every single hash in the path to the current node's hash.
        // const lineNrPath = data.path.map(h => {
        //     const nr = hashMap.get(h);
        //
        //     if (nr === undefined) {
        //         throw createError('AMC-COLL1', {hash: h, path: data.path, lineNr});
        //     }
        //
        //     return nr;
        // });

        const type =
            // Four options according to IteratorCbParam union type
            data.type === HashLinkType.OBJ
                ? data.obj.$type$
                : data.type === HashLinkType.ID
                ? `[ID] ${data.obj.$type$}`
                : data.type === HashLinkType.BLOB
                ? 'BLOB'
                : 'CLOB';

        // Type AccessCacheData: [hash, type, path.length, size]
        stream.write(
            // "type" is JSON-safe because in util/recipe-checks we test exactly that for
            // type-names in recipes. Hashes and numbers are always JSON safe.
            `${lineNr > 0 ? ',' : ''}["${data.hash}","${type}",${data.path.length},${data.size}]`
        );

        // lineNrPath.push(lineNr);

        // BLOBs and CLOBs do NOT need to be added to the hash => lineNr conversion hashMap - they
        // don't have descendants so no need to remember the hashes:lineNr mapping used for paths.
        // if (data.type === 'hash' || data.type === 'id') {
        //     hashMap.set(data.hash, lineNr);
        // }

        lineNr += 1;
    }

    await iterateGraphFromObjectDFS(hash, collector, {
        idLinkIteration: ID_LINK_ITERATION.ID_OBJECT,
        includeFileSize: true
    });

    stream.write(']');

    return await stream.end();
}
