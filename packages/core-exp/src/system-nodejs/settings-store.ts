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

import {createError} from '../errors';
import type {SettingStoreApi} from '../storage-base-common';
import type {AnyObject} from '../util/object';
import {stringify} from '../util/sorted-stringify';
import {normalizeFilename, readUTF8TextFile} from './storage-base';

import {promises} from 'fs';

const {writeFile} = promises;

const SETTINGS_FILE = 'SettingsStore';

/**
 * Retrieves all the Store entries.
 * @private
 * @returns {Promise<AnyObject>}
 */
async function readSettings(): Promise<AnyObject> {
    try {
        const content = await readUTF8TextFile(SETTINGS_FILE, 'private');
        return JSON.parse(content);
    } catch (error) {
        if (error.name === 'FileNotFoundError') {
            return {};
        }

        // createError() is called from the calling functions
        throw error;
    }
}

/**
 * Retrieves Store item by key.
 * @param {string} key
 * @returns {Promise<string|undefined>}
 */
async function getItem(key: string): Promise<string | undefined> {
    try {
        const entries = await readSettings();
        return entries[key];
    } catch (error) {
        throw createError('SST-GET', {reason: error.message});
    }
}

/**
 * Sets Store item by key & value.
 * @param {string} key
 * @param {string} value
 */
async function setItem(key: string, value: string): Promise<void> {
    try {
        const entries = await readSettings();
        entries[key] = value;
        await writeFile(normalizeFilename(SETTINGS_FILE, 'private'), stringify(entries), {
            flag: 'w'
        });
    } catch (error) {
        throw createError('SST-SET', {reason: error.message});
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
        await writeFile(normalizeFilename(SETTINGS_FILE, 'private'), stringify(entries), {
            flag: 'w'
        });
    } catch (error) {
        throw createError('SST-RMV', {reason: error.message});
    }
}

/**
 * Settings storage for {@link PLATFORMS.NODE_JS}
 * @type {SettingStoreApi}
 */
export const SettingsStore: SettingStoreApi = {
    setItem,
    getItem,
    removeItem
};
