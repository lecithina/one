/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2021
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The settings store is a key-value store used to store instance settings that cannot or should
 * not be stored in the usual ONE storage places.
 * The node.js version stores a file with the settings ina JSON.stringified object in the
 * "private" storage space.
 * @private
 * @module
 */

import {promises} from 'fs';
import {join} from 'path';

import {createError} from '../errors';
import type {SettingStoreApi} from '../storage-base-common';
import type {AnyObject} from '../util/object';
import {stringify} from '../util/sorted-stringify';
import {getBaseDir} from './storage-base';

const {readFile, writeFile} = promises;

const SETTINGS_FILE = 'SettingsStore';

/**
 * Retrieves all the Store entries.
 * @private
 * @returns {Promise<AnyObject>}
 */
async function readSettings(): Promise<AnyObject> {
    const content = await readFile(join(getBaseDir(), SETTINGS_FILE), 'utf8').catch(
        (err: NodeJS.ErrnoException) => {
            if (err.code === 'ENOENT') {
                return '{}';
            }

            throw createError('SET-READ', err);
        }
    );

    return JSON.parse(content);
}

/**
 * Retrieves SettingsStore item by key.
 * @param {string} key
 * @returns {Promise<string|undefined>}
 */
async function getItem(key: string): Promise<string | AnyObject | undefined> {
    try {
        const entries = await readSettings();
        return entries[key];
    } catch (error) {
        throw createError('SET-GET', {reason: error.message});
    }
}

/**
 * Sets Store item by key & value.
 * @param {string} key
 * @param {string} value
 */
async function setItem(key: string, value: string | AnyObject): Promise<void> {
    try {
        const entries = await readSettings();
        entries[key] = value;
        await writeFile(join(getBaseDir(), SETTINGS_FILE), stringify(entries), {
            flag: 'w'
        });
    } catch (error) {
        throw createError('SET-SET', {reason: error.message});
    }
}

/**
 * Removes Store's entry by the given key.
 * @param {string} key
 */
async function removeItem(key: string): Promise<void> {
    try {
        const entries = await readSettings();
        delete entries[key];
        await writeFile(join(getBaseDir(), SETTINGS_FILE), stringify(entries), {
            flag: 'w'
        });
    } catch (error) {
        throw createError('SET-RMV', {reason: error.message});
    }
}

/**
 * Settings storage for {@link PLATFORMS.NODE_JS}
 * @type {SettingStoreApi}
 */
export const SettingsStore: SettingStoreApi = {
    getItem,
    setItem,
    removeItem
};
