'use strict';

import { expect } from 'chai';
import { createNeverFailAsyncErrorWrapper, createRethrowingAsyncErrorWrapper, flat, uniqueArrayFromArray, concatArrays, memoize, throttleWithFixedDelay } from '../lib/util/function';
import { wait } from '../lib/util/promise';
describe('Function helpers tests', () => {
  it('Should flatten arrays (depth=1)', () => {
    expect(flat([1, 2, 3, [1, 2, 3, 4, 5], 6, 7, [1, 2, 3], 8, 9])).to.deep.equal([1, 2, 3, 1, 2, 3, 4, 5, 6, 7, 1, 2, 3, 8, 9]);
    expect(flat([1, 2, 3, [1, 2, 3, 4, 5, [1, 2, 3]], 6, 7, [1, 2, 3], 8, 9])).to.deep.equal([1, 2, 3, 1, 2, 3, 4, 5, [1, 2, 3], 6, 7, 1, 2, 3, 8, 9]);
    expect(flat([123, [1, 2, 5, [1, [1, 2, 3], 2, 3]], 6, 7, [1, 2, 3], 8, 9], 10)).to.deep.equal([123, 1, 2, 5, 1, 1, 2, 3, 2, 3, 6, 7, 1, 2, 3, 8, 9]);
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
      expect(flat(testArrays[m]).length).to.equal(lengths[m]);
    }
  });
  it('Should create arrays without duplicates', () => {
    expect(uniqueArrayFromArray([1, 2, 88, 3, 1, 2, 3, 4, 5, 6, 88, 7, 1, 2, 3, 8, 9, 88])).to.deep.equal([1, 2, 88, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('Should create one array from a list of arrays', () => {
    expect(concatArrays([1, 2, 88], [3], [1, 2, 3, 4, 5, 6, 88, 7, 1, 2], [3, 8, 9, 88])).to.deep.equal([1, 2, 88, 3, 1, 2, 3, 4, 5, 6, 88, 7, 1, 2, 3, 8, 9, 88]);
    expect(concatArrays([1, 2, 88], [], [3], [])).to.deep.equal([1, 2, 88, 3]);
    expect(concatArrays([1, 2, 88], undefined, [3, undefined])).to.deep.equal([1, 2, 88, 3, undefined]);
    expect(concatArrays([1, 2, 88], 42, 42, [3])).to.deep.equal([1, 2, 88, 42, 42, 3]);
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

    const onError = err => {
      error = err;
    };

    const errorWrapper = createRethrowingAsyncErrorWrapper(onError);
    const wrappedFunc = errorWrapper(func);
    expect((await wrappedFunc(5))).to.equal(5);
    expect(error).to.be.null;
    const r1 = await wrappedFunc(15).catch(err => ({
      isError: err instanceof TypeError,
      msg: err.message
    }));
    expect(r1).to.deep.equal({
      isError: true,
      msg: 'I am a failed promise!'
    });
    expect(error).to.be.instanceof(TypeError);
    expect(error.message).to.equal('I am a failed promise!');
    error = null;
    const r2 = await wrappedFunc(25).catch(err => ({
      isError: err instanceof TypeError,
      msg: err.message
    }));
    expect(r2).to.deep.equal({
      isError: true,
      msg: 'Boo!'
    });
    expect(error).to.be.instanceof(TypeError);
    expect(error.message).to.equal('Boo!');
  });
  it('Should create an async. error wrapper function that never throws', async () => {
    let error = null;

    const onError = err => {
      error = err;
    };

    const errorWrapper = createNeverFailAsyncErrorWrapper(onError);
    const wrappedFunc = errorWrapper(func);
    expect((await wrappedFunc(5))).to.be.undefined;
    expect(error).to.be.null;
    const r1 = await wrappedFunc(15).catch(_err => true);
    expect(r1).to.be.undefined;
    expect(error).to.be.instanceof(TypeError);
    expect(error.message).to.equal('I am a failed promise!');
    error = null;
    const r2 = await wrappedFunc(25).catch(_err => true);
    expect(r2).to.be.undefined;
    expect(error).to.be.instanceof(TypeError);
    expect(error.message).to.equal('Boo!');
  });
  it('Should memoize a function', () => {
    const randomFunc = _id => Math.round(Math.random() * 1000);

    const getTime = () => Date.now();

    const memoizedRandomFunc = memoize(randomFunc);
    const memoizedGetTimeFunc = memoize(getTime);
    const firstRunVal = memoizedRandomFunc(1);
    const firstRunTime = memoizedGetTimeFunc();

    for (let i = 0; i < 20; i++) {
      expect(memoizedRandomFunc(1)).to.equal(firstRunVal);
      expect(memoizedGetTimeFunc()).to.equal(firstRunTime);
    }

    expect(memoizedRandomFunc(2)).to.not.equal(firstRunVal);
  });
  it('Should throttle a function', async function () {
    this.timeout(4000);
    const executionTimes = [];
    let timeOfLastExecution = Date.now();

    const testFn = () => {
      const previousExecutionTime = timeOfLastExecution;
      timeOfLastExecution = Date.now();
      executionTimes.push(timeOfLastExecution - previousExecutionTime);
    };

    const DELAY = 50;
    const {
      throttled
    } = throttleWithFixedDelay(testFn, DELAY);

    for (let i = 0; i < 200; i++) {
      await wait(1);
      throttled();
    }

    await wait(2 * DELAY);
    executionTimes.forEach(time => expect(time).to.be.within(DELAY - 5, DELAY + 50));
  });
  it('Should cancel a scheduled but not yet run throttled function', async () => {
    let testFnRan = false;

    const testFn = () => {
      testFnRan = true;
    };

    const DELAY = 50;
    const {
      cancel,
      throttled
    } = throttleWithFixedDelay(testFn, DELAY);
    throttled();
    await wait(DELAY / 10);
    cancel();
    await wait(2 * DELAY);
    expect(testFnRan).to.be.false;
  });
  it('Should throttle a function that throws', async () => {
    const DELAY = 5;

    const testFn = () => {
      throw new Error('An error');
    };

    let error = null;

    const onError = err => {
      error = err;
    };

    const {
      throttled
    } = throttleWithFixedDelay(testFn, DELAY, onError);
    throttled();
    await wait(2 * DELAY);
    expect(typeof error).to.equal('object');
    expect(typeof error.message).to.equal('string');
    expect(error.message).to.equal('An error');
  });
  it('Should throttle an asynchronous function whose promise is rejected', async () => {
    const DELAY = 5;

    const testFn = async () => {
      throw new Error('An asynchronous error');
    };

    let error = null;

    const onError = err => {
      error = err;
    };

    const {
      throttled
    } = throttleWithFixedDelay(testFn, DELAY, onError);
    throttled();
    await wait(2 * DELAY);
    expect(typeof error).to.equal('object');
    expect(typeof error.message).to.equal('string');
    expect(error.message).to.equal('An asynchronous error');
  });
});