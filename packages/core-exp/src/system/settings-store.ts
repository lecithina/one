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

import {createError} from '../errors.js';
import type {SettingStoreApi} from '../storage-base-common.js';
import type {AnyObject} from '../util/object.js';

export const SettingsStore: SettingStoreApi = {
    getItem: (_key: string): Promise<string | AnyObject | undefined> => {
        throw createError('DUMMY-ERROR');
    },
    setItem: (_key: string, _value: string | AnyObject): Promise<void> => {
        throw createError('DUMMY-ERROR');
    },
    removeItem: (_key: string): Promise<void> => {
        throw createError('DUMMY-ERROR');
    },
    clear: (): Promise<void> => {
        throw createError('DUMMY-ERROR');
    }
};
