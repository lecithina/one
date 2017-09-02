// @flow
'use strict';

/**
 * This module exports a function which deep-clones an object.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Deep-clones nested data-only objects with cycles. <b>Only copes enumerable properties.</b>
 *
 * It handles Arrays and Date object values and can easily be extended to others (like RegEx).
 * Note that the use case this was designed to deal with is Javascript objects that are used to
 * hold <i>data</i>. Inheritance, enumerability, getters/setters and function properties were
 * not even considered!
 *
 * <b>Note:</b> This function uses
 * {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/for...in|<code>for...in</code> (MDN)}
 * to iterate over the properties.
 *
 * ### Alternatives
 *
 * These alternatives work for simple data-only objects without cycles:
 *
 * <dl>
 *   <dt>Shallow clones (<b>fastest option!</b>)</dt>
 *   <dd><code>const clone = Object.assign({}, obj)</code></dd>
 *   <dt>Deep clones</dt>
 *   <dd><code>const clone = JSON.parse(JSON.stringify(obj))</code></dd>
 * </dl>
 *
 * Also see
 * - {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/assign#Examples|MDN Object.assign}
 * - {@link https://stackoverflow.com/a/5344074/544779|SO: What is the most efficient way to deep clone an object in JavaScript?}
 * - {@link https://stackoverflow.com/q/728360/544779|SO: How do I correctly clone a JavaScript object?}
 *
 * @param {Object} objectToBeCloned The object to be cloned is not changed by this function
 * @returns {Object} Returns a new object which is a clone of the given object's enumerable
 * properties
 */
module.exports.clone = function <O> (objectToBeCloned: O): O {
    // Cycle detection: map of objects already seen -> first clone, to avoid creating another
    // clone.
    const seenObjects: Map<any, any> = new Map();

    const clone = <T> (obj: T): T => {
        // Primitive type - stops recursion.
        if (typeof obj !== 'object' || obj === null) {
            return obj;
        }

        // Don't create a new object, instead simple use the one we created when we first
        // encountered the original object. Stops recursion when encountering a cycle.
        const o: T | void = seenObjects.get(obj);

        if (o !== undefined) {
            return o;
        }

        let objectClone: T;

        // Since we got past the recursion stopping "if" statements above we must have an object.
        const Constructor: (arg: any) => T = obj.constructor;

        switch (Constructor) {

            // Implement other special objects here.
            case Array:
                objectClone = new Constructor(obj.length);
                break;

            // case RegExp:
            //    objectClone = new Constructor(objectToBeCloned);
            //    break;

            case Date:
                // $FlowIssue - Flow does not understand obj is an object (not even a Date)
                objectClone = new Constructor(obj.getTime());
                break;

            default:
                // Object
                objectClone = new Constructor();

        }

        // For cycle detection: When we detect one, recreate it in the new object by using the
        // object previously created as clone for the given original.
        seenObjects.set(obj, objectClone);

        // Clone each property.
        for (const prop: string in obj) {
            objectClone[prop] = clone(obj[prop]);
        }

        return objectClone;
    };

    return clone(objectToBeCloned);
};
