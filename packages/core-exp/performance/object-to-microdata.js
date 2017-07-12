/* eslint-disable no-console */
'use strict';

/*
This test tests the difference between two kinds of ONE object structure (Javascript
representation) when converting from Javascript objects to ONE microdata.

Structure A)
{
  type: 'Person',
  data: {
    email: 'foo@bar.com'
  }
}

Structure B)
{
  type: 'Person',
  email: 'foo@bar.com'
}

Structure (A) has the advantage that the actual ONE object always has the exact same structure:
{type:string, data: Object} -- where "data" is a pointer. Or is it? Depending on the runtime,
when it finds that all components within "data" are of fixed length it may use a fixed size
structure for the whole thing.

If they view (A) as a structure of a string and a pointer Javascript runtimes will always find
the same type of object in (A) (type: from their point of view), while in structure (B) finding
a different object type may lead to deoptimization. If they see (A) as one structure then (A) as
the more simple structure is preferable and has no performance penalty.

================================================================================================
RESULTS

- node.js 7.10: Results are practically the same or (B) is faster by a very small mergin.
================================================================================================

*/

const ObjectToMicrodata1 = require('./object-to-microdata-1.js');
const ObjectToMicrodata2 = require('./object-to-microdata-2.js');

const N = 20000;

const o1 = {
    type: 'KeyValueMap',
    data: {
        object: 'ownerObjectHash',
        name: 'Person => Email',
        valuesAreArrays: 'true',
        item: [
            {
                type: 'KeyValueMapItem',
                data: {
                    key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                }
            },
            {
                type: 'KeyValueMapItem',
                data: {
                    key: '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                }
            }
        ]
    }
};

const o2 = {
    type: 'KeyValueMap',
    object: 'ownerObjectHash',
    name: 'Person => Email',
    valuesAreArrays: 'true',
    item: [
        {
            type: 'KeyValueMapItem',
            key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            value: [
                '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            ]
        },
        {
            type: 'KeyValueMapItem',
            key: '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            value: [
                '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            ]
        }
    ]
};

// The function must DO something or the compiler could just "optimize it away"
let lengthSum;

// =====================================
// TEST (A)
// =====================================

lengthSum = 0;

console.time('With "data" subobject');

for (let i = 0; i < N; i++) {
    lengthSum += ObjectToMicrodata1.convert(o1).length;
}

console.timeEnd('With "data" subobject');

// Use it
console.log('Dummy result 1:', lengthSum);

// =====================================
// TEST (B)
// =====================================

lengthSum = 0;

console.time('Without "data" subobject');

for (let i = 0; i < N; i++) {
    lengthSum += ObjectToMicrodata2.convert(o2).length;
}

console.timeEnd('Without "data" subobject');

// Use it
console.log('Dummy result 2:', lengthSum);
