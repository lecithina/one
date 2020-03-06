import {initInstance, closeInstance} from '../lib/instance';
import {
    getPublicEncryptionKeyAsUint8Array,
    getPrivateEncryptionKeyAsUint8Array
} from '../lib/instance-crypto';
import {box} from 'tweetnacl';
import {encrypt, decrypt} from '../lib/util/encryption-decryption';
import {expect} from 'chai';

describe('Send encrypted message and decrypt it at destination', function() {
    it(
        'should verify if the encrypted sended message is the same as the received one after' +
            ' decryption',
        async function() {
            const instanceAOptions = {
                name: 'personA',
                email: 'personA',
                secret: 'personA',
                directory: 'OneStorage'
            };

            await initInstance(instanceAOptions);

            const personAPublicEncKey = getPublicEncryptionKeyAsUint8Array();
            const personAPrivateEncKey = getPrivateEncryptionKeyAsUint8Array();

            closeInstance();

            const instanceBOptions = {
                name: 'personB',
                email: 'personB',
                secret: 'personB',
                directory: 'OneStorage'
            };

            await initInstance(instanceBOptions);

            const personBPublicEncKey = getPublicEncryptionKeyAsUint8Array();
            const personBPrivateEncKey = getPrivateEncryptionKeyAsUint8Array();

            closeInstance();

            const obj = 'Hello World!';
            const sharedA = box.before(personBPublicEncKey, personAPrivateEncKey);
            const sharedB = box.before(personAPublicEncKey, personBPrivateEncKey);
            const encrypted = encrypt(sharedA, obj);
            const decrypted = decrypt(sharedB, encrypted);
            expect(decrypted).to.be.equal(obj);
        }
    );
});
