// @flow
'use strict';

/* eslint-disable padding-line-between-statements */

const expect = require('chai').expect;

const PromiseHelpers = require('../lib/promise-helpers.js');

describe('Promise helpers tests', () => {
    // Function is currently unused.
    //
    // it('should return "anyPromise" that succeeds', () => {
    //     const promises = [
    //         // anyPromise() is a kind of race(), only that it ignores rejected promises. So the
    //         // fastest resolving promise will win.
    //         PromiseHelpers.wait(2).then(() => Promise.reject(Error('fuzz'))),
    //         PromiseHelpers.wait(4, 20),
    //         PromiseHelpers.wait(3).then(() => Promise.reject(Error('foo'))),
    //         PromiseHelpers.wait(6).then(() => Promise.reject(Error('bar'))),
    //         PromiseHelpers.wait(9, 50)
    //     ];
    //
    //     return expect(PromiseHelpers.anyPromise(promises)).to.eventually.equal(20);
    // });

    it('should timeout a promise that takes too long to produce a result', async () => {
        const makeDelayedResolvingPromise = () => new Promise(resolve => {
            setTimeout(() => resolve(42), 5);
        });

        const makeDelayedRejectingPromise = () => new Promise((resolve, reject) => {
            setTimeout(() => reject(new Error('Aborted')), 5);
        });

        let result;

        // NO TIMEOUT - PASS THE PROMISE THROUGH

        result = await PromiseHelpers.timeout(undefined, makeDelayedResolvingPromise());
        expect(result).to.equal(42);

        result = await PromiseHelpers.timeout(undefined, makeDelayedRejectingPromise())
        .catch(err => ({isError: err instanceof Error, msg: err.message}));
        expect(result).to.deep.equal({isError: true, msg: 'Aborted'});

        // TIMEOUT

        result = await PromiseHelpers.timeout(1, makeDelayedResolvingPromise(), 'TXT')
        .catch(err => ({isError: err instanceof Error, msg: err.message}));
        expect(result).to.deep.equal({isError: true, msg: 'Timeout: TXT'});

        result = await PromiseHelpers.timeout(1, makeDelayedRejectingPromise(), 'MSG')
        .catch(err => ({isError: err instanceof Error, msg: err.message}));
        expect(result).to.deep.equal({isError: true, msg: 'Timeout: MSG'});
    });

    it('should serialize sequentially added functions', async () => {
        let counter = 0;

        // The wait() with the out-of-sequence delays ensure that if the functions were NOT
        // queued the array of return values - after all have resolved - would NOT be a smoothly
        // increasing sequence.
        // noinspection IncrementDecrementResultUsedJS
        const functions = [
            // The one with the longest delay should run first.
            () => PromiseHelpers.wait(9, 0).then(() => counter++),
            () => PromiseHelpers.wait(5, 0).then(() => counter++),
            () => PromiseHelpers.wait(3, 0).then(() => counter++),
            () => PromiseHelpers.wait(8, 0).then(() => counter++),
            // Check that a rejected promise does not interrupt the chain. Promise-errors will
            // be converted to normal return values in serialized functions!
            () => PromiseHelpers.wait(2).then(() => Promise.reject(Error('foo2'))),
            () => PromiseHelpers.wait(1, 0).then(() => counter++),
            () => PromiseHelpers.wait(6, 0).then(() => counter++)
        ];

        // Add the functions to the sequencer one by one and simultaneously collect the
        // resulting promises.
        const promises = functions.map(
            fn => PromiseHelpers.serializeWithType('testType', fn)
        );

        return Promise.all([
            expect(await promises[0]).to.equal(0),
            expect(await promises[1]).to.equal(1),
            expect(await promises[2]).to.equal(2),
            expect(await promises[3]).to.equal(3),
            expect(await promises[4].catch(err => err) instanceof Error).to.equal(true),
            expect((await promises[4].then(() => ({})).catch(err => err)).message).to.equal('foo2'),
            expect(await promises[5]).to.equal(4),
            expect(await promises[6]).to.equal(5)
        ]);
    });

    it('should settle an array of promises', async () => {
        const err1 = new Error('foo3');
        const err2 = new Error('bar');
        const err3 = new TypeError('foo x');

        const promises = [
            PromiseHelpers.wait(9, 1),
            PromiseHelpers.wait(3, 2),
            PromiseHelpers.wait(6, 3),
            PromiseHelpers.wait(9).then(() => Promise.reject(err1)),
            Promise.resolve({
                then: () => {
                    throw err2;
                }
            }),
            Promise.reject(err2),
            PromiseHelpers.wait(9).then(() => Promise.resolve(7)),
            PromiseHelpers.wait(9).then(() => Promise.reject(err3))
        ];

        return expect(
            await PromiseHelpers.settleParallel(promises)
        ).to.deep.equal(
            [1, 2, 3, err1, err2, err2, 7, err3]
        );
    });

    const retryOpts = {delay: 10, retries: 3, delayMultiplier: 1};

    it('should retry and reject a rejecting promise-returning function', async () => {
        const fn = () => Promise.reject(new Error());

        return expect(
            await PromiseHelpers.retry(fn, retryOpts).catch(err => err) instanceof Error
        ).to.equal(true);
    });

    it('should retry and finally resolve a promise-returning function', async () => {
        let count = 0;

        const fn = () => {
            // noinspection IncrementDecrementResultUsedJS
            return count++ === 3 ? Promise.resolve(42) : Promise.reject(Error('foo'));
        };

        return expect(await PromiseHelpers.retry(fn, retryOpts)).to.equal(42);
    });

    it('should create a tracking-promise', async () => {
        const p1 = PromiseHelpers.createTrackingPromise();

        expect(p1.promise).to.be.an.instanceof(Promise);
        expect(p1.promise.then).to.be.an.instanceof(Function);
        expect(p1.promise.catch).to.be.an.instanceof(Function);
        // $FlowIssue - https://github.com/facebook/flow/issues/5810
        expect(p1.promise.finally).to.be.an.instanceof(Function);
        expect(p1.resolve).to.be.an.instanceof(Function);
        expect(p1.reject).to.be.an.instanceof(Function);

        p1.reject(new Error('foo'));

        await p1.promise.then(() => {
            expect(true).to.equal(false);
        })
        .catch(ignore => undefined);

        // Make sure there is a .finally() on the promise returned by .catch()
        let catchFinallyWorks = false;
        try {
            await p1.promise
            .catch(ignore => undefined)
            // $FlowIssue - https://github.com/facebook/flow/issues/5810
            .finally(() => {
                catchFinallyWorks = true;
            });
        } catch (err) {
            if (err.message.includes('is not a function')) {
                expect(false).to.equal(
                    true,
                    'No finally() method on the promise returned by catch(); \n' + err.message
                );
            }
            if (err.message === 'foo') {
                expect(catchFinallyWorks).to.be.true;
            } else {
                expect(false).to.equal(true, err.message);
            }
        }
        expect(catchFinallyWorks).to.be.true;

        await p1.promise.catch(err => {
            expect(err).to.be.an.instanceof(Error);
            expect(err.message).to.equal('foo');
        });

        let finallySeen = false;
        // $FlowIssue - https://github.com/facebook/flow/issues/5810
        await p1.promise.finally(() => {
            finallySeen = true;
        })
        .catch(err => {
            expect(err).to.be.an.instanceof(Error);
            expect(err.message).to.equal('foo');
        });
        expect(finallySeen).to.be.true;

        try {
            await p1.promise;
            expect(true).to.equal(false);
        } catch (err) {
            expect(err).to.be.an.instanceof(Error);
            expect(err.message).to.equal('foo');
        }

        const p2 = PromiseHelpers.createTrackingPromise();
        p2.resolve(42);
        expect(await p2.promise).to.equal(42);

        finallySeen = false;
        // $FlowIssue - https://github.com/facebook/flow/issues/5810
        await p2.promise.finally(() => {
            finallySeen = true;
        });
        expect(finallySeen).to.be.true;

        // Make sure there is a .finally() on the promise returned by .then()
        let thenFinallyWorks = false;
        try {
            await p2.promise
            .then(() => undefined)
            // $FlowIssue - https://github.com/facebook/flow/issues/5810
            .finally(() => {
                thenFinallyWorks = true;
            });
        } catch (err) {
            if (err.message.includes('is not a function')) {
                expect(false).to.equal(
                    true,
                    'No finally() method on the promise returned by then(); \n' + err.message
                );
            }
            expect(false).to.equal(true, err.message);
        }
        expect(thenFinallyWorks).to.be.true;
    });
});
