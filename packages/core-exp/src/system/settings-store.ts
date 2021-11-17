/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2021
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The settings store is a key-value store used to store instance settings that cannot or should
 * not be stored in the usual ONE storage places.
 * The browser implementation uses `localStorage` and the node.js version stores a file with the
 * settings ina JSON.stringified object in the "private" storage space.
 * @private
 * @module
 */

import type {SettingStoreApi} from '../storage-base-common';
import {createError} from '../errors';

export const SettingsStore: SettingStoreApi = {
    setItem: (_key: string, _value: string) => {
        throw createError('DUMMY');
    },
    getItem: (_key: string) => {
        throw createError('DUMMY');
    },
    removeItem: (_key: string) => {
        throw createError('DUMMY');
    }
};
