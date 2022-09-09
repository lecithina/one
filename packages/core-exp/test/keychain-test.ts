import {expect} from 'chai';
import {initInstance, closeAndDeleteCurrentInstance} from '../lib/instance';
import * as Logger from '../lib/logger';
import {createRandomNonce, ensurePublicKey} from '../lib/crypto/encryption';
import {
    createPersonKeyPair,
    lockKeyChain,
    personCryptoApi,
    unlockOrCreateKeyChain,
    changeKeyChainSecret
} from '../lib/keychain/keychain';
import {storeVersionedObject} from '../lib/storage-versioned-objects';
import {hexToUint8Array} from '../lib/util/arraybuffer-to-and-from-hex-string';

Logger.start({includeInstanceName: true, types: ['error']});

describe('keychain unlock test', function cryptoTests() {
    const instanceAOptions = {
        name: 'personA',
        email: 'personA',
        secret: 'personA',
        directory: 'test/testDb'
    };

    before(async () => {
        await initInstance(instanceAOptions);
    });

    after(async () => {
        await closeAndDeleteCurrentInstance();
    });

    it('create keys and exchange encrypted messages', async () => {
        const person1Result = await storeVersionedObject({
            $type$: 'Person',
            email: 'p1'
        });
        const person2Result = await storeVersionedObject({
            $type$: 'Person',
            email: 'p2'
        });

        const person1KeyObjResult = await createPersonKeyPair(person1Result.idHash);
        const person2KeyObjResult = await createPersonKeyPair(person2Result.idHash);

        const person1CryptoApi = await personCryptoApi(person1Result.idHash);
        const person2CryptoApi = await personCryptoApi(person2Result.idHash);

        const api1 = person1CryptoApi.encryptionApiWith(
            ensurePublicKey(hexToUint8Array(person2KeyObjResult.obj.publicKey))
        );
        const api2 = person2CryptoApi.encryptionApiWith(
            ensurePublicKey(hexToUint8Array(person1KeyObjResult.obj.publicKey))
        );

        const value1 = new Uint8Array([0, 2, 4]);
        const cypherAndNonce = api1.encryptAndEmbedNonce(value1);
        const result1 = api2.decryptWithEmbeddedNonce(cypherAndNonce);
        expect(value1).to.deep.equal(result1);

        const value2 = new Uint8Array([1, 3, 5]);
        const nonce = createRandomNonce();
        const cypher = api2.encrypt(value2, nonce);
        const result2 = api1.decrypt(cypher, nonce);
        expect(value2).to.deep.equal(result2);
    });

    it('change password', async () => {
        await changeKeyChainSecret(instanceAOptions.secret, 'newPW');
        lockKeyChain();

        let error;

        try {
            await unlockOrCreateKeyChain(instanceAOptions.secret);
        } catch (e) {
            error = e;
        }
        expect(error).not.to.be.undefined;
        await unlockOrCreateKeyChain('newPW');
    });
});
