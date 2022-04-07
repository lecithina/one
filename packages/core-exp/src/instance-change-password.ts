/* eslint-disable no-await-in-loop */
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
import type {InstanceOptions} from './instance';
import {closeInstance, getInstanceIdHash, initInstance} from './instance';
import {decryptSecretKey, writeSecretKey} from './instance-crypto';
import {getAllEntries} from './reverse-map-query';
import {getIdObject} from './storage-versioned-objects';
import {
    changeStoragePassword,
    exists,
    readUTF8TextFile,
    writeUTF8TextFile
} from './system/storage-base';
import {deleteFile} from './system/storage-base-delete-file';
import {isString} from './util/type-checks-basic';

/**
 * @private
 * @param {string} keyFile
 * @param {string} oldSecret
 * @param {string} newSecret
 * @returns {Promise<undefined>}
 */
async function changePasswordForKeyFile(
    keyFile: string,
    oldSecret: string,
    newSecret: string
): Promise<void> {
    const key = await decryptSecretKey(oldSecret, keyFile);

    if (key === null) {
        throw createError('IC-CPWKF1', {keyFile});
    }

    // Move keyFile to keyFile.bak
    // Implemented as read-write-delete because we don't have "mv", especially not on IndexedDB
    const encryptedHexKey = await readUTF8TextFile(keyFile, 'private');
    await writeUTF8TextFile(encryptedHexKey, `${keyFile}.bak`, 'private');
    await deleteFile(keyFile, 'private');
    await writeSecretKey(newSecret, key, keyFile);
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
 * @param {InstanceOptions} instanceOptions - The same options that one would use to start the
 * instance for which the password will be changed.
 * @param {string} newSecret
 * @returns {Promise<void>}
 */
export async function changePassword(
    instanceOptions: InstanceOptions,
    newSecret: string
): Promise<void> {
    if (!isString(instanceOptions.secret) || instanceOptions.secret === null) {
        throw createError('IC-CPW1');
    }

    if (!isString(newSecret)) {
        throw createError('IC-CPW2');
    }

    // Either the instance for which the password needs to be changed is active or not. If it is
    // we can proceed, if not the instance needs to be started so that storage operations for
    // reverse map lookups and "private" storage space reads and writes for the encrypted key
    // files are usable.
    const temporarilyStartInstance = getInstanceIdHash() === undefined;

    if (temporarilyStartInstance) {
        await initInstance(instanceOptions);
    }

    const instanceIdHash = getInstanceIdHash();

    if (instanceIdHash === undefined) {
        throw createError('IC-CPW3');
    }

    const backupFileNames = [] as string[];

    const instanceEncryptionKeys = await getAllEntries(instanceIdHash, 'Keys');

    for (const keysHash of instanceEncryptionKeys) {
        const filename = `${keysHash}.instance.encrypt`;
        backupFileNames.push(`${filename}.bak`);
        await changePasswordForKeyFile(filename, instanceOptions.secret, newSecret);
    }

    const {owner} = await getIdObject(instanceIdHash);
    const ownerEncryptionKeys = await getAllEntries(owner, 'Keys');

    for (const keysHash of ownerEncryptionKeys) {
        const encFilename = `${keysHash}.owner.encrypt`;
        await changePasswordForKeyFile(encFilename, instanceOptions.secret, newSecret);
        backupFileNames.push(`${encFilename}.bak`);

        const signFilename = `${keysHash}.owner.sign`;
        await changePasswordForKeyFile(signFilename, instanceOptions.secret, newSecret);
        backupFileNames.push(`${signFilename}.bak`);
    }

    await changeStoragePassword(instanceOptions.secret, newSecret);

    for (const backupFileName of backupFileNames) {
        await deleteFile(backupFileName, 'private');
    }

    if (temporarilyStartInstance) {
        closeInstance();
    }
}
