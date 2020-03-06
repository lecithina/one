import {initInstance, closeInstance} from '../lib/instance';
import {
    getPublicEncryptionKeyAsUint8Array,
    getPrivateEncryptionKeyAsUint8Array,
    stringToUint8Array,
    Uint8ArrayToString
} from '../lib/instance-crypto';
import {box, randomBytes} from 'tweetnacl';

function encrypt(secretOrSharedKey: Uint8Array, json: any, key?: Uint8Array): Uint8Array {
    const nonce = randomBytes(box.nonceLength);
    const messageUint8 = stringToUint8Array(JSON.stringify(json));
    const encrypted = key
        ? box(messageUint8, nonce, key, secretOrSharedKey)
        : box.after(messageUint8, nonce, secretOrSharedKey);

    const fullMessage = new Uint8Array(nonce.length + encrypted.length);
    fullMessage.set(nonce);
    fullMessage.set(encrypted, nonce.length);

    return fullMessage;
}

function decrypt(
    secretOrSharedKey: Uint8Array,
    messageWithNonce: Uint8Array,
    key?: Uint8Array
): string {
    const messageWithNonceAsUint8Array = messageWithNonce;
    const nonce = messageWithNonceAsUint8Array.slice(0, box.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(box.nonceLength, messageWithNonce.length);

    const decrypted = key
        ? box.open(message, nonce, key, secretOrSharedKey)
        : box.open.after(message, nonce, secretOrSharedKey);

    if (!decrypted) {
        throw new Error('Could not decrypt message');
    }

    const base64DecryptedMessage = Uint8ArrayToString(decrypted);
    return JSON.parse(base64DecryptedMessage);
}

describe('ChumSync Alice tests', function() {
    it('should do ???', async function() {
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

        const obj = {hello: 'world'};
        const sharedA = box.before(personBPublicEncKey, personAPrivateEncKey);
        const sharedB = box.before(personAPublicEncKey, personBPrivateEncKey);
        const encrypted = encrypt(sharedA, obj);
        const decrypted = decrypt(sharedB, encrypted);
        // eslint-disable-next-line no-console
        console.log(obj, '\n', encrypted, '\n', decrypted);

        closeInstance();
    });
});
