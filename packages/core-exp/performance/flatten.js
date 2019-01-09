'use strict';

/* eslint-disable no-console,no-await-in-loop */

/*
  Test different methods to flatten an array of arrays

  Result (July 2018, similar results in Firefox, IE, node.js, Chrome):

reduce/concat #0: 0.302ms
reduce/concat #1: 1.379ms
reduce/concat #2: 184.146ms
#3 (N=100000) skipped (too slow)
#4 (N=1000000) skipped (too slow)
#5 (N=10000000) skipped (too slow)

for() loop function #0: 0.190ms
for() loop function #1: 0.136ms
for() loop function #2: 1.547ms
for() loop function #3: 6.748ms
for() loop function #4: 31.767ms
for() loop function #5: 367.457ms

Array.prototype.concat.apply #0: 0.023ms
Array.prototype.concat.apply #1: 0.027ms
Array.prototype.concat.apply #2: 0.280ms
Array.prototype.concat.apply #3: 2.499ms
#4 (N=1000000): RangeError: Maximum call stack size exceeded
#5 (N=10000000): RangeError: Maximum call stack size exceeded

push(...arr) #0: 0.116ms
push(...arr) #1: 0.149ms
push(...arr) #2: 1.251ms
push(...arr) #3: 4.036ms
push(...arr) #4: 70.475ms
push(...arr) #5: 412.554ms

optimizedFlat #0: 0.151ms
optimizedFlat #1: 0.030ms
optimizedFlat #2: 0.154ms
optimizedFlat #3: 2.322ms
optimizedFlat #4: 30.342ms
optimizedFlat #5: 642.317ms

No native method Array.prototype.flat
*/

const N = [100, 1000, 10000, 100000, 1000000, 10000000];

const testArrays = [];

// CREATE TEST ARRAYS
for (let m = 0; m < N.length; m++) {
    const arr = new Array(N[m]);

    testArrays.push(arr);

    for (let i = 0; i < N[m]; i++) {
        const r = Math.random() * N[m];
        arr[i] = r < N[m] / 50 ? (new Array(20)).fill(42) : r;
    }
}


// TEST

for (let m = 0; m < N.length; m++) {
    // NOTE: DON'T INCLUDE THE TWO LARGE TEST ARRAYS - this method takes waaayyyyyyy too long!
    if (testArrays[m].length > 10000) {
        console.log('#' + m + ' (N=' + N[m] + ') skipped (too slow)');
        continue;
    }

    try {
        const tag = 'reduce/concat #' + m;
        console.time(tag);

        const flat = testArrays[m].reduce((prev, curr) => prev.concat(curr), []);

        console.timeEnd(tag);
        console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
    } catch (err) {
        console.log('#' + m + ' (N=' + N[m] + '): ' + err);
    }
}

console.log('');


// TEST

const flatten = function (arr, depth = 1, currentDepth = 0, result = []) {
    for (let i = 0, length = arr.length; i < length; i++) {
        const value = arr[i];

        if (Array.isArray(value) && currentDepth < depth) {
            flatten(value, depth, currentDepth + 1, result);
        } else {
            result.push(value);
        }
    }

    return result;
};

for (let m = 0; m < N.length; m++) {
    const tag = 'for() loop function #' + m;
    console.time(tag);

    const flat = flatten(testArrays[m]);

    console.timeEnd(tag);
    console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
}

console.log('');


// TEST
for (let m = 0; m < N.length; m++) {
    try {
        const tag = 'Array.prototype.concat.apply #' + m;
        console.time(tag);

        const flat = Array.prototype.concat.apply([], testArrays[m]);

        console.timeEnd(tag);
        console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
    } catch (err) {
        console.log('#' + m + ' (N=' + N[m] + '): ' + err);
    }
}

console.log('');


// TEST

for (let m = 0; m < N.length; m++) {
    try {
        const tag = 'push(...arr) #' + m;
        console.time(tag);

        const flat = testArrays[m].reduce(
            (accumulator, currentVal) => {
                Array.isArray(currentVal) ?
                    accumulator.push(...currentVal) :
                    accumulator.push(currentVal);

                return accumulator;
            },
            []
        );

        console.timeEnd(tag);
        console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
    } catch (err) {
        console.log('#' + m + ' (N=' + N[m] + '): ' + err);
    }
}

console.log(' ');


// TEST

const optimizedFlat = function (arr, depth = 1) {
    if (typeof Array.prototype.flat === 'function') {
        return arr.flat(depth);
    }

    if (arr.length < 65535 && depth === 1) {
        return Array.prototype.concat.apply([], arr);
    }

    return flatten(arr, depth);
};

for (let m = 0; m < N.length; m++) {
    const tag = 'optimizedFlat #' + m;
    console.time(tag);

    const flat = optimizedFlat(testArrays[m]);

    console.timeEnd(tag);
    console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
}

console.log('');


// TEST

// ES 2018 NATIVE METHOD
if (typeof Array.prototype.flat === 'function') {
    for (let m = 0; m < N.length; m++) {
        try {
            const tag = 'Array.prototype.flat #' + m;
            console.time(tag);

            const flat = testArrays[m].flat();

            console.timeEnd(tag);
            console.log('Length before/after flat: ' + testArrays[m].length + '/' + flat.length);
        } catch (err) {
            console.log('#' + m + ' (N=' + N[m] + '): ' + err);
        }
    }
} else {
    console.log('No native method Array.prototype.flat');
}
