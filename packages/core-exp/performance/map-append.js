/* eslint-disable no-console,no-await-in-loop */
'use strict';

/*
This test tests the difference between two kinds of microdata structure for internal mao object
files: With and without outer <span> tag frame.

This test is ONLY for internal objects, those maps stored under a FIXED HASH that new entries are
appended to, such as the version map, or reverse maps.

A) Normal ONE object structure

  <span itemscope itemtype="http://gecko.io/Email">
    <span ...></span>
    <span ...></span>
    <span ...></span>
  </span>

B) Without outer frame

  <span ...></span>
  <span ...></span>
  <span ...></span>

The advantage of (B) over (A) is that appending to the file is much easier without a closing tag
that has to be removed each time we append a new entry.

================================================================================================
RESULTS

In this particular test more repetitions are not necessarily good: They only tell us hwat
happens when it is the same file being appended to over and over.

- node.js 7.10:
  For N=1
      With replacement: 4.188ms
      Pure append with checks: 2.778ms
      Pure append: 1.693ms
  For N=3
      With replacement: 8.111ms
      Pure append with checks: 6.595ms
      Pure append: 3.987ms
  For N=100
      With replacement: 577.996ms
      Pure append with checks: 537.495ms
      Pure append: 366.385ms
  For N=2000 - DISTORTET BECAUSE SAME FILE
      With replacement: 20551.201ms
      Pure append with checks: 18188.865ms
      Pure append: 17093.110ms
================================================================================================

*/

const StorageBase = require('../lib/nodejs/storage-base.js');
const StorageBaseNodeJS = require('../lib/nodejs/storage-base.js');

const MapAppend1 = require('./map-append-1.js');
const MapAppend2 = require('./map-append-2.js');

const N = 100;

const hash1 = '1111111111111111111111111111111111111111111111111111111111111111';
const hash2 = '2222222222222222222222222222222222222222222222222222222222222222';
const hash3 = '3333333333333333333333333333333333333333333333333333333333333333';

const newMapContent =
    '<span itemprop="object">DUMMY-ENTRY</span>' +
    '<span itemprop="name">Plan =&gt; Object</span>' +
    '<span itemprop="valuesAreArrays">false</span>' +
    '<span itemprop="keyJsType">string</span>' +
    '<span itemprop="valueJsType">string</span>' +
    '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">' +
    '<span itemprop="key">FirstKey</span>' +
    '<span itemprop="value">FirstValue</span>';

// SETUP: create empty map files for (A) and for (B)
const setup = async function () {
    await StorageBaseNodeJS.init(__dirname);
    await StorageBase.writeUTF8TextFile(
        '<span itemscope itemtype="http://gecko.io/KeyValueMap">' + newMapContent + '</span>',
        hash1,
        {force: true}
    );
    await StorageBase.writeUTF8TextFile(newMapContent, hash2, {force: true});
    await StorageBase.writeUTF8TextFile(newMapContent, hash3, {force: true});
};

const runTest1 = function () {
    const promises = [];

    console.time('With replacement');

    for (let i = 0; i < N; i++) {
        promises.push(
            MapAppend1.appendWithChecks(
                hash1,
                (1495121162925.123).toString(),
                'f9572c880b13b97000d84d778953b089155c234a2a5f1171d77a625fb1b8a57b',
                {
                    checkForDuplicates: false,
                    skipIfValueExistsAsAny: false,
                    skipIfValueExistsAsLatest: false
                }
            )
        );
    }

    return Promise.all(promises).then(
        () => console.timeEnd('With replacement')
    );
};

const runTest2 = function () {
    const promises = [];

    console.time('Pure append with checks');

    for (let i = 0; i < N; i++) {
        promises.push(
            MapAppend2.appendWithChecks(
                hash2,
                (1495121162925.123).toString(),
                'f9572c880b13b97000d84d778953b089155c234a2a5f1171d77a625fb1b8a57b',
                {
                    checkForDuplicates: false,
                    skipIfValueExistsAsAny: false,
                    skipIfValueExistsAsLatest: false
                }
            )
        );
    }

    return Promise.all(promises).then(
        () => console.timeEnd('Pure append with checks')
    );
};

const runTest3 = function () {
    const promises = [];

    console.time('Pure append');

    for (let i = 0; i < N; i++) {
        promises.push(
            MapAppend2.appendWithoutChecks(
                hash3,
                (1495121162925.123).toString(),
                'f9572c880b13b97000d84d778953b089155c234a2a5f1171d77a625fb1b8a57b'
            )
        );
    }

    return Promise.all(promises).then(
        () => console.timeEnd('Pure append')
    );
};

setup()
.then(runTest1)
.then(runTest2)
.then(runTest3)
.catch(console.error);
