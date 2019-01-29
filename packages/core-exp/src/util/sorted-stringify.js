// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import type {AnyObject} from '../core-types.js';

import {PLATFORMS} from '../platforms.js';
import {platform} from '../system/platform.js';
import {uniqueArrayFromArray} from './function.js';
import {isObject} from './type-checks.js';

/**
 * Internal JSON string build function for (pure) objects and for Error objects (common code
 * except for the way to find the object keys, Object.keys() vs. Reflect.ownKeys())
 * @private
 * @param {Object} obj
 * @param {Array<string>} keys - MUTATED (sorted in place)
 * @param {Set<Object>} seenObjects
 * @returns {string}
 */
const buildObjString = (
    obj: $ReadOnly<AnyObject>,
    keys: Array<string>,
    seenObjects: Set<AnyObject>
): string => {
    keys.sort();

    let jsonStr = '{';

    for (let i = 0; i < keys.length; i++) {
        // Compatibility with JSON.stringify: object properties that are undefined or point to a
        // symbol are excluded
        if (
            obj[keys[i]] !== undefined &&
            // $FlowIssue - https://github.com/facebook/flow/issues/1015 ("symbol")
            typeof obj[keys[i]] !== 'symbol'
        ) {
            // If a property is undefined it is skipped, so checking what we added to the JSON
            // string thus far is a better option than the others that I thought of, including
            // building an array and then calling join(',') on it (wasted memory allocation).
            if (!jsonStr.endsWith('{') && !jsonStr.endsWith(',')) {
                jsonStr += ',';
            }

            jsonStr += '"' + keys[i] + '":' + actualStringify(
                obj[keys[i]],
                // Each call needs an independent copy of "seenObjects"
                new Set(seenObjects)
            );
        }
    }

    jsonStr += '}';

    return jsonStr;
};

/**
 * Inner stringify function: The "seenObjects" parameter is not visible in the public function.
 * @private
 * @param {*} obj - A value or an object.
 * @param {Set<Object>} seenObjects
 * @returns {string} Returns a JSON string
 */
function actualStringify (obj: any, seenObjects: Set<AnyObject>): string {
    let jsonStr = '';

    // Circle detection - Like the native stringify function we do not handle circles, but we want
    // to detect them early and not through a stack overflow
    if (isObject(obj)) {
        if (seenObjects.has(obj)) {
            throw new Error('Object cannot be stringified because it has a circle');
        }

        seenObjects.add(obj);
    }

    switch (Object.prototype.toString.call(obj)) {

        case '[object Array]': {
            jsonStr = '[';

            // NOTE: Before converting to a more "fancy" loop make a performance comparison
            for (let i = 0; i < obj.length; i++) {
                // Each call needs an independent copy of "seenObjects"
                jsonStr += actualStringify(obj[i], new Set(seenObjects));

                if (i < obj.length - 1) {
                    jsonStr += ',';
                }
            }

            return jsonStr + ']';
        }

        case '[object Object]': {
            // HACK/WORKAROUND for React Native and low.js bugs
            // https://github.com/facebook/react-native/issues/19594
            // https://github.com/neonious/lowjs/issues/32
            if (
                (platform === PLATFORMS.REACT_NATIVE || platform === PLATFORMS.LOW_JS) &&
                (obj instanceof Set || obj instanceof Map)
            ) {
                return actualStringify([...obj], seenObjects);
            }

            return typeof obj.toJSON === 'function' ?
                actualStringify(obj.toJSON(), seenObjects) :
                buildObjString(obj, Object.keys(obj), seenObjects);
        }

        case '[object Error]':
            // About the "keys" (2nd parameter):
            // Make sure "name", "message" and "stack" are in the array because during testing
            // Firefox did not have "stack" and the name (e.g. "TypeError" was missing too; also
            // make sure they are in the array of properties only once, that's why we go through
            // a Set object conversion and back to an array
            return buildObjString(
                obj,
                uniqueArrayFromArray([
                    // Guaranteed to be included on any platform:
                    'name', 'message', 'stack',
                    // Any additional Error object properties
                    ...Reflect.ownKeys(obj)
                ]),
                seenObjects
            );

        case '[object Function]': {
            if (platform === PLATFORMS.LOW_JS) {
                throw new Error('function.toString() unsupported on low.js');
            }

            return obj.toString();
        }

        case '[object RegExp]':
            return obj.toString();

        case '[object Date]':
            return '"' + obj.toJSON() + '"';

        case '[object Set]':
            return actualStringify([...obj], seenObjects);

        case '[object Map]':
            return actualStringify([...obj], seenObjects);

        case '[object Undefined]':
            // Same as JSON.stringify for compatibility. The special case when stringify gets
            // "undefined" as its only input is handled in the exported parent function, the
            // case where object property values are undefined is handled in buildObjString()
            return 'null';

        case '[object Symbol]':
            // Same as JSON.stringify for compatibility
            throw new Error(`Encountered symbol ${String(obj)}: Symbols are not allowed`);

        default:
            return JSON.stringify(obj);
    }
}

/**
 * A deterministic version of `JSON.stringify` that always creates the exact same string for the
 * same data. It also handles Map and Set objects for which the native method returns an empty
 * object "{}" by converting them to arrays.
 *
 * ## Features
 *
 * - Circle detection (results in an error)
 * - Determinism is achieved by sorting object keys instead of using the natural Javascript
 *   iteration sequence determined by property insertion order.
 * - Supports everything native `JSON.stringify` does, except that...
 * - Like `JSON.stringify`, ES 2015 symbols are not supported, but unlike the standard method ours
 *   will throw an error when encountering a symbol instead of quietly treating it as `undefined`.
 * - In addition stringifies functions (relying on function object's `toString()` method), `Map`
 *   and `Set` objects, `Error` objects. To recreate the original objects a _reviver_ function
 *   fill be needed for `JSON.parse` for these non-standard objects.
 * - `Map` and `Set` objects are simply represented as arrays, so the reviver function will have
 *   to know which properties are of those types. This stringifier does not add any meta
 *   information that a reviver could use to learn about such types. Since the main purpose of
 *   this function is to stringify values of ONE objects for microdata representation this is
 *   good enough. The reviver can (and does) use the type information in the ONE object recipes.
 * - Just like `JSON.stringify`, only enumerable properties are included.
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
 * See {@link https://abdulapopoola.com/2017/02/27/what-you-didnt-know-about-json-stringify/}
 * for information about some of the idiosyncrasies of JSON conversion in JavaScript.
 * @static
 * @param {*} obj - A value or an object.
 * @returns {string} Returns a JSON string
 */
export function stringify (obj: any): string {
    // Same behavior as JSON.stringify
    if (obj === undefined) {
        return obj;
    }

    // Use an inner function to hide the internal circle detection array parameter
    return actualStringify(obj, new Set());
}
