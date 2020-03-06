import {initInstance, closeInstance} from '../lib/instance';
import {getPublicEncryptionKeyAsUint8Array, encrypt, decrypt} from '../lib/instance-crypto';
import {expect} from 'chai';
import {calculateIdHashOfObj} from '../lib/util/object';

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

            const personAIdHash = await calculateIdHashOfObj({
                type: 'Person',
                email: instanceAOptions.email
            });
            const personAPublicEncKey = getPublicEncryptionKeyAsUint8Array();

            closeInstance();

            const instanceBOptions = {
                name: 'personB',
                email: 'personB',
                secret: 'personB',
                directory: 'OneStorage'
            };

            await initInstance(instanceBOptions);

            const personBIdHash = await calculateIdHashOfObj({
                type: 'Person',
                email: instanceBOptions.email
            });
            const personBPublicEncKey = getPublicEncryptionKeyAsUint8Array();

            closeInstance();

            const obj = 'Hello World!';
            const encrypted = await encrypt(
                personBPublicEncKey,
                personAIdHash,
                instanceAOptions.secret,
                obj
            );
            const decrypted = await decrypt(
                personAPublicEncKey,
                personBIdHash,
                instanceBOptions.secret,
                encrypted
            );
            expect(decrypted).to.be.equal(obj);
        }
    );
});
