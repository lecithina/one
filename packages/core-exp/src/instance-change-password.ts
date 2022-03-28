/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {createError} from './errors';
import {decryptSecretKey, writeSecretKey} from './instance-crypto';
import {createMessageBus} from './message-bus';
import type {Instance, Keys} from './recipes';
import {getAllEntries} from './reverse-map-query';
import {getObjectWithType} from './storage-unversioned-objects';
import {getIdObject} from './storage-versioned-objects';
import {readUTF8TextFile, writeUTF8TextFile} from './system/storage-base';
import {deleteFile} from './system/storage-base-delete-file';
import type {SHA256Hash, SHA256IdHash} from './util/type-checks';
import {isString} from './util/type-checks-basic';

const MessageBus = createMessageBus('instance-change-password');

/**
 * @private
 * @param {string} filename - Filename of the "private" storage section file to create a backup of
 * @returns {Promise<string>} Returns the filename of the backup file that this function created
 */
async function createFileBackup(filename: string): Promise<string> {
    const encryptedHexKey = await readUTF8TextFile(filename, 'private');
    const backupFileName = `${filename}.bak`;
    await writeUTF8TextFile(encryptedHexKey, backupFileName, 'private');
    return backupFileName;
}

/**
 * @private
 * @param {string} keyFile
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<string>}
 */
async function changePasswordForKeyFile(
    keyFile: string,
    oldSecret: string | null,
    newSecret: string
): Promise<string> {
    const key = await decryptSecretKey(oldSecret, keyFile);

    if (key === null) {
        throw createError('IC-CPWKF1', {keyFile});
    }

    const backupFileName = await createFileBackup(`${keyFile}.bak`);

    await writeSecretKey(newSecret, key, keyFile);

    MessageBus.send('log', `Password changed using old and new password for ${keyFile}`);

    return backupFileName;
}

/**
 * @private
 * @param {SHA256Hash<Keys>} keysHash
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<[string, string]>}
 */
async function changePasswordForOwnerKeysObj(
    keysHash: SHA256Hash<Keys>,
    oldSecret: string | null,
    newSecret: string
): Promise<[string, string]> {
    const {publicKey, publicSignKey} = await getObjectWithType(keysHash, 'Keys');
    return await Promise.all([
        await changePasswordForKeyFile(`${publicKey}.owner.encrypt`, oldSecret, newSecret),
        await changePasswordForKeyFile(`${publicSignKey}.owner.sign`, oldSecret, newSecret)
    ]);
}

/**
 * @private
 * @param {SHA256Hash<Keys>} keysHash
 * @param {string | null} oldSecret
 * @param {string} newSecret
 * @returns {Promise<string>}
 */
async function changePasswordForInstanceKeysObj(
    keysHash: SHA256Hash<Keys>,
    oldSecret: string | null,
    newSecret: string
): Promise<string> {
    const {publicKey} = await getObjectWithType(keysHash, 'Keys');
    return await changePasswordForKeyFile(`${publicKey}.instance.encrypt`, oldSecret, newSecret);
}

/**
 * For all secret key in hex string format stored encrypted with a key derived from a secret and
 * stored in the "private" storage area:
 * - Use the given old password to read and decrypt the secret keys
 * - Store a copy of the secret-key file with the same name and the extension .bak
 * - Encrypt the secret key with a key derived from the new secret
 * - Store the new encrypted secret-key in place of the old one
 * - When all keys are re-encrypted, remove all the .bak files that were created.
 * @static
 * @async
 * @param {SHA256IdHash<Instance>} instanceId - The instance for which to change the password
 * @param {(string|null)} oldSecret
 * @param {string} newSecret
 * @returns {Promise<void>}
 */
export async function changePassword(
    instanceId: SHA256IdHash<Instance>,
    oldSecret: string | null,
    newSecret: string
): Promise<void> {
    if (!isString(oldSecret) || oldSecret === null) {
        throw createError('IC-CPW1');
    }

    if (!isString(newSecret)) {
        throw createError('IC-CPW2');
    }

    const backupFileNames = [] as string[];

    const instanceEncryptionKeys = await getAllEntries(instanceId, 'Keys');

    for (const keysHash of instanceEncryptionKeys) {
        backupFileNames.push(
            // eslint-disable-next-line no-await-in-loop
            await changePasswordForInstanceKeysObj(keysHash, oldSecret, newSecret)
        );
    }

    const {owner} = await getIdObject(instanceId);
    const ownerEncryptionKeys = await getAllEntries(owner, 'Keys');

    for (const keysHash of ownerEncryptionKeys) {
        backupFileNames.push(
            // eslint-disable-next-line no-await-in-loop
            ...(await changePasswordForOwnerKeysObj(keysHash, oldSecret, newSecret))
        );
    }

    for (const backupFileName of backupFileNames) {
        // eslint-disable-next-line no-await-in-loop
        await deleteFile(backupFileName, 'private');
    }

    MessageBus.send(
        'log',
        `Password changed using old and new password: ${backupFileNames.length} secret keys`
    );
}
