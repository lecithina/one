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
 * A "naked" promise that has no function body but is instead controlled from the outside,
 * because we also provide references to those normally internal promise resolution functions.
 * @typedef {Object} TrackingPromiseObj
 * @property {Promise} promise <i>Note: The promise also provides a `finally` method</i>
 * @property {function(*)} resolve The `resolve` method of the promise
 * @property {function(Error)} reject The `reject` method of the promise
 */
import type {Void} from './type-checks';

/**
 * See {@link createTrackingPromise}
 * @typedef {Object} TrackingPromiseObj
 * @property {Promise.<*>} promise The tracking promise
 * @property {function(*)} resolve The method that resolves the tracking promise
 * @property {function(Error)} reject The method that rejects the tracking promise
 */
export type TrackingPromiseObj<T> = {|
    promise: Promise<T>,
    resolve: (result: Promise<T> | T) => void,
    reject: (error: Error) => void
|};

const MessageBus = require('./message-bus.js').create('promise-helpers');

/**
 * This function returns a promise that resolves after `delay` milliseconds. It resolves with
 * the `passThroughArg`, if one is supplied, or undefined if none is supplied. Example use
 * case: In an IMAP message retrieval application we use this function to create a delay between
 * retries after disconnects from the IMAP server to avoid triggering an alert on the server for
 * too many and too frequent connections.
 * @param {number} delay Delay in milliseconds before the returned promise resolves
 * @param {*} [passThroughArg] Pass-through argument to resolve with, can be used to insert "wait()"
 * in a chain to pass through a value to the next promise function.
 * @returns {Promise.<*>}
 */
module.exports.wait = function <T> (delay: number, passThroughArg: T): Promise<T> {
    return new Promise((resolve): void => {
        setTimeout(resolve, delay, passThroughArg);
    });
};

const wait = module.exports.wait;

/**
 * This function delivers a rejection if a given promise does not resolve or reject within the
 * given time. The advantage of using this function over using a Promise.race() of ones promise
 * against the promise-helper wait() function above is that it cancels the timer if the promise
 * resolves before the timer fires. While a lingering timer has no influence on the value of the
 * promise a program won't end as long as there are timers still running - so if you have a
 * long-running timeout your app will be running for at least that long, even if it is actually
 * finished a split second later. Canceling the timer prevents that problem with negligible
 * effort and no other side-effects.
 *
 * <b>IMPORTANT:</b> A timeout does not cancel the function that created the promise! It merely
 * returns the rejection from the timeout instead of waiting for the result of the original promise.
 *
 * @param {number} [delay=0] Timeout in milliseconds. If the promise from the function has not
 * resolved by then we return a rejected promise. If the value is undefined or 0 the given
 * promise will be returned right away and no timeout will be run to race against the promise.
 * @param {Promise} promise The promise that the timeout (if one is given) is applied to.
 * @param {string} [txt=''] Text to include in the Error message after a timeout
 * @returns {Promise} The given promise
 */
module.exports.timeout = async function <T> (
    delay: number = 0,
    promise: Promise<T>,
    txt?: string = ''
): Promise<T> {
    if (delay === 0) {
        return promise;
    } else {
        const errorMsg: string = `Timeout: ${txt}`;

        try {
            // The silly-looking "await" enables the try/catch for this promise
            return await Promise.race([
                promise,
                wait(delay).then(() => Promise.reject(new Error(errorMsg)))
            ]);
        } catch (err) {
            // Just an aside: If it's a timeout error the stack already has this location.
            if (err.message !== errorMsg) {
                err.stack += (new Error()).stack;
            }

            throw err;
        }
    }
};

/**
 * CURRENTLY UNUSED
 *
 * Promises are missing an "any" function that resolves with the first success of any of the
 * given promises, and fails if all promises fail.
 * Note: I tried "fancier" versions of Promise.any that can be found on the web. They had issues
 * and were less readable. I create an additional promise which is a little bit of waste but I
 * prefer that for clarity, time is no issue anyway since async code is used for slow I/O
 * operations.
 * @param {Promise[]} promises An array of promises only one of which needs to succeed for overall
 * success.
 * @returns {Promise.<*>} Returns a promise that resolves with the result of the first resolving
 * promise, or rejects once all of them have rejected. In the rejected case the individual
 * rejections remain hidden, we instead return our own generic reject reason.
 */
