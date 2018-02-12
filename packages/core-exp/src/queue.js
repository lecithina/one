// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * A simple general queue implementation using a doubly linked list which accepts any data, as long
 * as it is a single item. Note that none of the API functions need to be bound (they don't use
 * `this`).
 * @global
 * @typedef {Object} SimpleQueue
 * @property {function(*)} enqueue Add to the head of the queue
 * @property {function(Array<*>)} enqueueN Add n values at once
 * @property {function():*} dequeue Return the oldest entry and remove it from the queue
 * @property {function(number):Array} dequeueN Return n queue items at once
 * @property {function(): number} size Size of the queue
 * @property {function():boolean} isEmpty `true` if the queue is empty, `false` if not
 */
export type SimpleQueue<T> = {|
    enqueue: (T) => void,
    enqueueN: (Array<T>) => void,
    dequeue: () => T,
    dequeueN: (number) => Array<T>,
    size: () => number,
    isEmpty: () => boolean
|};

/**
 * @private
 * @typedef {Object} QueueItem
 * @property {(QueueItem|null)} previous Points to the next older queue entry
 * @property {(QueueItem|null)} next Points to the next more recent queue entry
 * @property {*} data The data put into the queue
 */
type QueueItem<T> = {|
    previous: QueueItem<T> | null,
    next: QueueItem<T> | null,
    data: T
|};

module.exports.create = function <T> (): SimpleQueue<T> {
    let first: QueueItem<T> | null = null;
    let last: QueueItem<T> | null = null;
    let size: number = 0;

    // Add at the head
    const enqueue = (data: T): void => {
        const newItem: QueueItem<T> = {
            previous: first,  // the next oldest
            next: null,
            data
        };

        if (first === null) {
            first = newItem;
            last = newItem;
        } else {
            first.next = newItem;
            first = newItem;
        }

        size += 1;
    };

    const enqueueN = (data: Array<T>): void => data.forEach(enqueue);

    // Remove from the tail
    const dequeue = (): T => {
        if (last === null) {
            throw new Error('Queue is empty');
        }

        const data: T = last.data;

        if (first === last) {
            first = null;
            last = null;
        } else {
            // the next youngest
            last = last.next;
        }

        size -= 1;

        return data;
    };

    // Return n queue items at once, the oldest queue entry at array index 0
    const dequeueN = (count: number): Array<T> => {
        if (count > size) {
            throw new Error('Queue does not have enough elements');
        }

        return (new Array(count))
        .fill(null)
        .map(ignored => dequeue());
    };

    return {
        enqueue,
        enqueueN,
        dequeue,
        dequeueN,
        size: () => size,
        isEmpty: () => size === 0
    };
};
