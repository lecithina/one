"use strict";

var _chai = require("chai");

var _function = require("../lib/util/function.js");

var _promise = require("../lib/util/promise");

describe('Function helpers tests', () => {
  it('Should flatten arrays (depth=1)', () => {
    (0, _chai.expect)((0, _function.flat)([1, 2, 3, [1, 2, 3, 4, 5], 6, 7, [1, 2, 3], 8, 9])).to.deep.equal([1, 2, 3, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 8, 9]);
    (0, _chai.expect)((0, _function.flat)([1, 2, 3, [1, 2, 3, 4, 5, [1, 2, 3]], 6, 7, [1, 2, 3], 8, 9])).to.deep.equal([1, 2, 3, 1, 2, 3, 4, 5, [1, 2, 3], 6, 7, 1, 2, 3, 8, 9]);
    (0, _chai.expect)((0, _function.flat)([123, [1, 2, 5, [1, [1, 2, 3], 2, 3]], 6, 7, [1, 2, 3], 8, 9], 10)).to.deep.equal([123, 1, 2, 5, 1, 1, 2, 3, 2, 3, 6, 7, 1, 2, 3, 8, 9]);
    const N = [100, 1000, 10000, 100000, 1000000];
    const testArrays = [];
    const lengths = [...N];

    for (let m = 0; m < N.length; m++) {
      const arr = new Array(N[m]);
      testArrays.push(arr);

      for (let i = 0; i < N[m]; i++) {
        const r = Math.random() * N[m];

        if (r < N[m] / 10) {
          const n = Math.round(Math.random() * 20);
          arr[i] = new Array(n).fill(Math.random() * N[m]);
          lengths[m] += n - 1;
        } else {
          arr[i] = r;
        }
      }
    }

    for (let m = 0; m < N.length; m++) {
      (0, _chai.expect)((0, _function.flat)(testArrays[m]).length).to.equal(lengths[m]);
    }
  });
  it('Should create arrays without duplicates', () => {
    (0, _chai.expect)((0, _function.uniqueArrayFromArray)([1, 2, 88, 3, 1, 2, 3, 4, 5, 6, 88, 7, 1, 2, 3, 8, 9, 88])).to.deep.equal([1, 2, 88, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('Should create one array from a list of arrays', () => {
    (0, _chai.expect)((0, _function.concatArrays)([1, 2, 88], [3], [1, 2, 3, 4, 5, 6, 88, 7, 1, 2], [3, 8, 9, 88])).to.deep.equal([1, 2, 88, 3, 1, 2, 3, 4, 5, 6, 88, 7, 1, 2, 3, 8, 9, 88]);
    (0, _chai.expect)((0, _function.concatArrays)([1, 2, 88], [], [3], [])).to.deep.equal([1, 2, 88, 3]);
    (0, _chai.expect)((0, _function.concatArrays)([1, 2, 88], undefined, [3, undefined])).to.deep.equal([1, 2, 88, 3, undefined]);
    (0, _chai.expect)((0, _function.concatArrays)([1, 2, 88], 42, 42, [3])).to.deep.equal([1, 2, 88, 42, 42, 3]);
  });

  function func(n) {
    if (n < 10) {
      return Promise.resolve(n);
    } else if (n < 20) {
      return Promise.reject(new TypeError('I am a failed promise!'));
    }

    throw new TypeError('Boo!');
  }

  it('Should create an async. error wrapper function that rethrows', async () => {
    let error = null;

    function onError(err) {
      error = err;
    }

    const errorWrapper = (0, _function.createRethrowingAsyncErrorWrapper)(onError);
    const wrappedFunc = errorWrapper(func);
    (0, _chai.expect)((await wrappedFunc(5))).to.equal(5);
    (0, _chai.expect)(error).to.be.null;
    const r1 = await wrappedFunc(15).catch(err => ({
      isError: err instanceof Error,
      msg: err.message
    }));
    (0, _chai.expect)(r1).to.deep.equal({
      isError: true,
      msg: 'UFU-RAEW: Error\nOriginal message: I am a failed promise!'
    });
    (0, _chai.expect)(error).to.be.instanceof(Error);
    (0, _chai.expect)(error.message).to.equal('UFU-RAEW: Error\nOriginal message: I am a failed promise!');
    error = null;
    const r2 = await wrappedFunc(25).catch(err => ({
      isError: err instanceof Error,
      msg: err.message
    }));
    (0, _chai.expect)(r2).to.deep.equal({
      isError: true,
      msg: 'UFU-RAEW: Error\nOriginal message: Boo!'
    });
    (0, _chai.expect)(error).to.be.instanceof(Error);
    (0, _chai.expect)(error.message).to.equal('UFU-RAEW: Error\nOriginal message: Boo!');
  });
  it('Should create an async. error wrapper function that never throws', async () => {
    let error = null;

    function onError(err) {
      error = err;
    }

    const errorWrapper = (0, _function.createNeverFailAsyncErrorWrapper)(onError);
    const wrappedFunc = errorWrapper(func);
    (0, _chai.expect)((await wrappedFunc(5))).to.be.undefined;
    (0, _chai.expect)(error).to.be.null;
    const r1 = await wrappedFunc(15).catch(_err => true);
    (0, _chai.expect)(r1).to.be.undefined;
    (0, _chai.expect)(error).to.be.instanceof(Error);
    (0, _chai.expect)(error.message).to.equal('UFU-NFEW: Error\nOriginal message: I am a failed promise!');
    error = null;
    const r2 = await wrappedFunc(25).catch(_err => true);
    (0, _chai.expect)(r2).to.be.undefined;
    (0, _chai.expect)(error).to.be.instanceof(Error);
    (0, _chai.expect)(error.message).to.equal('UFU-NFEW: Error\nOriginal message: Boo!');
  });
  it('Should memoize a function', () => {
    function randomFunc(_id) {
      return Math.round(Math.random() * 1000);
    }

    function getTime() {
      return Date.now();
    }

    const memoizedRandomFunc = (0, _function.memoize)(randomFunc);
    const memoizedGetTimeFunc = (0, _function.memoize)(getTime);
    const firstRunVal = memoizedRandomFunc(1);
    const firstRunTime = memoizedGetTimeFunc();

    for (let i = 0; i < 20; i++) {
      (0, _chai.expect)(memoizedRandomFunc(1)).to.equal(firstRunVal);
      (0, _chai.expect)(memoizedGetTimeFunc()).to.equal(firstRunTime);
    }

    (0, _chai.expect)(memoizedRandomFunc(2)).to.not.equal(firstRunVal);
  });
  it('Should throttle a function', async function () {
    this.timeout(4000);
    const executionTimes = [];
    let timeOfLastExecution = Date.now();

    function testFn() {
      const previousExecutionTime = timeOfLastExecution;
      timeOfLastExecution = Date.now();
      executionTimes.push(timeOfLastExecution - previousExecutionTime);
    }

    const DELAY = 50;
    const {
      throttled
    } = (0, _function.throttleWithFixedDelay)(testFn, DELAY);

    for (let i = 0; i < 200; i++) {
      await (0, _promise.wait)(1);
      throttled();
    }

    await (0, _promise.wait)(2 * DELAY);
    executionTimes.forEach(time => (0, _chai.expect)(time).to.be.within(DELAY - 5, DELAY + 50));
  });
  it('Should cancel a scheduled but not yet run throttled function', async () => {
    let testFnRan = false;

    function testFn() {
      testFnRan = true;
    }

    const DELAY = 50;
    const {
      cancel,
      throttled
    } = (0, _function.throttleWithFixedDelay)(testFn, DELAY);
    throttled();
    await (0, _promise.wait)(DELAY / 10);
    cancel();
    await (0, _promise.wait)(2 * DELAY);
    (0, _chai.expect)(testFnRan).to.be.false;
  });
  it('Should throttle a function that throws', async () => {
    const DELAY = 5;

    function testFn() {
      throw new Error('An error');
    }

    let error = null;

    function onError(err) {
      error = err;
    }

    const {
      throttled
    } = (0, _function.throttleWithFixedDelay)(testFn, DELAY, onError);
    throttled();
    await (0, _promise.wait)(2 * DELAY);
    (0, _chai.expect)(typeof error).to.equal('object');
    (0, _chai.expect)(typeof error.message).to.equal('string');
    (0, _chai.expect)(error.message).to.equal('An error');
  });
  it('Should throttle an asynchronous function whose promise is rejected', async () => {
    const DELAY = 5;

    async function testFn() {
      throw new Error('An asynchronous error');
    }

    let error = null;

    function onError(err) {
      error = err;
    }

    const {
      throttled
    } = (0, _function.throttleWithFixedDelay)(testFn, DELAY, onError);
    throttled();
    await (0, _promise.wait)(2 * DELAY);
    (0, _chai.expect)(typeof error).to.equal('object');
    (0, _chai.expect)(typeof error.message).to.equal('string');
    (0, _chai.expect)(error.message).to.equal('An asynchronous error');
  });
});