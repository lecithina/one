import {createManyObjectsThroughPurePlan, VERSION_UPDATES} from '../lib/storage';
import type {UnversionedObjectResult, WriteStorageApi} from '../lib/storage';
import {createCryptoHash} from '../lib/system/crypto-helpers';
import * as StorageTestInit from './_helpers';
import type {OneTest$NativeMap} from './_register-types';
import {expect} from 'chai';

/**
 *
 * @param {WriteStorageApi} WriteStorage
 * @returns {Promise<UnversionedObjectResult>}
 */
async function createTestObjects(WriteStorage: WriteStorageApi): Promise<UnversionedObjectResult> {
    return await WriteStorage.storeUnversionedObject({
        $type$: 'OneTest$NativeMap',
        referenceMap: new Map()
    });
}

describe('CRDT object creation & merging test', () => {
    before(async () => {
        await StorageTestInit.init();
    });
    after(() => StorageTestInit.deleteTestDB());

    it('Should create an object with a defined map inside', async () => {
        const moduleCode =
            '"use strict;"\nmodule.exports.createObjects = ' + createTestObjects.toString();

        const result = await StorageTestInit.createCodeModule('CreateNativeMapObject', moduleCode);

        expect(result.obj.$type$).to.equal('Module');
        expect(result.obj.name).to.equal('@module/CreateNativeMapObject');
        expect(result.obj.code).to.equal(await createCryptoHash(moduleCode));

        const planResult: OneTest$NativeMap = await createManyObjectsThroughPurePlan({
            module: '@module/CreateNativeMapObject',
            versionMapPolicy: {'*': VERSION_UPDATES.NONE}
        });
        expect(planResult).to.not.equal(undefined);
    });
});
