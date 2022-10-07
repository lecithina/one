/**
 * @author Erik Haßlmeyer <erik.hasslmeyer@refinio.net>
 * @copyright REFINIO GmbH 2022
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
import {createError} from '../errors';
import {getObject} from '../storage';
import type {UnversionedObjectResult} from '../storage';
import type {SHA256Hash, SHA256IdHash} from '../util/type-checks';
import type {Instance, Keys, Person} from '../recipes';
import {hexToUint8Array, uint8arrayToHexString} from '../util/arraybuffer-to-and-from-hex-string';
import {storeUnversionedObject} from '../storage-unversioned-objects';
import type {PublicKey} from '../crypto/encryption';
import {ensurePublicKey} from '../crypto/encryption';
import type {PublicSignKey} from '../crypto/sign';
import {ensurePublicSignKey} from '../crypto/sign';

/**
 * Stores the public part of the keys.
 *
 * @param {SHA256IdHash<Person | Instance>} owner
 * @param {PublicKey} publicEncryptionKey
 * @param {PublicSignKey} publicSignKey
 * @returns {Promise<UnversionedObjectResult<Keys>>}
 */
export async function storePublicKeys(
    owner: SHA256IdHash<Person | Instance>,
    publicEncryptionKey: PublicKey,
    publicSignKey: PublicSignKey
): Promise<UnversionedObjectResult<Keys>> {
    return storeUnversionedObject({
        $type$: 'Keys',
        owner: owner,
        publicKey: uint8arrayToHexString(publicEncryptionKey),
        publicSignKey: uint8arrayToHexString(publicSignKey)
    });
}

/**
 * Get the public keys from the Keys object.
 *
 * @param {SHA256Hash<Keys>} keysObjHash
 * @returns {Promise<{publicEncryptionKey: PublicKey, publicSignKey: PublicSignKey}>}
 */
export async function getPublicKeys(
    keysObjHash: SHA256Hash<Keys>
): Promise<{publicEncryptionKey: PublicKey; publicSignKey: PublicSignKey}> {
    const keysObj = await getObject(keysObjHash);

    if (keysObj.publicSignKey === undefined) {
        throw createError('KEYCH-PPK');
    }

    return {
        publicEncryptionKey: ensurePublicKey(hexToUint8Array(keysObj.publicKey)),
        publicSignKey: ensurePublicSignKey(hexToUint8Array(keysObj.publicSignKey))
    };
}
