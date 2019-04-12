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

import type {AnyObject, Null} from '../core-types.js';

import {uniqueArrayFromArray} from './function.js';
import {getObjTypeName, isFunction, isObject, isSymbol} from './type-checks.js';

/**
 * Internal JSON string build function for (pure) objects and for Error objects (common code
 * except for the way to find the object keys, Object.keys() vs. Reflect.ownKeys())
 * @private
 * @param {Object} obj
 * @param {Array<string>} keys - MUTATED (sorted in place)
 * @param {Set<Object>|null} seenObjects - This is set to `null` when the `obj` parameter is not
 * an object.
 * @returns {string}
 */
const buildObjString = (
    obj: $ReadOnly<AnyObject>,
    keys: Array<string>,
    seenObjects: Null<Set<AnyObject>>
): string => {
    keys.sort();

    let jsonStr = '{';

    for (let i = 0; i < keys.length; i++) {
        // Compatibility with JSON.stringify: object properties that are undefined or point to a
        // symbol are excluded
        if (obj[keys[i]] !== undefined && !isSymbol(obj[keys[i]])) {
            // If a property is undefined it is skipped, so checking what we added to the JSON
            // string thus far is a better option than the others that I thought of, including
            // building an array and then calling join(',') on it (wasted memory allocation).
            if (!jsonStr.endsWith('{') && !jsonStr.endsWith(',')) {
                jsonStr += ',';
            }

            jsonStr += '"' + keys[i] + '":' + actualStringify(
                obj[keys[i]],
                // BRANCHING: Each item creates a different branch and therefore needs a
                // copy, otherwise the branches would detect objects in another branch which
                // are not a circle.
                // Optimization: The (expensive) clone operation is only needed for objects.
                isObject(obj[keys[i]]) ? new Set(seenObjects) : null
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
 * @param {Set<Object>|null} seenObjects - This is set to `null` when the `obj` parameter is not
 * an object
 * @returns {string} Returns a JSON string
 */
function actualStringify (obj: any, seenObjects: Null<Set<AnyObject>>): string {
    let jsonStr = '';

    // Circle detection - Like the native stringify function we do not handle circles, but we want
    // to detect them early and not through a stack overflow.
    // "null" is used as part of an optimization: When the value is an object (or array) we will
    // need to clone seenObjects for very sub-item (if it is an object). If it is a simple value it
    // is not used at all and cloning the Set would be useless. So if seenObjects is null there
    // already was an isObject check before the recursive call to this function.
    if (seenObjects !== null) {
        // obj is an object and not a simple value, and it could lead to a circle through its
        // sub-items (array items or object properties can be objects we already encountered)
        if (seenObjects.has(obj)) {
            throw new Error('Object cannot be stringified because it has a circle');
        }

        seenObjects.add(obj);
    }

    // Extra variable to make it available for error messages
    const typeName: string = getObjTypeName(obj);

    switch (typeName) {

        case 'Array': {
            jsonStr = '[';

            // NOTE: Before converting to a more "fancy" loop make a performance comparison
            for (let i = 0; i < obj.length; i++) {
                // Each call needs an independent copy of "seenObjects"
                jsonStr += actualStringify(
                    obj[i],
                    // BRANCHING: Each item creates a different branch and therefore needs a
                    // copy, otherwise the branches would detect objects in another branch which
                    // are not a circle.
                    // Optimization: The (expensive) clone operation is only needed for objects.
                    isObject(obj[i]) ? new Set(seenObjects) : null
                );

                if (i < obj.length - 1) {
                    jsonStr += ',';
                }
            }

            return jsonStr + ']';
        }

        case 'Object':
            // 1. toJSON() does *not* have to return a string, so its return value still has to be
            //    stringified. However, it can be anything so we have to call the main stringifier
            //    can can't call buildObjString in case toJSON() does not return an object.
            //    https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify#toJSON()_behavior

            // 2. Note about circle detection: The object returned by toJSON() will probably be a
            //    new (but identical) one each time so circle detection would fail, but it was
            //    already done before we get here using the original object.
            return isFunction(obj.toJSON) ?
                actualStringify(obj.toJSON(), seenObjects) :
                buildObjString(obj, Reflect.ownKeys(obj), seenObjects);

        case 'Error':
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

        case 'RegExp':
            return obj.toString();

        case 'Date':
            return '"' + obj.toJSON() + '"';

        case 'Set':
            return actualStringify(Array.from(obj), seenObjects);

        case 'Map':
            return actualStringify(Array.from(obj), seenObjects);

        case 'Null':
        case 'Undefined':
            // Same as JSON.stringify for compatibility. The special case when stringify() gets
            // "undefined" as input is handled in the exported parent function, the case where
            // object property values are undefined is handled in buildObjString()
            return 'null';

        case 'Function':
            return '[FUNCTION]' + obj.toString();
            // throw new TypeError(`Function cannot be stringified: function name "${obj.name}"`);

        // case 'Function':
        case 'Promise':
        case 'Symbol':
            throw new Error(`${typeName}s are not allowed: ${String(obj)}`);

        default:
            // All simple types incl. special values such as NaN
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
export function stringify (obj: mixed): string {
    if (obj === undefined) {
        // Flow type HACK: we don't document that "undefined" can be returned because we try to
        // prevent it from happening in the first place by not allowing it as input type, but if
        // it should happen - Flow types can be ignored after all - the behavior should to be
        // same as JSON.stringify.
        return (obj: any);
    }

    // Use an inner function to hide the internal circle detection array parameter
    return actualStringify(
        obj,
        isObject(obj) ? new Set() : null
    );
}
