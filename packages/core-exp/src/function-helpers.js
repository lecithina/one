// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/*
 * Last version of this module before deletion, with only a debounce() function:
 * https://github.com/winpuc/one/blob/fadf88d2a1751a07c194ba346e0b9f2e553bbeee/src/function-helpers.js
 * Look there if debounce() is needed. Use case for debounce, and debounce() vs throttle():
 * http://drupalmotion.com/article/debounce-and-throttle-visual-explanation
 */

import type {V} from './type-checks';

/**
 * This function creates an asynchronous wrapper (function) that catches exceptions thrown by the
 * function and reports them through a callback function. Optionally it rethrows the intercepted
 * exception.
 *
 * ## Two different use cases
 *
 * 1. A t-pipe (like
 *    [the "tee" Unix command]{@link https://en.wikipedia.org/wiki/Tee_(command)})
 *    where we intercept the exception to send it to a 3rd party that otherwise would not see the
 *    error through a callback function, but then rethrow the exception so that the function's
 *    parent (caller) does not notice the interception.
 *
 * 2. Functions that run decoupled from the code that started the, for example through
 *    `setTimeout`. They have no parent, if they throw the exception would immediately end up
 *    with the runtime. The wrapper catches the exception and redirects the error object to a
 *    callback.
 *
 * ## Explanation
 *
 * The structure of this function is a function that returns a function that returns a function:
 *
 * ```js
 * ((Error) => void, ?boolean) => (Function) => (...args) => any
 * ```
 *
 * The first function takes a callback to be invoked each time there is an error, which receives
 * the `Error` object as its single argument.
 *
 * 1. The second function receives the function that should be wrapped.
 *
 * 2. The first function is the wrapped function, which is used in place of the original function.
 *
 * 3. Those three steps are potentially located in very different places/modules.
 *
 * Functions returning functions are a method to cross-connect different places in modules
 * independent of their lexical hierarchy. Imagine a traveler wandering to many different
 * places, collecting data and learning new methods, and at the end, after coming back home,
 * putting it all together, using the new methods learned on the journey and the information
 * collected in the many places they visited to create something new in the final location.
 *
 * Our scenario is that you have one error callback function to collect errors from several
 * functions that you don't invoke but that you control (for example, our chum-exporter service
 * functions are even invoked from an external 3rd party, but the exporter as the "manager" of
 * the "employees" (the service functions) should be informed, not the "customer" who placed
 * an order (the remote instance).
 *
 * That single callback is used to collect errors from several functions, and each of the
 * functions are expected to be called many times.
 *
 * Our scenario would look like this:
 *
 * 1. ONE TIME: The onError callback is provided (you get a new function for step 2). Since this
 *    step is performed only once you get one partially applied function back that can now be
 *    used for all service functions.
 *
 *    ```js
 *    // Create a wrapper and an error callback function one time
 *    const errorWrapper = FunctionHelpers.createAsyncErrorWrapper(
 *        error => console.log(error)
 *    );
 *    ```
 *
 * 2. MANY TIMES: You can use the error wrapper function created in step 1. many times, for as
 *    many functions as you like. The function that is to be watched for errors is provided as
 *    the single argument for the 2nd step. This yields a wrapped function that functions just
 *    like an unwrapped one, except that errors are sent to the `onError` function provided in
 *    step 1., after which they are rethrown if `rethrow` was set to `true`.
 *
 *    ```js
 *    // Apply the wrapper to many functions
 *    const wrappedFunction1 = errorWrapper(myFunction1);
 *    const wrappedFunction2 = errorWrapper(myFunction2);
 *    ```
 *
 * 3. MANY MANY(!) TIMES: The respective wrapped function is called many times (in our
 *    chum-exporter service function example, to respond to requests by the remote instance,
 *    e.g. to send a file). Only if there is an error does the presence of the wrapper around the
 *    original function have any impact.
 *
 *    ```js
 *    // Use the wrapped functions many, many times
 *    myArray1.map(val => wrappedFunction1(val));
 *    ...
 *    const someResult1 = wrappedFunction2(...arguments1);
 *    const someResult2 = wrappedFunction2(...arguments2);
 *    ```
 *
 * ## Example of usage in One
 *
 * Module {@link module:chum-exporter|chum-exporter's} service functions provided to a remote
 * instance through a websocket-promisifier controlled connection. The caller of the function is
 * the websocket-promisifier, which when it gets a rejected promise returns a generic error message
 * to the remote instance. We create a T-pipe like mechanism to also send the error to the main
 * exporter function's promise, which in turn is used to inform the overall Chum parent module
 * that a service requested by the remote instance had a problem.
 *
 * @param {function(Error)} onError Callback function to receive the error object
 * @param {boolean} [rethrow=false] Should the error be rethrown after the interception?
 * @returns {function(Function):function(*):Promise<*>} Returns a function that takes a function
 * (synchronous or asynchronous) as argument, which has been wrapped by a try/catch
 */
module.exports.createAsyncErrorWrapper = (
    onError: (Error) => void,
    rethrow: boolean = false
) => (
    fn: (...args: Array<*>) => *
) => async (
    ...args: Array<*>
): Promise<*> => {
    try {
        // The silly-looking "await" enables the try/catch for the promise
        return await fn(...args);
    } catch (err) {
        err.stack += (new Error()).stack;
        onError(err);

        if (rethrow) {
            throw err;
        }
    }
};

/**
 * Takes a function and returns a wrapped function that caches the results of the given function.
 * @param {Function} fn The function whose results are to be cached
 * @param {Function} [keyFunc] An optional function that receives the arguments as an array
 * parameter to create a key for the cache. By default the first argument to the `fn` function
 * is used, or number 0 as default value if the function did not receive any arguments. Since the
 * cache is a `Map` object types other than strings can be used, but if the type is an object
 * remember that it must be the exact same object (memory reference) to get the cached result.
 * @returns {Function} Returns a function that returns the cached result if it is available,
 * otherwise it runs the supplied function
 */
module.exports.memoize = function <T> (
    fn: (*) => T,
    keyFunc: (Array<*>) => mixed = args => Array.isArray(args) ? args[0] : 0
): () => T {
    const cache: Map<mixed, T> = new Map();

    return (...args): T => {
        const hashKey: mixed = keyFunc(args);
        const cachedResult: V<T> = cache.get(hashKey);

        if (cachedResult === undefined) {
            const result: T = fn(...args);
            cache.set(hashKey, result);
            return result;
        } else {
            return cachedResult;
        }
    };
};
