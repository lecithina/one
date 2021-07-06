/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */
/**
 * Implementation of an LRU collection with a given maximum size. Internally it uses a `Map`
 * object and uses the fact that that object's iterator uses insertion order. Each time a key is
 * accessed - get or set - it is removed and reinserted. That means that at the beginning of the
 * Map iterator there will always be the least recently used item.
 * See {@link util/lru-map.module:ts|util/lru-map}
 * @global
 * @template K, V
 * @typedef {object} LruMapObj
 * @property {function(*):Iterator} $Iterator - The iterator `[Symbol.iterator]` of the
 * underlying `Map` object so that this object can be used e.g. in a `for...of` loop. The
 * iterator is obtained by calling `entries()` on the underlying `Map` object.
 * @property {function(K):void} get - `(K) => void | V>`
 * @property {function(K,V):void} set - `(K, V) => void`
 * @property {function():void} clear - `() => void`
 */
export interface LruMapObj<K, V> {
    [Symbol.iterator](): IterableIterator<[K, V]>;
    get: (key: K) => void | V;
    set: (key: K, value: V) => void;
    clear: () => void;
}
/**
 * Creates an LRU collection with a given maximum size.
 * Also see {@link LruMapObj}
 * @static
 * @param {number} maxSize - The maximum size of the LRU collection
 * @returns {LruMapObj} Returns an LRU-Map object
 */
export declare function createLruMap<K, V>(maxSize: number): LruMapObj<K, V>;
//# sourceMappingURL=lru-map.d.ts.map