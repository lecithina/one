/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2021
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The settings store is a key-value store used to store instance settings that cannot or should
 * not be stored in the usual ONE storage places.
 * The browser implementation uses `localStorage`.
 * @private
 * @module
 */

import type {SettingStoreApi} from '../storage-base-common';
import {wait} from '../util/promise';

export const SettingsStore: SettingStoreApi = {
    setItem: async (key: string, value: string) => {
        localStorage.setItem(key, value);
        // localStorage gives no guarantee about the value having been written to disk, so we
        // give it a minimum amount of time to be somewhat more sure (of course we cannot check
        // from Javascript).
        await wait(1);
    },
    getItem: async (key: string) => {
        const item = localStorage.getItem(key);

        if (item === null) {
            return undefined;
        }

        return item;
    },
    removeItem: async (key: string) => {
        localStorage.removeItem(key);
        // localStorage gives no guarantee about the value having been written to disk, so we
        // give it a minimum amount of time to be somewhat more sure (of course we cannot check
        // from Javascript).
        await wait(1);
    }
};
