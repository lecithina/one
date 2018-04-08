// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * Internal JSON string build function for (pure) objects and for Error objects (common code
 * except for the way to find the object keys, Object.keys() vs. Reflect.ownKeys())
 * @private
 * @param {Object} obj
 * @param {Array.<string>} keys MUTATED (sorted in place)
 * @param {Set.<Object>} seenObjects
 * @returns {string}
 */
const buildObjString = (obj: Object, keys: Array<string>, seenObjects: Set<Object>): string => {
    keys.sort();

    let jsonStr = '{';

    for (let i = 0; i < keys.length; i++) {
        if (obj[keys[i]] !== undefined) {
            jsonStr += '"' + keys[i] + '":' + stringify(
                obj[keys[i]],
                // Each call needs an independent copy of "seenObjects"
                new Set([...seenObjects])
            );

            if (i < keys.length - 1) {
                jsonStr += ',';
            }
        }
    }

    jsonStr += '}';

    return jsonStr;
};

/**
 * Inner stringify function: The "seenObjects" parameter is not visible in the public function.
 * @private
 * @param {*} obj A value or an object.
 * @param {Set.<Object>} seenObjects
 * @returns {string} Returns a JSON string
 */
const stringify = function (obj: any, seenObjects: Set<Object>): string {
    let jsonStr = '';

    // Circle detection - Like the native stringify function we do not handle circles, but we want
    // to detect them early and not through a stack overflow
    if (typeof obj === 'object' && obj !== null) {
        if (seenObjects.has(obj)) {
            throw new Error('Object cannot be stringified because it has a circle');
        } else {
            seenObjects.add(obj);
        }
    }

    switch (Object.prototype.toString.call(obj)) {

        case '[object Array]':
            jsonStr = '[';

            // NOTE: Before converting to a more "fancy" loop make a performance comparison
            for (let i = 0; i < obj.length; i++) {
                jsonStr += obj[i] === undefined ?
                    'null' :
                    // Each call needs an independent copy of "seenObjects"
                    stringify(obj[i], new Set([...seenObjects]));

                if (i < obj.length - 1) {
                    jsonStr += ',';
                }
            }

            jsonStr += ']';
            break;

        case '[object Object]': {
            jsonStr = buildObjString(obj, Object.keys(obj), seenObjects);
            break;
        }

        case '[object Error]': {
            // About the "keys" (2nd parameter):
            // Make sure "name", "message" and "stack" are in the array because during testing
            // Firefox did not have "stack" and the name (e.g. "TypeError" was missing too; also
            // make sure they are in the array of properties only once, that's why we go through
            // a Set object conversion and back to an array
            jsonStr = buildObjString(
                obj,
                [
                    ...new Set([
                        // Guaranteed to be included on any platform:
                        'name', 'message', 'stack',
                        // Any additional Error object properties
                        ...Reflect.ownKeys(obj)
                    ])
                ],
                seenObjects
            );
            break;
        }

        case '[object Function]':
            jsonStr = obj.toString();
            break;

        case '[object Null]':
            jsonStr = 'null';
            break;

        case '[object Number]':
            jsonStr = obj.toString();
            break;

        case '[object Boolean]':
            jsonStr = obj ? 'true' : 'false';
            break;

        case '[object Date]':
            jsonStr = '"' + obj.toJSON() + '"';
            break;

        case '[object Set]':
            jsonStr = stringify([...obj], seenObjects);
            break;

        case '[object Map]':
            jsonStr = stringify([...obj], seenObjects);
            break;

        case '[object Undefined]':
            // jsonStr remains undefined, but no .toString() error from the default below
            break;

        default:
            jsonStr = JSON.stringify(obj);
            break;
    }

    return jsonStr;
};

/**
 * A deterministic version of `JSON.stringify` that always creates the exact same string for the
 * same data. It also handles Map and Set objects for which the native method returns an empty
 * object "{}" by converting them to arrays.
 *
 * Circle detection is not implemented, you simply get a "`RangeError: Maximum call stack size
 * exceeded`" exception. Reasons for not adding extra code for circle detection:
 *
 * - This is an error that should be caught during development (testing!) Why add code that will
 *   *always* be run for something that should never happen, and if it does there is no graceful
 *    exit possible anyway?
 * - An error is an error. You get an exception in this function either way, and everybody will
 *   know immediately that the "stack size exceeded" is mostly likely to be caused by a circular
 *   object structure. Additional code would not add much useful information but its costs would be
 *   there always. The only "advantage" would be that you get an error a few microseconds
 *   sooner, before the stack is used up, only to crash anyway.
 *
 * Determinism is achieved by sorting object keys instead of using the natural Javascript
 * iteration sequence determined by property insertion order.
 *
 * ## Performance
 *
 * Testing on node.js 7.10 showed this function takes about twice as long as the native method.
 * On IE Edge and on Firefox 53 it took 10 times as long or worse. For comparison:
 *
 * - Package {@link https://github.com/Kikobeats/json-stringify-deterministic} took over five
 *   times as long as this code.
 * - Package {@link https://github.com/substack/json-stable-stringify} took more than twice as
 *   long.
 *
 * @param {*} obj A value or an object.
 * @returns {string} Returns a JSON string
 */
module.exports.stringify = function (obj: any): string {
    // Use an inner function to hide the internal circle detection array parameter
    return stringify(obj, new Set());
};
