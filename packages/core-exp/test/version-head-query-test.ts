/* eslint-disable no-console, arrow-parens, no-await-in-loop,
 @typescript-eslint/no-non-null-assertion,
 @typescript-eslint/no-unsafe-return,@typescript-eslint/ban-ts-comment */

import {expect} from 'chai';

import {startLogger, stopLogger} from '../lib/logger.js';
import type {VersionedObjectResult} from '../lib/storage-versioned-objects.js';
import {storeVersionedObject} from '../lib/storage-versioned-objects.js';
import {getCurrentVersionNode} from '../lib/storage-versioned-objects.js';

import * as StorageTestInit from './_helpers.js';
import type {OneTest$TestVersioned} from './_register-types.js';
import {convertObjToMicrodata} from '../lib/object-to-microdata.js';
import {createCryptoHash} from '../lib/system/crypto-helpers.js';
import type {OneObjectTypes, VersionNodeChange} from '../lib/recipes.js';
import type {SHA256Hash} from '../lib/util/type-checks.js';
import {getObject} from '../lib/storage-unversioned-objects.js';

function getHash<T extends OneObjectTypes>(obj: T): Promise<SHA256Hash<T>> {
    const objMicrodata = convertObjToMicrodata(obj);
    return createCryptoHash<T>(objMicrodata);
}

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

    it('should query the version heads with getCurrentVersionNode and getObject of previous version', async function test14() {
        const [result1, result2, result3, result4] = await createVersionMaptestObjects();

        const result4Node = await getCurrentVersionNode(result1.idHash);
        expect(await getHash(result4Node.obj)).to.equal(result4.hash);

        const result3Node = await getObject((result4Node.obj as VersionNodeChange).prev);
        expect(await getHash(result3Node)).to.equal(result3.hash);

        const result2Node = await getObject((result3Node as VersionNodeChange).prev);
        expect(await getHash(result2Node)).to.equal(result2.hash);

        const result1Node = await getObject((result2Node as VersionNodeChange).prev);
        expect(await getHash(result1Node)).to.equal(result1.hash);
    });
});
