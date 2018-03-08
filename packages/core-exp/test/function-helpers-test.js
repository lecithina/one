// @flow
'use strict';

/* eslint-disable no-console, no-await-in-loop */

const chai = require('chai');
const expect = chai.expect;

const FunctionHelpers = require('../lib/function-helpers.js');

const wait = require('../lib/promise-helpers.js').wait;

// Overwrite the storage method so that the test does not actually store anything.
describe('Function helpers tests', () => {
    it('Should create an async. error wrapper function that rethrows', async () => {
        let error = null;
        const onError = err => {
            error = err;
        };

        const func = n => {
            if (n < 10) {
                return Promise.resolve(n);
            } else if (n < 20) {
                return Promise.reject(new TypeError('I am a failed promise!'));
            }

            throw new TypeError('Boo!');
        };

        const errorWrapper = FunctionHelpers.createAsyncErrorWrapper(onError, true);
        const wrappedFunc = errorWrapper(func);

        expect(await wrappedFunc(5)).to.equal(5);
        expect(error).to.be.null;

        const r1 = await wrappedFunc(15).catch(err => ({isError: err instanceof TypeError, msg: err.message}));
        expect(r1).to.deep.equal({isError: true, msg: 'I am a failed promise!'});
        expect(error).to.be.instanceof(TypeError);
        // $FlowExpectedError - the onError callback is called and set "error" unknown to Flow
        expect(error.message).to.equal('I am a failed promise!');

        error = null;

        const r2 = await wrappedFunc(25).catch(err => ({isError: err instanceof TypeError, msg: err.message}));
        expect(r2).to.deep.equal({isError: true, msg: 'Boo!'});
        expect(error).to.be.instanceof(TypeError);
        // $FlowExpectedError - the onError callback is called and set "error" unknown to Flow
        expect(error.message).to.equal('Boo!');
    });

    it('Should create an async. error wrapper function that never throws', async () => {
        let error = null;
        const onError = err => {
            error = err;
        };

        const func = n => {
            if (n < 10) {
                return Promise.resolve(n);
            } else if (n < 20) {
                return Promise.reject(new TypeError('I am a failed promise!'));
            }

            throw new TypeError('Boo!');
        };

        const errorWrapper = FunctionHelpers.createAsyncErrorWrapper(onError);
        const wrappedFunc = errorWrapper(func);

        expect(await wrappedFunc(5)).to.equal(5);
        expect(error).to.be.null;

        const r1 = await wrappedFunc(15).catch(err => true);
        expect(r1).to.be.undefined;
        expect(error).to.be.instanceof(TypeError);
        // $FlowExpectedError - the onError callback is called and set "error" unknown to Flow
        expect(error.message).to.equal('I am a failed promise!');

        error = null;

        const r2 = await wrappedFunc(25).catch(err => true);
        expect(r2).to.be.undefined;
        expect(error).to.be.instanceof(TypeError);
        // $FlowExpectedError - the onError callback is called and set "error" unknown to Flow
        expect(error.message).to.equal('Boo!');
    });

    it('Should memoize a function', () => {
        const randomFunc = id => Math.round(Math.random() * 1000);
        const getTime = () => Date.now();

        const memoizedRandomFunc/*: typeof randomFunc*/ = FunctionHelpers.memoize(randomFunc);
        const memoizedGetTimeFunc/*: typeof getTime*/ = FunctionHelpers.memoize(getTime);

        const firstRunVal = memoizedRandomFunc(1);
        const firstRunTime = memoizedGetTimeFunc();

        for (let i = 0; i < 20; i++) {
            expect(memoizedRandomFunc(1)).to.equal(firstRunVal);
            expect(memoizedGetTimeFunc()).to.equal(firstRunTime);
        }

        expect(memoizedRandomFunc(2)).to.not.equal(firstRunVal);
    });

    it('Should throttle a function', async function () {
        // eslint-disable-next-line no-invalid-this
        this.timeout(4000);

        const executionTimes = [];
        let timeOfLastExecution = Date.now();

        const testFn = () => {
            const previousExecutionTime = timeOfLastExecution;
            timeOfLastExecution = Date.now();
            executionTimes.push(timeOfLastExecution - previousExecutionTime);
        };

        const DELAY = 50;

        const throttledFunc = FunctionHelpers.throttleWithFixedDelay(testFn, DELAY);

        const start = Date.now();

        for (let i = 0; i < 200; i++) {
            await wait(1);
            throttledFunc();
        }

        const duration = Date.now() - start;

        // There is one more delayed function execution after the for loop ends
        await wait(2 * DELAY);

        expect(executionTimes.length).to.equal(Math.floor((duration / DELAY) + 1));

        // Expect the measured delays to be within 10% of the target - this is not guaranteed
        // but we have to measure _something_
        executionTimes.forEach(
            time => expect(time).to.be.within(DELAY - (DELAY / 10), DELAY + (DELAY / 10))
        );
    });
});
