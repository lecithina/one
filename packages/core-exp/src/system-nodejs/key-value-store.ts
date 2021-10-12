import * as fs from 'fs';
import * as path from 'path';
import {createError} from '../errors';
import {createMessageBus} from '../message-bus';
import {stringify} from '../util/sorted-stringify';

const StoreMessageBus = createMessageBus('NodeStorage');

interface Entry {
    key: string;
    value: string;
}

const STORE_DIRECTORY = './store-dir';

/**
 * Get the Store's file path.
 * @returns {string}
 */
function storeFilePath(): string {
    return path.join(STORE_DIRECTORY, 'store');
}

/**
 * Retrieves all the Store entries.
 * @returns {Entry[]}
 */
function store(): Entry[] {
    try {
        const content = fs.readFileSync(storeFilePath(), 'utf8');
        return JSON.parse(content);
    } catch (error) {
        throw createError('KVS-STR', {reason: error.message});
    }
}

/**
 * Clears the whole Store.
 */
function clear(): void {
    try {
        fs.writeFileSync(storeFilePath(), stringify([]), 'utf8');
    } catch (error) {
        throw createError('KVS-CLR', {reason: error.message});
    }
}

/**
 * Retrieves Store item by key.
 * @param {string} itemKey
 * @returns {string | null}
 */
function getItem(itemKey: string): Entry['value'] | null {
    try {
        const entries = store();
        const foundEntry = entries.find(entry => entry.key === itemKey);

        if (foundEntry === undefined) {
            return null;
        }

        return foundEntry.value;
    } catch (error) {
        throw createError('KVS-GET', {reason: error.message});
    }
}

/**
 * Sets Store item by key & value.
 * @param {string} itemKey
 * @param {Entry.value} value
 */
function setItem(itemKey: string, value: Entry['value']): void {
    try {
        const entries = store();
        const foundEntry = entries.find(entry => entry.key === itemKey);

        if (foundEntry === undefined) {
            entries.push({key: itemKey, value});
        } else {
            foundEntry.value = value;
        }

        fs.writeFileSync(storeFilePath(), stringify(entries), 'utf8');
    } catch (error) {
        throw createError('KVS-SET', {reason: error.message});
    }
}

/**
 * Retrieves the key in the Store by the given index.
 * @param {number} index
 * @returns {string | null}
 */
function key(index: number): Entry['key'] | null {
    try {
        const content = fs.readFileSync(storeFilePath(), 'utf8');
        const parsedContent = JSON.parse(content);

        if (parsedContent[index] === undefined) {
            return null;
        }

        return parsedContent[index].key;
    } catch (error) {
        throw createError('KVS-KEY', {reason: error.message});
    }
}

/**
 * Removes Store's entry by the given key.
 * @param {string} itemKey
 */
function removeItem(itemKey: string): void {
    try {
        const entries = store();
        const foundEntryIndex = entries.findIndex((entry: Entry) => entry.key === itemKey);

        if (foundEntryIndex >= 0) {
            entries.splice(foundEntryIndex, 1);
            fs.writeFileSync(storeFilePath(), stringify(entries), 'utf8');
        }
    } catch (error) {
        throw createError('KVS-RMV', {reason: error.message});
    }
}

/**
 * Ensures the Store's directory exists. If not, it will be created.
 * @param {string} dir
 */
function ensureDirectory(dir: string): void {
    try {
        fs.accessSync(storeFilePath());
    } catch (_) {
        StoreMessageBus.send(
            'debug',
            'NodeStorage - could not find storage directory, creating a new one.'
        );

        try {
            fs.mkdirSync(dir, {recursive: true});
            fs.writeFileSync(storeFilePath(), JSON.stringify([]));
        } catch (error) {
            throw createError('KVS-ENSR', {reason: error.message});
        }
    }
}

ensureDirectory(STORE_DIRECTORY);

/**
 * @type {Storage}
 */
const initialStore: Omit<Storage, 'length'> = {
    setItem,
    getItem,
    removeItem,
    key,
    clear
};

Object.defineProperty(initialStore, 'length', {
    /**
     * Returns the number of items in the Storage.
     * @returns {Promise<number>}
     */
    get: () => {
        return store().length;
    },
    enumerable: false,
    configurable: true
});

/**
 * Key Value Storage for {@link PLATFORMS.NODE_JS}
 */
export const KeyValueStore = initialStore as Storage;
