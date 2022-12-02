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

import type {IteratorCbParam} from './object-graph-iterator';
import {ID_LINK_ITERATION, iterateGraphFromObject} from './object-graph-iterator';
import {STORAGE} from './storage-base-common';
import {fileSize} from './system/storage-base';
import {createFileWriteStream} from './system/storage-streams';
import type {SHA256Hash} from './util/type-checks';

/**
 * Iterate the object graph top-down starting from the given hash. For each object reached,
 * write a line into a meta access-cache file. The file is a JSON format array of 4-tuples (array).
 * Each line has the format `["hash",path-length,"type",size]`
 * - Hash of the current object (string)
 * - Length of the path that it took to get to this object in the graph starting from the
 * starting hash
 * - ONE object type of the object, or "BLIB" or "CLOB"
 * - Size in bytes of the file
 * @param {SHA256Hash} hash
 * @returns {Promise<void>}
 */
export async function createCachedMetaDataForObj(hash: SHA256Hash): Promise<void> {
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
            data.type === 'hash'
                ? data.obj.$type$
                : data.type === 'id'
                ? `[ID] ${data.obj.$type$}`
                : '';
        // : data.type === 'blob'
        // ? 'BLOB'
        // : 'CLOB';

        // Write line for the hash:
        //   [hash,path.length,type,size]
        stream.write(
            `${lineNr > 0 ? ',' : ''}["${data.hash}",${data.path.length},"${type}",${data.size}]`
        );

        // lineNrPath.push(lineNr);
        // hashMap.set(data.hash, lineNr);

        // TODO Temporary - Until the iterator is changed to iterate over BLOBs and CLOBs nodes

        // The lines for BLOB and CLOB *always* require a "," in front of the 4-tuple since they
        // are never the first line.
        // BLOBs and CLOBs are NOT added to the hash => lineNr conversion hashMap - they don't have
        // descendants so no need to remember the hashes:lineNr mapping used for paths.

        await Promise.all(
            data.links.blobs.map(async h => {
                const bSize = await fileSize(h);
                stream.write(`,["${h}",${data.path.length},"BLOB",${bSize}]`);
            })
        );

        await Promise.all(
            data.links.clobs.map(async h => {
                const cSize = await fileSize(h);
                stream.write(`,["${h}",${data.path.length},"CLOB",${cSize}]`);
            })
        );

        lineNr += data.links.blobs.length + data.links.clobs.length + 1;
    }

    await iterateGraphFromObject(hash, collector, {
        idLinkIteration: ID_LINK_ITERATION.ID_OBJECT,
        topDown: true,
        includeFileSize: true
    });

    stream.write(']');

    await stream.end();
}
