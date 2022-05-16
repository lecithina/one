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
import type {Access, IdAccess} from './recipes';
import {createFileWriteStream} from './system/storage-streams';
import {getAllVersionMapEntries} from './version-map-query';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';

async function createCachedMetaDataForObj(hash: SHA256Hash): Promise<void> {
    // Maps each hash to the line-number for its entry in the meta-data file
    const hashMap: Map<SHA256Hash | SHA256IdHash, number> = new Map();
    const stream = createFileWriteStream('utf8', hash, 'acache');

    let lineNr = 0;

    async function collector(data: IteratorCbParam): Promise<void> {
        // Get size of hash

        // Write line for the hash:
        //   hash,[path],type,size\n
        stream.write(`${data.hash},\n`);

        lineNr += 1;
    }

    await iterateGraphFromObject(hash, collector, {
        idLinkIteration: ID_LINK_ITERATION.ID_OBJECT,
        topDown: true
    });
}

/**
 * Create a meta-data file in storage space "acache" (Access cache) for every hash that access
 * is given to (one per Access object, 1...n for every IdAccess object)
 * @static
 * @async
 * @param {(Access|IdAccess)} accessObj
 * @returns {Promise<void>}
 */
export async function createCachedMetaData(accessObj: Access | IdAccess): Promise<void> {
    const objHashes =
        accessObj.$type$ === 'Access'
            ? [{hash: accessObj.object}]
            : await getAllVersionMapEntries(accessObj.id);

    await Promise.all(objHashes.map(({hash}) => createCachedMetaDataForObj(hash)));
}
