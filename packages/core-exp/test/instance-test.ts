import {
    initInstance,
    getInstanceIdHash,
    calculateInstanceIdHash,
    closeAndDeleteCurrentInstance,
    closeInstance,
    deleteInstance,
    instanceExists
} from '../lib/instance';
import {expect} from 'chai';

const instanceOptions = {
    name: 'instance-function-tests',
    email: 'ownerEmail',
    secret: 'ownerSecret',
    /* secretEncryptionKey,
    publicEncryptionKey,
    secretSignKey,
    publicSignKey, */
    wipeStorage: false,
    encryptStorage: false,
    // directory: 'test/testDb',
    initialRecipes: []
};

describe('ONE instance setup tests', async () => {
    it('should fail to find the instance', async () => {
        const exists = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists).to.be.false;

        // test if an instance exists in runtime what happens
        await initInstance({...instanceOptions, name: 'random'});

        const exists2 = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists2).to.be.false;
        await closeAndDeleteCurrentInstance();
    });
    it('should fail to delete the instance', async () => {
        try {
            await deleteInstance(instanceOptions.name, instanceOptions.email);
        } catch (err) {
            // eslint-disable-next-line @typescript-eslint/no-unsafe-call
            expect(err.toString().includes('IN-DI1')).to.be.true;
        }
    });

    it('should check somewhere else for existing instance', async () => {
        const directory = 'instance-test-folder';
        await initInstance({...instanceOptions, directory});

        const exists = await instanceExists(instanceOptions.name, instanceOptions.email, directory);
        expect(exists).to.be.true;

        await closeAndDeleteCurrentInstance();

        const exists2 = await instanceExists(
            instanceOptions.name,
            instanceOptions.email,
            directory
        );
        expect(exists2).to.be.false;
    });
    it('should delete the instance', async () => {
        await initInstance(instanceOptions);

        const exists = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists).to.be.true;

        await deleteInstance(instanceOptions.name, instanceOptions.email);

        const exists2 = await instanceExists(instanceOptions.name, instanceOptions.email);
        expect(exists2).to.be.false;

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
