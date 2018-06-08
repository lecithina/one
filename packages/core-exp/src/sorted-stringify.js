// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const TypeChecks = require('./type-checks.js');

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isNumber = TypeChecks.isNumber;
const isFunction = TypeChecks.isFunction;
const isObject = TypeChecks.isObject;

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
        // Compatibility with JSON.stringify: object properties that are undefined or point to a
        // symbol are excluded
        if (
            obj[keys[i]] !== undefined &&
            // $FlowIssue - https://github.com/facebook/flow/issues/1015 ("symbol")
            typeof obj[keys[i]] !== 'symbol'
        ) {
            if (i > 0) {
                jsonStr += ',';
            }

            jsonStr += '"' + keys[i] + '":' + stringify(
                obj[keys[i]],
                // Each call needs an independent copy of "seenObjects"
                new Set([...seenObjects])
            );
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

        case '[object Array]': {
            jsonStr = '[';

            // NOTE: Before converting to a more "fancy" loop make a performance comparison
            for (let i = 0; i < obj.length; i++) {
                // Each call needs an independent copy of "seenObjects"
                jsonStr += stringify(obj[i], new Set([...seenObjects]));

                if (i < obj.length - 1) {
                    jsonStr += ',';
                }
            }

            return jsonStr + ']';
        }

        case '[object Object]': {
            // HACK/WORKAROUND for React Native bug
            // https://github.com/facebook/react-native/issues/19594
            if (
                StorageBase.platform === StorageBaseCommon.PLATFORMS.REACT_NATIVE &&
                (obj instanceof Set || obj instanceof Map)
            ) {
                return stringify([...obj], seenObjects);
            }

            return isFunction(obj.toJSON) ?
                stringify(obj.toJSON(), seenObjects) :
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

        case '[object Function]':
            return obj.toString();

        case '[object Date]':
            return '"' + obj.toJSON() + '"';

        case '[object Set]':
            return stringify([...obj], seenObjects);

        case '[object Map]':
            return stringify([...obj], seenObjects);

        case '[object Undefined]':
            // Same as JSON.stringify
            return 'null';

        case '[object Symbol]':
            // Same as JSON.stringify
            return 'null';

        default:
            return JSON.stringify(obj);
    }
};

/**
 * A deterministic version of `JSON.stringify` that always creates the exact same string for the
 * same data. It also handles Map and Set objects for which the native method returns an empty
 * object "{}" by converting them to arrays.
 *
 * ## Features:
 *
 * - Circle detection
 * - Determinism is achieved by sorting object keys instead of using the natural Javascript
 *   iteration sequence determined by property insertion order.
 * - Supports everything native `JSON.stringify` does
 * - In addition stringifies functions, `Map` and `Set` objects, `Error` objects. To recreate the
 *   original objects a _reviver_ function fill be needed for `JSON.parse` for these non-standard
 *   objects.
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
 * @param {*} obj A value or an object.
 * @returns {string} Returns a JSON string
 */
module.exports.stringify = function (obj: any): string {
    // Same behavior as JSON.stringify
    if (obj === undefined) {
        return obj;
    }

    // Use an inner function to hide the internal circle detection array parameter
    return stringify(obj, new Set());
};