// module.exports.anyPromise = function (promises: Array<Promise<*>>): Promise<*> {
//     return new Promise((resolve, reject): void => {
//         // By counting _down_ I can easily compare with 0 instead of triggering a computation
//         // for the .length property. A micro-optimization that really does not matter because
//         // using a native Promise is slow compared to that, and the loop will likely always be a
//         // very short one.
//         let pending: number = promises.length;
//
//         promises.forEach((promise: Promise<*>): void => {
//             promise
//             // Key to how this works: Only the *first* call to resolve or reject matters, any
//             // subsequent calls have no effect. Also: keep in mind that this resolve() function
//             // is the one from the promise created in this function, the one the caller of
//             // anyPromise() is holding. So if *any* of the promises in array "promises" succeeds
//             // then the local promise's resolve() is called.
//             .then(resolve)
//             // On the other hand, reject() is basically disabled by the countDown,
//             // and can only be called if each and every one of the promises in the
//             // given array fails.
//             .catch((err: Error) => {
//                 pending -= 1;
//                 if (pending === 0) {
//                     // Create a new error message - because which one of the failed promises
//                     // would we use instead? Collect them? Probably useless effort, so instead
//                     // just create our own error message. Using this function shows errors are
//                     // expected, so knowing the message(s) is unlikely to have any benefit.
//                     reject(new Error('Cannot get fulfillment value from any promise'));
//                 }
//             });
//         });
//     });
// };


/**
 * Make sure the given functions are executed <b>sequentially</b>. It will work for any
 * function. The first function gets executed immediately, the rest is chained one by one and -
 * since these are promises - each of the functions executes in a different iteration of the
 * Javascript event loop even if the given functions are synchronous.
 * <i>Note:</i> If any promise in the chain is rejected (directly or by throwing an error)
 * <i>subsequent functions are not impacted and will still be run</i>! The serializer's function
 * merely is to ensure that none of the given functions are ever being executed at the same time.
 * @private
 * @param {...Function} functions Functions that return promises or values, in the latter case
 * the values are wrapped in a promise.
 * @returns {Promise.<*>} Returns the last promise added to the chain. Anything attached via
 * .then(..) to the returned promise is guaranteed to execute only after everything in the chain
 * has been executed.
 */
const serialize = function <T> (...functions: Array<(...args: any) => Promise<T>>): Promise<T> {
    // Get and EXECUTE the first function to make it the start of the chain. If it does not return
    // a promise the returned value will be turned into one below.
    // No try/catch plus "await" here even though we expect this to be an async function: This
    // function is only called by "serializeWithType" so the call hierarchy is clear anyway.
    let p = functions.shift()();

    // If the function did not produce a "thenable", convert its result to a promise. Checking for
    // "object" first solves the problem of the user function returning a falsy value.
    if (typeof p !== 'object' || typeof p.then !== 'function') {
        p = Promise.resolve(p);
    }

    // We will return the actual (promise-) value <i>before</i> possible rejections are stripped
    // below: Stripping rejections is essential when we get multiple functions, since we
    // declared the purpose of serialization merely is to ensure they are not executed at the
    // same time - the functions themselves are <i>not</i> considered a chain though! The
    // serialization often is for technical reasons, not logical ones. Therefore we will not
    // stop the chain we produce for serialization when a member rejects!
    let lastPromise: Promise<any> = p;

    // We cannot let a rejected promise interrupt the entire chain: Serialization is meant to
    // ensure those operations happen in sequence and not in parallel, but the functions
    // (promises) may be otherwise completely unrelated. For example, they may all be using the
    // same resource (e.g. storage) but come from completely different "threads". So ignoring
    // rejected promises here has nothing to do with what goes on where those promises are
    // actually created and used, which is why we insert the catch() only here, internally. The
    // promises returned by the serializer remain uncaught!
    // NOTE: However, this may lead to the system not reporting an uncaught promise
    // Flow issue: https://github.com/facebook/flow/issues/3928
    // If I add a type and write (err: Error) Flow thinks the Error object can be returned to
    // the caller simply because temporarily the variable "p" has such a value. But the code
    // ensures this never happens.
    p = p.catch((err: Error) => {
        err.stack += (new Error()).stack;
        return err;
    });

    while (functions.length > 0) {
        p = p.then(functions.shift());

        // See the comment above the same statement just above the while-loop for the same
        // statements.
        lastPromise = p;
        p = p.catch((err: Error) => {
            err.stack += (new Error()).stack;
            return err;
        });
    }

    return lastPromise;
};

