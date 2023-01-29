import {expect} from 'chai';

import type {InstanceOptions} from '../lib/instance';
import {
    calculateInstanceIdHash,
    closeAndDeleteCurrentInstance,
    closeInstance,
    deleteInstance,
    getInstanceIdHash,
    initInstance,
    instanceExists
} from '../lib/instance';
import {setBaseDirOrName} from '../lib/system/storage-base';
import * as StorageTestInit from './_helpers';

const instanceOptions: InstanceOptions = {
    name: 'instance-function-tests',
    email: 'ownerEmail',
    secret: 'ownerSecret',
    wipeStorage: false,
    encryptStorage: false,
    directory: 'test/testDb', // need to use the same directory as in the other tests
    initialRecipes: []
};

describe('Instance tests', async () => {
    before(async () => {
        setBaseDirOrName(instanceOptions.directory);
        await StorageTestInit.remove();
    });
    after(() => StorageTestInit.remove());

    it('should fail to find the instance', async () => {
        const exists = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists).to.be.false;
    });

    it('should fail to delete the instance', async () => {
        try {
            await deleteInstance(instanceOptions.name, instanceOptions.email);
        } catch (err) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-call
            const expectedError = err.toString().includes('IN-DI1');

            if (!expectedError) {
                throw err;
            }
        }
    });

    it('should throw SB-SETDIR if the same app/test-run tries to set a different Base directory', async () => {
        await initInstance(instanceOptions);
        await closeAndDeleteCurrentInstance();

        try {
            const directory = 'instance-test-folder';
            await initInstance({...instanceOptions, directory});
        } catch (err) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-call
            const expectedError = err.toString().includes('SB-SETDIR');

            if (!expectedError) {
                throw err;
            }
        }

        try {
            await closeAndDeleteCurrentInstance();
            expect(false).to.be.true;
        } catch (err) {
            expect(err.code).to.equal('IN-CADCI1');
        }
    });

    it('should check if the instance exists', async () => {
        await initInstance(instanceOptions);

        const exists = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists).to.be.true;
        await closeAndDeleteCurrentInstance();
    });

    it('should delete the instance', async () => {
        const exists = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists).to.be.false;
        await initInstance(instanceOptions);

        const exists2 = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists2).to.be.true;

        await deleteInstance(instanceOptions.name, instanceOptions.email);

        const exists3 = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists3).to.be.false;

        closeInstance();
    });

    it('should calculate the same instanceId hash as initInstance', async () => {
        // -------------------- Important -------------------
        // - if this test fails maybe the microdata changed -
        // --------------------------------------------------
        const calculatedInstanceIdHash = await calculateInstanceIdHash(
            instanceOptions.name,
            instanceOptions.email
        );

        await initInstance(instanceOptions);

        const instanceIdHash = getInstanceIdHash();

        expect(calculatedInstanceIdHash).to.equal(instanceIdHash);

        await closeAndDeleteCurrentInstance();
    });
});
