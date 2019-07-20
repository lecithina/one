"use strict";

var _chai = require("chai");

var PromiseUtils = require("../lib/util/promise");

describe('Promise helpers tests', () => {
  function makeDelayedResolvingPromise(n) {
    return new Promise(resolve => {
      setTimeout(() => resolve(42), n);
    });
  }

  function makeDelayedRejectingPromise(n) {
    return new Promise((_resolve, reject) => {
      setTimeout(() => reject(new Error('Aborted')), n);
    });
  }

  it('should not timeout a 0ms delayed promise with undefined timeout', async () => {
    let result;
    result = await PromiseUtils.timeout(undefined, makeDelayedResolvingPromise(0)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.equal(42);
    result = await PromiseUtils.timeout(undefined, makeDelayedRejectingPromise(0)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'Error',
      msg: 'Aborted'
    });
  });
  it('should not timeout a 10ms delayed promise with undefined timeout', async () => {
    let result;
    result = await PromiseUtils.timeout(undefined, makeDelayedResolvingPromise(10)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.equal(42);
    result = await PromiseUtils.timeout(undefined, makeDelayedRejectingPromise(10)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'Error',
      msg: 'Aborted'
    });
  });
  it('should not timeout a 0ms delayed promise with 0ms timeout', async () => {
    let result;
    const msg = 'UPR-TO1: A timeout delay of 0 is hard to predict and therefore not allowed. ' + 'Does it mean the timeout should occur right away without waiting for the promise?';
    result = await PromiseUtils.timeout(0, makeDelayedResolvingPromise(0)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'Error',
      msg
    });
    result = await PromiseUtils.timeout(0, makeDelayedRejectingPromise(0)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'Error',
      msg
    });
  });
  it('should timeout a 5ms delayed promise with 1ms timeout', async () => {
    let result;
    result = await PromiseUtils.timeout(1, makeDelayedResolvingPromise(5)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'TimeoutError',
      msg: 'UPR-TO: Timeout: [1 ms]'
    });
    result = await PromiseUtils.timeout(1, makeDelayedRejectingPromise(5)).catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'TimeoutError',
      msg: 'UPR-TO: Timeout: [1 ms]'
    });
  });
  it('should timeout a 5ms-delayed promise with 1ms timoeut with message', async () => {
    let result;
    result = await PromiseUtils.timeout(1, makeDelayedResolvingPromise(5), 'TXT').catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'TimeoutError',
      msg: 'UPR-TO: Timeout: TXT'
    });
    result = await PromiseUtils.timeout(1, makeDelayedRejectingPromise(5), 'MSG').catch(err => ({
      isError: err instanceof Error,
      name: err.name,
      msg: err.message
    }));
    (0, _chai.expect)(result).to.deep.equal({
      isError: true,
      name: 'TimeoutError',
      msg: 'UPR-TO: Timeout: MSG'
    });
  });
  it('should serialize sequentially added functions', async () => {
    let counter = 0;
    const functions = [() => PromiseUtils.wait(9, 0).then(() => counter++), () => PromiseUtils.wait(5, 0).then(() => counter++), () => PromiseUtils.wait(3, 0).then(() => counter++), () => PromiseUtils.wait(8, 0).then(() => counter++), () => PromiseUtils.wait(2).then(() => Promise.reject(Error('foo2'))), () => PromiseUtils.wait(1, 0).then(() => counter++), () => PromiseUtils.wait(6, 0).then(() => counter++)];
    const promises = functions.map(fn => PromiseUtils.serializeWithType('testType', fn));
    let counter2 = 1;
    const morePromisesA = new Array(5).fill(0).map((_val, idx) => PromiseUtils.serializeWithType(`test-${idx}`, () => PromiseUtils.wait(10 + idx * 50).then(() => counter2++)));
    const morePromisesB = new Array(5).fill(0).map((_val, idx) => PromiseUtils.serializeWithType(`test-${idx}`, () => PromiseUtils.wait(5 + 5 * idx).then(() => counter2++)));
    await Promise.all([(0, _chai.expect)((await promises[0])).to.equal(0), (0, _chai.expect)((await promises[1])).to.equal(1), (0, _chai.expect)((await promises[2])).to.equal(2), (0, _chai.expect)((await promises[3])).to.equal(3), (0, _chai.expect)((await promises[4].catch(err => err)) instanceof Error).to.equal(true), (0, _chai.expect)((await promises[4].then(() => ({})).catch(err => err)).message).to.equal('Error: foo2'), (0, _chai.expect)((await promises[5])).to.equal(4), (0, _chai.expect)((await promises[6])).to.equal(5), (0, _chai.expect)((await Promise.all(morePromisesA))).to.deep.equal([1, 3, 5, 7, 9]), (0, _chai.expect)((await Promise.all(morePromisesB))).to.deep.equal([2, 4, 6, 8, 10])]);
  });
  it('should settle an array of promises', async () => {
    const err1 = new Error('foo3');
    const err2 = new Error('bar');
    const err3 = new TypeError('foo x');
    const promises = [PromiseUtils.wait(9, 1), PromiseUtils.wait(3, 2), PromiseUtils.wait(6, 3), PromiseUtils.wait(9).then(() => Promise.reject(err1)), Promise.reject(err2), PromiseUtils.wait(9).then(() => Promise.resolve(7)), PromiseUtils.wait(9).then(() => Promise.reject(err3))];
    return (0, _chai.expect)((await PromiseUtils.allSettled(promises))).to.deep.equal([{
      value: 1,
      status: 'fulfilled'
    }, {
      value: 2,
      status: 'fulfilled'
    }, {
      value: 3,
      status: 'fulfilled'
    }, {
      reason: err1,
      status: 'rejected'
    }, {
      reason: err2,
      status: 'rejected'
    }, {
      value: 7,
      status: 'fulfilled'
    }, {
      reason: err3,
      status: 'rejected'
    }]);
  });
  it('should settle an Iterable (Set) of promises', async () => {
    const err1 = new Error('foo3');
    const err2 = new Error('bar');
    const err3 = new TypeError('foo x');
    const promises = new Set([PromiseUtils.wait(9, 'foo'), PromiseUtils.wait(3, 'bar'), PromiseUtils.wait(6, 'zoo'), PromiseUtils.wait(9).then(() => Promise.reject(err1)), Promise.reject(err2), PromiseUtils.wait(9).then(() => Promise.resolve('dilbert')), PromiseUtils.wait(9).then(() => Promise.reject(err3))]);
    return (0, _chai.expect)((await PromiseUtils.allSettled(promises))).to.deep.equal([{
      value: 'foo',
      status: 'fulfilled'
    }, {
      value: 'bar',
      status: 'fulfilled'
    }, {
      value: 'zoo',
      status: 'fulfilled'
    }, {
      reason: err1,
      status: 'rejected'
    }, {
      reason: err2,
      status: 'rejected'
    }, {
      value: 'dilbert',
      status: 'fulfilled'
    }, {
      reason: err3,
      status: 'rejected'
    }]);
  });
  it('should retry and reject a rejecting promise-returning function', async () => {
    function fn() {
      return Promise.reject(new Error());
    }

    return (0, _chai.expect)((await PromiseUtils.retry(fn, {
      delay: 10,
      retries: 3,
      delayMultiplier: 1
    }).catch(err => err)) instanceof Error).to.equal(true);
  });
  it('should retry and finally resolve a promise-returning function', async () => {
    let count = 0;

    function fn() {
      return count++ === 3 ? Promise.resolve(42) : Promise.reject(Error('foo'));
    }

    return (0, _chai.expect)((await PromiseUtils.retry(fn, {
      delay: 10,
      retries: 3,
      delayMultiplier: 1
    }))).to.equal(42);
  });
  it('should create a tracking-promise', async () => {
    const p1 = PromiseUtils.createTrackingPromise();
    (0, _chai.expect)(p1.promise).to.be.an.instanceof(Promise);
    (0, _chai.expect)(p1.promise.then).to.be.an.instanceof(Function);
    (0, _chai.expect)(p1.promise.catch).to.be.an.instanceof(Function);
    (0, _chai.expect)(p1.resolve).to.be.an.instanceof(Function);
    (0, _chai.expect)(p1.reject).to.be.an.instanceof(Function);
    p1.reject(new Error('foo'));

    try {
      await p1.promise.then(() => {
        (0, _chai.expect)(true).to.equal(false);
      });
    } catch (err) {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.message).to.equal('foo');
    }

    await p1.promise.catch(err => {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.message).to.equal('foo');
    });

    try {
      await p1.promise;
      (0, _chai.expect)(true).to.equal(false);
    } catch (err) {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.message).to.equal('foo');
    }

    const p2 = PromiseUtils.createTrackingPromise();
    p2.resolve(42);
    (0, _chai.expect)((await p2.promise)).to.equal(42);
    const p3 = PromiseUtils.createTrackingPromise();
    p3.reject(new Error('bar'));
    await PromiseUtils.wait(1);
    (0, _chai.expect)(true).to.equal(true);
    const p4 = PromiseUtils.createTrackingPromise();
    p4.reject(new Error('foo bar'));

    try {
      await p4.promise;
      (0, _chai.expect)(true).to.equal(false);
    } catch (err) {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.message).to.equal('foo bar');
    }

    try {
      await p4.promise.then(() => 1);
      (0, _chai.expect)(true).to.equal(false);
    } catch (err) {
      (0, _chai.expect)(err).to.be.an.instanceof(Error);
      (0, _chai.expect)(err.message).to.equal('foo bar');
    }
  });
});