/**
 * Store a promise for a given type (string). All promises of the same type are chained to the
 * previous one.
 * @private
 * @type {Map.<string, Promise>}
 */
const promiseTypes: Map<string, Promise<any>> = new Map();

/**
 * Make sure the given functions are executed <b>sequentially</b>. The "type" argument means we
 * can add functions later, even much later and from a completely different location in the
 * code. The purpose may be to coordinate access to a shared external resource without having to
 * know which part of the code uses it.
 * We remember the chain we build for that given type string. If there is more than one function
 * in the argument list we serialize them in the specified order.
 * <i>Note:</i> If any promise in the chain is rejected (directly or by throwing an error)
 * <i>subsequent functions are not impacted and will still be run</i>! The serializer's function
 * merely is to ensure that none of the given functions are ever being executed at the same time.
 * @param {string} type The given promise-producing functions are serialized together with any
 * other ones we may already have serialized previously under the given `type` string.
 * @param {...Function} functions Functions that return promises or values, in the latter case
 * the values are wrapped in a promise to be serializable. <b>That means synchronous functions will
 * become asynchronous.</b>
 * @returns {Promise.<*>} Returns the last promise added to the chain. Anything attached via
 * .then(..) to the returned promise is guaranteed to execute only after the chain is completed.
 */
