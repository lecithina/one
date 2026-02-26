/**
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2021
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * The settings store is a key-value store used to store instance settings that cannot or should
 * not be stored in the usual ONE storage places.
 * The Expo version uses SecureStore for persistent encrypted storage.
 * @private
 * @module
 */

import * as SecureStore from 'expo-secure-store';
import { createError } from '@refinio/one.core/lib/errors.js';
import type { SettingStoreApi } from '@refinio/one.core/lib/storage-base-common.js';
import type { AnyObject } from '@refinio/one.core/lib/util/object.js';

const KEYS_STORE = '__one_settings_keys__';

function log(operation: string, details: any) {
    console.log(`[SettingsStore] ${operation}:`, JSON.stringify(details, null, 2));
}

async function getStoredKeys(): Promise<Set<string>> {
    try {
        log('getStoredKeys', { operation: 'start' });
        const keys = await SecureStore.getItemAsync(KEYS_STORE);
        const parsedKeys = new Set<string>(keys ? JSON.parse(keys) as string[] : []);
        log('getStoredKeys', { operation: 'success', keyCount: parsedKeys.size });
        return parsedKeys;
    } catch (err) {
        log('getStoredKeys', { operation: 'error', error: err });
        return new Set();
    }
}

async function saveStoredKeys(keys: Set<string>): Promise<void> {
    log('saveStoredKeys', { operation: 'start', keyCount: keys.size });
    try {
        await SecureStore.setItemAsync(KEYS_STORE, JSON.stringify(Array.from(keys)));
        log('saveStoredKeys', { operation: 'success' });
    } catch (err) {
        log('saveStoredKeys', { operation: 'error', error: err });
        throw err;
    }
}

async function getItem(key: string): Promise<string | AnyObject | undefined> {
    log('getItem', { operation: 'start', key });
    try {
        const value = await SecureStore.getItemAsync(key);
        if (value === null) {
            log('getItem', { operation: 'success', key, found: false });
            return undefined;
        }
        try {
            const parsed = JSON.parse(value);
            log('getItem', { operation: 'success', key, found: true, type: 'json' });
            return parsed;
        } catch {
            log('getItem', { operation: 'success', key, found: true, type: 'string' });
            return value;
        }
    } catch (err) {
        log('getItem', { operation: 'error', key, error: err });
        throw createError('SET-GET', { err });
    }
}

async function setItem(key: string, value: string | AnyObject): Promise<void> {
    log('setItem', { operation: 'start', key, valueType: typeof value });
    try {
        const stringValue = typeof value === 'string' ? value : JSON.stringify(value);
        await SecureStore.setItemAsync(key, stringValue);
        const keys = await getStoredKeys();
        keys.add(key);
        await saveStoredKeys(keys);
        log('setItem', { operation: 'success', key });
    } catch (err) {
        log('setItem', { operation: 'error', key, error: err });
        throw createError('SET-SET', { err });
    }
}

async function removeItem(key: string): Promise<void> {
    log('removeItem', { operation: 'start', key });
    try {
        await SecureStore.deleteItemAsync(key);
        const keys = await getStoredKeys();
        keys.delete(key);
        await saveStoredKeys(keys);
        log('removeItem', { operation: 'success', key });
    } catch (err) {
        log('removeItem', { operation: 'error', key, error: err });
        throw createError('SET-RMV', { err });
    }
}

async function clear(): Promise<void> {
    log('clear', { operation: 'start' });
    try {
        const keys = await getStoredKeys();
        log('clear', { operation: 'progress', keyCount: keys.size });
        await Promise.all(Array.from(keys).map(key => SecureStore.deleteItemAsync(key)));
        await SecureStore.deleteItemAsync(KEYS_STORE);
        log('clear', { operation: 'success' });
    } catch (err) {
        log('clear', { operation: 'error', error: err });
        throw createError('SET-CLR', { err });
    }
}

/**
 * Settings storage for Expo using SecureStore
 * @internal
 */
export const SettingsStore: SettingStoreApi = {
    getItem,
    setItem,
    removeItem,
    clear
};

export async function init(): Promise<void> {
    if (typeof SecureStore === 'undefined') {
        throw createError('SS-INIT', {
            message: 'expo-secure-store is required but not installed'
        });
    }
}

export async function cleanup(): Promise<void> {
    // No cleanup needed for SecureStore
}