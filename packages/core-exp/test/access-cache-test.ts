/* eslint-disable no-console, arrow-parens, no-await-in-loop,
 @typescript-eslint/no-var-requires,@typescript-eslint/no-non-null-assertion,
 @typescript-eslint/no-unsafe-return,@typescript-eslint/ban-ts-comment */

import {expect} from 'chai';

import {start} from '../lib/logger';
import {createManyObjectsThroughPurePlan, SET_ACCESS_MODE} from '../lib/storage';
import {STORAGE} from '../lib/storage-base-common';
import {storeArrayBufferAsBlob} from '../lib/storage-blob';
import {storeUnversionedObject} from '../lib/storage-unversioned-objects';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {readUTF8TextFile} from '../lib/system/storage-base';
import {createFileWriteStream} from '../lib/system/storage-streams';
import {convertObjToMicrodata} from '../lib/object-to-microdata';

import * as StorageTestInit from './_helpers';

start({types: ['error']});

describe('Access cache test', () => {
    before(() =>
        StorageTestInit.init({
            email: 'test@test.com',
            name: 'test',
            addTypes: true,
            // With encryption on we only get approximate results on the browser
            encryptStorage: false,
            deleteDb: true
        })
    );
    after(() => StorageTestInit.remove());

    it('should create access cache file', async () => {
        // BLOB AS STREAM
        const blobStream = createFileWriteStream();

        blobStream.promise.catch((err: any) => console.log(err));

        let blob1Length = 0;

        // LENGTH IS CHECKED SO MUST BE THIS: 16*64*1002
        for (let i = 0; i < 16; i++) {
            const uint8Array = new Uint8Array(64 * 100); // ca. 1 MB - but not exactly

            for (let j = 0; j < uint8Array.byteLength; j++) {
                uint8Array[j] = Math.floor(Math.random() * 255) + 1;
            }

            blob1Length += uint8Array.buffer.byteLength;
            blobStream.write(uint8Array.buffer);
        }

        const blobResult = await blobStream.end();

        // BLOB AS ArrayBuffer
        const uint8Array2 = new Uint8Array(4096);

        for (let j = 0; j < uint8Array2.byteLength; j++) {
            uint8Array2[j] = j % 256;
        }

        const blobResult2 = await storeArrayBufferAsBlob(uint8Array2);

        const testObjChild = await storeUnversionedObject({
            $type$: 'OneTest$ReferenceTest',
            blob: [blobResult2.hash]
        });

        const testObjRoot = await storeUnversionedObject({
            $type$: 'OneTest$ReferenceTest',
            unversionedRef: [testObjChild.hash],
            blob: [blobResult.hash]
        });

        const testperson = await storeVersionedObject({
            $type$: 'Person',
            email: 'testperson@mail.com'
        });

        await createManyObjectsThroughPurePlan({module: '@one/access'}, [
            {
                object: testObjRoot.hash,
                person: [testperson.idHash],
                group: [],
                mode: SET_ACCESS_MODE.REPLACE
            }
        ]);

        const rootObjMicrodataLength = convertObjToMicrodata(testObjRoot.obj).length;
        const childObjMicrodataLength = convertObjToMicrodata(testObjChild.obj).length;

        const expectedAcacheFile = JSON.stringify([
            [testObjRoot.hash, testObjRoot.obj.$type$, 0, rootObjMicrodataLength],
            [blobResult.hash, 'BLOB', 1, blob1Length],
            [testObjChild.hash, testObjChild.obj.$type$, 1, childObjMicrodataLength],
            [blobResult2.hash, 'BLOB', 2, 4096]
        ]);

        const acacheFile = await readUTF8TextFile(testObjRoot.hash, STORAGE.ACACHE);

        expect(acacheFile, `\nExpect: ${expectedAcacheFile}\nActual: ${acacheFile}\n`).to.equal(
            expectedAcacheFile
        );
    });
});
