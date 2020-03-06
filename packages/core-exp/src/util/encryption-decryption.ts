import {box, randomBytes} from 'tweetnacl';
import {stringToUint8Array, Uint8ArrayToString} from '../instance-crypto';

/**
 * @param {Uint8Array} secretOrSharedKey
 * @param {string} message
 * @returns {Uint8Array}
 */
export function encrypt(secretOrSharedKey: Uint8Array, message: string): Uint8Array {
    const nonce = randomBytes(box.nonceLength);
    const messageUint8 = stringToUint8Array(message);
    const encrypted = box.after(messageUint8, nonce, secretOrSharedKey);

    const fullMessage = new Uint8Array(nonce.length + encrypted.length);
    fullMessage.set(nonce);
    fullMessage.set(encrypted, nonce.length);

    return fullMessage;
}

/**
 * @param {Uint8Array} secretOrSharedKey
 * @param {Uint8Array} messageWithNonce
 * @returns {string}
 */
export function decrypt(
    secretOrSharedKey: Uint8Array,
    messageWithNonce: Uint8Array
): string {
    const messageWithNonceAsUint8Array = messageWithNonce;
    const nonce = messageWithNonceAsUint8Array.slice(0, box.nonceLength);
    const message = messageWithNonceAsUint8Array.slice(box.nonceLength, messageWithNonce.length);

    const decrypted = box.open.after(message, nonce, secretOrSharedKey);

    if (!decrypted) {
        throw new Error('Could not decrypt message');
    }

    return Uint8ArrayToString(decrypted);
}