module.exports.serializeWithType = async function <T> (
    type: string,
    ...functions: Array<(...args: any) => Promise<T>>
): Promise<T> {
    let p: Void<Promise<*>> = promiseTypes.get(type);

    if (p instanceof Promise) {
        // Add new elements to an existing serialization chain's last promise-producing element.
        // They may all have resolved already or not, the promises take care of that for us.
        // "serialize" expects only functions so we have to wrap the last promise in one - it
        // will immediately be unwrapped by serialize(), which executes the first function, before
        // adding the new function(s) to the chain. This function-returning function fixes p in
        // its scope, so that the function it creates always returns the current value of p.
        p = serialize((pp => () => pp)(p), ...functions);
    } else {
        // There are no previous elements in this chain.
        p = serialize(...functions);
    }

    // Remember the last promise in the chain
    promiseTypes.set(type, p);

    try {
        // The silly-looking "await" enables the try/catch for this promise
        return await p;
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * Unlike Promise.all() settle() returns an array of <b>all</b> values - resolved or rejected.
 * This means if the return value is used in a promise chain it will never return a rejected
 * promise, always an array of values. What those values are depends on what the individual
 * promises it received resolved with. The function waits until all promises it was given have
 * resolved or rejected.
 * @param {Promise[]} promises An array of Promise objects
 * @returns {Promise.<Array.<(*|Error)>>} <b>This promise always resolves</b> no matter the results
 * of the given promises. It returns resolved as well as rejected promise values as plain values.
 * Rejected promises contribute whatever value they were rejected with - which ideally is an Error
 * object.
 */
module.exports.settleParallel = function <T> (promises: Promise<T>[]): Promise<Array<T | Error>> {
    // Note that this promise never rejects (so, no try/catch and "await" to add to the async.
    // stack trace is necessary or useful - for the whole thing)
    return Promise.all(
        // Resolving promises remain unchanged, rejecting promises are turned into ones resolving
        // with the rejection value - which should be an object that is an instance of "Error".
        promises.map(
            async p => {
                try {
                    return await p;
                } catch (err) {
                    err.stack += (new Error()).stack;
                    // NOTE: No "throw" but a regular value return statement!
                    return err;
                }
            }
        )
    );
};

/**
 * The function returning a promise is executed again when the promise rejects until it either
 * resolves or the maximum number of retries is reached.
 * @param {Function} fn A function returning a promise
 * @param {number} [delay=600] Delay between retries in milliseconds
 * @param {number} [retries=3] How many times to retry
 * @param {number} [delayMultiplier=2] The delay is multiplied by this number at each attempt
 * @returns {Promise.<*>} Resolves with whatever the given function fn returns
 */
module.exports.retry = async function <T> (
    fn: (...args: any) => Promise<T>,
    {
        // Defaults when an object is provided but not all properties
        delay = 600,
        retries = 3,
        delayMultiplier = 2
    }: {delay?: number, retries?: number, delayMultiplier?: number} = {
        // Defaults when no object is provided at all
        delay: 600,
        retries: 3,
        delayMultiplier: 2
    }
): Promise<T> {
    // Deliberately outside the promise: This should happen during development only because this
    // is "static", not dependent on user data, and a forgotten catch() could lead to an error
    // raised inside the promise to be silently dropped.
    if (typeof fn !== 'function') {
        throw new TypeError(`Parameter must be a function but is ${typeof fn}`);
    }

    const retryFn = async (delay: number, retries: number): Promise<T> => {
        try {
            return await fn();
        } catch (err) {
            if (retries > 0) {
                MessageBus.send('debug', 'Retries left: ' + String(retries), err);

                await wait(delay * delayMultiplier);

                return retryFn(delay * delayMultiplier, retries - 1);
            } else {
                // Async. stack trace info is added in the outer "retry" function
                throw err;
            }
        }
    };

    try {
        return await retryFn(delay, retries);
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }
};

/**
 * If the platform dos not yet have Promise.prototype.finally create a Promise.finally() function
 * for a given promise (not on Promise.prototype, it's only for our tracking promises).
 * @private
 * @param {Promise.<T>} promise
 * @returns {function(*): Promise<T>}
 */
const createFinallyFn = <T> (
    promise: Promise<T>
) => async (
    fn: Function
): Promise<T> => {
    try {
        await promise;
    } catch (ignore) {
        // ...
    } finally {
        await fn();
    }

    return promise;
};

/**
 * This function adds a `finally()` method to a promise object (only to one individual promise
 * object, not to the global Promise.prototype). **It mutates the given promise object!**
 * Methods `then()` and `catch()` are intercepted too, to add the same finally() method to the
 * promises returned by those functions. This hack will be removed when all supported platforms
 * implement `Promise.prototype.finally` natively. We only support and use it for "tracking
 * promises".
 * @private
 * @param {Promise.<*>} promise MUTATED Methods added and methods intercepted
 * @returns {undefined} Returns nothing
 */
const addFinallyMethodToPromiseObject = function <T> (promise: Promise<T>): void {
    // $FlowExpectedError - Assignment to "finally"
    promise.finally = createFinallyFn(promise);

    const originalThen = promise.then.bind(promise);

    // $FlowExpectedError - Assignment to "then"
    promise.then = (onFulfilled: ?Function, onRejected?: Function): Promise<T> => {
        const p: Promise<T> = originalThen(onFulfilled, onRejected);
        // $FlowExpectedError - Assignment to "finally"
        p.finally = promise.finally;
        return p;
    };

    const originalCatch = promise.catch.bind(promise);

    // $FlowExpectedError - Assignment to "catch"
    promise.catch = (onRejected: Function): Promise<T> => {
        const p: Promise<T> = originalCatch(onRejected);
        // $FlowExpectedError - Assignment to "finally"
        p.finally = promise.finally;
        return p;
    };
};

/**
 * This function creates a "passive tracking promise".
 *
 * ## Explanation
 *
 * Normally promises control all the code that produces their success or failure result. This
 * tracking promise however does not.
 *
 * Tracking promises are useful when a "3rd party" otherwise not involved with direct control
 * wants to know the final outcome of an asynchronous procedure. For example, if we have a
 * stream the code controlling the stream will not use a promise. There may however be a 2rd
 * party that only wants to know when the stream ends but does not care what happens during the
 * stream.
 *
 * While we could expose the details of the stream, the "error" event and the "finish" (or
 * "end") events, for example, we find it much more convenient and also a nice abstraction
 * across more than just streams to use this <i>tracking promise</i> device.
 *
 * Errors reported through the tracking promise also may not be the actual errors but a generic
 * one, after all, code using the tracking promise is not involved in any details.
 *
 * The procedure to create a tracking promise is bloody: The visceral functions usually hidden
 * deep inside the promises's peritoneum are forcefully exposed to the outside, one might say the
 * whole promise is turned inside out. We know this is not "standard" but after giving it a lot
 * of thought we still find the concept appealing.
 *
 * ## Reasons for a tracking promise:
 *
 * - Hide internals: Is it an event based process like a stream, or something completely custom?
 *   It does not matter, if it fits the pattern "some async. process we are not involved in but
 *   would like to know when it ends - transmitting a result or failure is an additional feature.
 *
 * - Code that already uses promises or async/await to coordinate asynchronous activities can
 *   seamlessly use the promise instead of having extra (non-promise) code mixed with the
 *   promise-based one.
 *
 * - Tracking promises are used in place of events (error, end) or callbacks. When the asynchronous
 *   process uses those, but the code that wants either or both of 1) synchronization and 2) the
 *   result (success value, error) without controlling the process (in which case there would be
 *   no choice) may prefer a promise.
 *
 * ## When <i>not</i> to use a tracking promise:
 *
 * - The code that wants to use a tracking promise is actually directly responsible for the
 *   asynchronous process. In that case it should use the actual constructs (e.g. events).
 *
 * - When it doesn't feel right :-)
 *
 * ## Usage
 *
 * This function returns the promise as well as its resolve/reject callbacks, normally hidden
 * inside the promise and used by code normally run through the promise, which a tracking
 * promise does not have.
 *
 * You keep the promise and give the resolve/reject callbacks to the function that you want to
 * track, where previously you would have gotten an event emitter to subscribe to or given a
 * callback function to. That code, instead of emitting an event or calling your callback
 * function, now calls the resolve or the reject callback of the promise.
 *
 * @returns {TrackingPromiseObj} Returns an object with the tracking promise and its `resolve`
 * and `reject` methods
 */
module.exports.createTrackingPromise = function <T> (): TrackingPromiseObj<T> {
    // The variables will immediately be assigned to just below when the newly created promise
    // synchronously executes the function it is given. Reminder: Promise creation itself is
    // synchronous - only the resolution and of course any asynchronous functions are
    // asynchronous. If we were to wait for the resolution of the promise it would not happen in
    // this "tick" of the Javascript runtime even if the promise contained no asynchronous code,
    // but the promise function itself is run synchronously in the current tick!
    let resolver: (result: Promise<T> | T) => void;
    let rejecter: (error: Error) => void;

    // TRACKING PROMISE (passive)
    // Note that the promise is "bare metal", it does not have any code apart from what is
    // needed to export its internal resolve/reject callbacks.
    const promise: Promise<T> = new Promise((resolve, reject): void => {
        resolver = resolve;
        rejecter = reject;
    });

    // TODO HACK - remove when Promise.prototype.finally is available on all our platforms. The
    // official spec-conform polyfill is HUGE, we only need this one tiny thing.
    if (Promise.prototype.finally === undefined) {
        addFinallyMethodToPromiseObject(promise);
    }

    // Flow insists - but we know that the PROMISE CREATION ABOVE IS SYNCHRONOUS! The
    // resolve/reject functions are created synchronously.
    if (!resolver || !rejecter) {
        throw new Error('resolve or reject function were not created');
    }

    // noinspection JSUnusedAssignment
    return {
        promise,
        resolve: resolver,
        reject: rejecter
    };
};
