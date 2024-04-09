/* eslint-disable no-console, arrow-parens, no-await-in-loop,
 @typescript-eslint/no-non-null-assertion,
 @typescript-eslint/no-unsafe-return,@typescript-eslint/ban-ts-comment */

import {expect} from 'chai';

import {startLogger, stopLogger} from '../lib/logger.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {
    getAllVersionMapEntries,
    getNthVersionMapEntry,
    getNthVersionMapHash,
    getTimestampForHash
} from '../lib/version-map-query.js';

import * as StorageTestInit from './_helpers.js';
import type {OneTest$TestVersioned} from './_register-types.js';

describe.skip('Version map query test', () => {
    before(() => {
        startLogger({types: ['error']});
    });
    beforeEach(async () => {
        await StorageTestInit.init({
            email: 'test@test.com',
            secret: 'ONE KEY',
            name: 'test',
            addTypes: true,
            deleteDb: true
        });
    });
    afterEach(() => StorageTestInit.remove());
    after(() => {
        stopLogger();
    });

    async function createVersionMaptestObjects(): Promise<
        [
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>,
            VersionedObjectResult<OneTest$TestVersioned>
        ]
    > {
        const result1 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 1', 'item 2', 'item 3']
        });
        const result2 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 1']
        });
        const result3 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 2', 'item 3']
        });
        const result4 = await storeVersionedObject({
            $type$: 'OneTest$TestVersioned',
            id: ['id item 1', 'id item 2', 'id item 3'],
            data: ['item 3', 'item 42']
        });

        return [result1, result2, result3, result4];
    }

    it('should query the version map with getNthVersionMapHash', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const hashLast1 = await getNthVersionMapHash(result1.idHash);
        const hashLast2 = await getNthVersionMapHash(result1.idHash, -1);

        expect(hashLast1).to.equal(hashLast2);
        expect(hashLast1).to.equal(result4.hash);

        const hash1 = await getNthVersionMapHash(result1.idHash, 0);
        const hash2 = await getNthVersionMapHash(result1.idHash, 1);
        const hash3 = await getNthVersionMapHash(result1.idHash, 2);
        const hash4 = await getNthVersionMapHash(result1.idHash, 3);

        expect(hash1).to.equal(result1.hash);
        expect(hash2).to.equal(result2.hash);
        expect(hash3).to.equal(result3.hash);
        expect(hash4).to.equal(result4.hash);
    });

    it('should query the version map with getNthVersionMapEntry', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const entryLast1 = await getNthVersionMapEntry(result1.idHash);
        const entryLast2 = await getNthVersionMapEntry(result1.idHash, -1);

        expect(entryLast1).to.deep.equal(entryLast2);
        expect(entryLast1).to.deep.equal({hash: result4.hash, timestamp: result4.timestamp});

        const entry1 = await getNthVersionMapEntry(result1.idHash, 0);
        const entry2 = await getNthVersionMapEntry(result1.idHash, 1);
        const entry3 = await getNthVersionMapEntry(result1.idHash, 2);
        const entry4 = await getNthVersionMapEntry(result1.idHash, 3);

        expect(entry1).to.deep.equal({hash: result1.hash, timestamp: result1.timestamp});
        expect(entry2).to.deep.equal({hash: result2.hash, timestamp: result2.timestamp});
        expect(entry3).to.deep.equal({hash: result3.hash, timestamp: result3.timestamp});
        expect(entry4).to.deep.equal({hash: result4.hash, timestamp: result4.timestamp});
    });

    it('should query the version map with getAllVersionMapEntries', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const instanceObjVersionMap = await getAllVersionMapEntries(result1.idHash);

        expect(instanceObjVersionMap[0].timestamp).to.equal(result1.timestamp);
        expect(instanceObjVersionMap[1].timestamp).to.equal(result2.timestamp);
        expect(instanceObjVersionMap[2].timestamp).to.equal(result3.timestamp);
        expect(instanceObjVersionMap[3].timestamp).to.equal(result4.timestamp);

        expect(instanceObjVersionMap[0].hash).to.equal(result1.hash);
        expect(instanceObjVersionMap[1].hash).to.equal(result2.hash);
        expect(instanceObjVersionMap[2].hash).to.equal(result3.hash);
        expect(instanceObjVersionMap[3].hash).to.equal(result4.hash);
    });

    it('should query the version map with getTimestampForHash', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const timestamp1 = await getTimestampForHash(result1.idHash, result1.hash);
        const timestamp2 = await getTimestampForHash(result1.idHash, result2.hash);
        const timestamp3 = await getTimestampForHash(result1.idHash, result3.hash);
        const timestamp4 = await getTimestampForHash(result1.idHash, result4.hash);

        expect(timestamp1).to.equal(result1.timestamp);
        expect(timestamp2).to.equal(result2.timestamp);
        expect(timestamp3).to.equal(result3.timestamp);
        expect(timestamp4).to.equal(result4.timestamp);
    });
});
