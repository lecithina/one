// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {Void} from '../type-checks.js';

/**
 * Implementation of an LRU collection with a given maximum size. Internally it uses a `Map`
 * object and uses the fact that that object's iterator uses insertion order. Each time a key is
 * accessed - get or set - it is removed and reinserted. That means that at the beginning of the
 * Map iterator there will always be the least recently used item.
 * @global
 * @typedef {Object} LruMapObj
 * @property {function(*):*} get
 * @property {function(*,*)} set
 * @property {function()} clear
 * @property {function():Iterator} entries
 */
export type LruMapObj<K, V> = {|
    get: (K) => Void<V>,
    set: (K, V) => void,
    clear: () => void,
    entries: () => Iterator<[K, V]>
|};

/**
 * Creates an LRU collection with a given maximum size.
 *
 * Also see {@link LruMapObj}
 * @param {number} maxSize The maximum size of the LRU collection
 * @returns {LruMap} Returns an LRU-Map object
 */
module.exports.create = function <K, V> (maxSize: number): LruMapObj<K, V> {
    const collection: Map<K, V> = new Map();

    const get = (key: K): Void<V> => {
        const entry: Void<V> = collection.get(key);

        if (entry !== undefined) {
            collection.delete(key);
            collection.set(key, entry);
        }

        return entry;
    };

    const set = (key: K, value: V): void => {
        if (collection.has(key)) {
            // Refresh this entry. This also ensures that if the collection is full no other
            // entry is removed.
            collection.delete(key);
        } else if (collection.size >= maxSize) {
            // Since we always reinsert upon use (get or set), and since the Map iterator uses
            // insertion order, the first item it returns will be the least recently used one.
            const keyToDelete: Void<K> = collection.keys().next().value;

            // For Flow: While we know that as long as maxSize > 0 this cannot be undefined, I
            // prefer to please Flow here instead of suppressing it's complaint about the
            // "possible undefined value" given that the cost is very low compared to ending up
            // with too many Flow error suppressing comments.
            if (keyToDelete === undefined) {
                throw new Error('Map should not be empty, maxSize: ' + maxSize);
            }

            collection.delete(keyToDelete);
        }

        collection.set(key, value);
    };

    const clear = () => collection.clear();

    const entries = () => collection.entries();

    return {
        get,
        set,
        clear,
        entries
    };
};
