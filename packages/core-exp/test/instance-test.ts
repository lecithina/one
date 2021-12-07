import {initInstance, getInstanceIdHash, calculateInstanceIdHash} from '../lib/instance';
import {expect} from 'chai';

const instanceOptions = {
    name: 'functionTests',
    email: 'ownerEmail',
    secret: 'ownerSecret',
    /* secretEncryptionKey,
    publicEncryptionKey,
    secretSignKey,
    publicSignKey, */
    wipeStorage: false,
    encryptStorage: false,
    directory: 'test/testDb',
    initialRecipes: []
};

describe('ONE instance setup tests', () => {
    it('should calculate an instanceId hash', async () => {
        const calculatedInstanceIdHash = await calculateInstanceIdHash(
            instanceOptions.name,
            instanceOptions.email
        );

        await initInstance(instanceOptions);

        const instanceIdHash = getInstanceIdHash();

        expect(calculatedInstanceIdHash).to.equal(instanceIdHash);
    });
});
