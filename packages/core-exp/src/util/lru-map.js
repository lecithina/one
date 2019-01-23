// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * A simple and generic LRU map implementation. ONE.core uses it for an internal ID hash cache.
 * This utility module can be used by anyone, there is nothing specific to ONE in it.
 * @module
 */

import type {Void} from '../core-types.js';

/**
 * Implementation of an LRU collection with a given maximum size. Internally it uses a `Map`
 * object and uses the fact that that object's iterator uses insertion order. Each time a key is
 * accessed - get or set - it is removed and reinserted. That means that at the beginning of the
 * Map iterator there will always be the least recently used item.
 * See {@link module:util/lru-map|util/lru-map}
 * @global
 * @typedef {Object} LruMapObj
 * @property {function(*):Iterator} $Iterator - The iterator `[Symbol.iterator]` of the
 * underlying `Map` object so that this object can be used e.g. in a `for...of` loop. The
 * iterator is obtained by calling `entries()` on the underlying `Map` object.
 * @property {function(*):*} get - `(K) => Void<V>`
 * @property {function(*,*)} set - `(K, V) => void`
 * @property {function()} clear - `() => void`
 */
export type LruMapObj<K, V> = {|
    @@iterator(): Iterator<[K, V]>,
    get: (K) => Void<V>,
    set: (K, V) => void,
    clear: () => void
|};

/**
 * Creates an LRU collection with a given maximum size.
 * Also see {@link LruMapObj}
 * @static
 * @param {number} maxSize - The maximum size of the LRU collection
 * @returns {LruMapObj} Returns an LRU-Map object
 */
export function createLruMap<K, V> (maxSize: number): LruMapObj<K, V> {
    if (typeof maxSize !== 'number' || maxSize < 2) {
        throw new TypeError(
            `maxSize parameter ${maxSize} (${typeof maxSize}) is too small or not a number`
        );
    }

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

            /*::
            // For Flow: With maxSize > 0 this cannot be undefined
            if (keyToDelete === undefined) {
                throw new Error('Next kex is undefined - Map is empty');
            }
            */

            collection.delete(keyToDelete);
        }

        collection.set(key, value);
    };

    const clear = () => collection.clear();

    // $FlowIssue - https://github.com/facebook/flow/issues/1163#issuecomment-452240248
    return {
        // This syntax chosen because that is what is best for Flow, which does not know symbols
        [Symbol.iterator] () {
            return collection.entries();
        },
        get,
        set,
        clear
    };
}
