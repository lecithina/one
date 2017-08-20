// @flow
'use strict';

const expect = require('chai').expect;
const sinon = require('sinon');

const MicrodataToObject = require('../lib/microdata-to-object.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');
const StorageBase = require('../lib/system/storage-base.js');
const MapQuery = require('../lib/map-query.js');

/* eslint-disable no-console */

const keyArrayMap = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="name">Person =&gt; Email</span>',
        '<span itemprop="valuesAreArrays">true</span>',
        '<span itemprop="keyJsType">string</span>',
        '<span itemprop="valueJsType">string</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

const keyArrayMapHash = CryptoHelpers.createCryptoHash(keyArrayMap);

const typedKeyArrayMap = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="name">A =&gt; B</span>',
        '<span itemprop="valuesAreArrays">true</span>',
        '<span itemprop="keyJsType">number</span>',
        '<span itemprop="valueJsType">number</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">42</span>',
            '<span itemprop="value">123.123</span>',
            '<span itemprop="value">12.13</span>',
            '<span itemprop="value">1.23e-17</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">142</span>',
            '<span itemprop="value">123.123</span>',
            '<span itemprop="value">12.13</span>',
            '<span itemprop="value">1.23e-17</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">2242</span>',
            '<span itemprop="value">3.14</span>',
            '<span itemprop="value">12132323.13</span>',
            '<span itemprop="value">2.23e28</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

const typedKeyArrayMapHash = CryptoHelpers.createCryptoHash(typedKeyArrayMap);

const keyValueMap = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="name">Date =&gt; Object</span>',
        '<span itemprop="valuesAreArrays">false</span>',
        '<span itemprop="keyJsType">number</span>',
        '<span itemprop="valueJsType">string</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145120353.262</span>',
            '<span itemprop="value">8a0544d5a654dea08594e7747defe8fe34d8a83e5c67c5a7cf7bd6e8ab9191b5</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145120361.2334</span>',
            '<span itemprop="value">e3490c07dfe3b05f8a894abce107567e5bd271169ad3ab7b8582f590fdf7a2a2</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145120373.4124</span>',
            '<span itemprop="value">565b85cf35b61365f49f5a3dc2b59a723baae421eacee3cacfec939e7590c946</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145120387.9412</span>',
            '<span itemprop="value">9aed99560e8593e8db2eeb645e0414692c73054d969231ba4728cd8abdc33ab1</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145121192.7185</span>',
            '<span itemprop="value">fdc55c8cef53ca81c1846b1873dd235306fa97f1cba5b8d9cbb5611cf27e5983</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145121256.2456</span>',
            '<span itemprop="value">6e5ce975ba39508d4a7ff2ed76d2fb428fbd39e1e5467492d6daca50cf405485</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1495145121344.0146</span>',
            '<span itemprop="value">48bb67bf7dbbcc021979422686bd9beb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

const keyValueMapHash = CryptoHelpers.createCryptoHash(keyValueMap);

const typedKeyValueMap = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="name">MyKey =&gt; MyObjectLiteral</span>',
        '<span itemprop="valuesAreArrays">false</span>',
        '<span itemprop="keyJsType">number</span>',
        '<span itemprop="valueJsType">object</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1</span>',
            '<span itemprop="value">{"aToB":false,"life":{"meaning":null}}</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">2</span>',
            '<span itemprop="value">{"prop1":1,"prop2":2,"prop3":3}</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">3</span>',
            '<span itemprop="value">{"aToB":true,"foo":"bar","life":{"meaning":42}}</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

const typedKeyValueMapHash = CryptoHelpers.createCryptoHash(typedKeyValueMap);

// simulated key/value storage
const maps = {
    [keyArrayMapHash]: keyArrayMap,
    [typedKeyArrayMapHash]: typedKeyArrayMap,
    [keyValueMapHash]: keyValueMap,
    [typedKeyValueMapHash]: typedKeyValueMap
};

describe('Map query tests', () => {
    // For this test replace these storage functions so that we don't actually go to storage.
    // Replace the replacement with the original in after().
    before(() => {
        sinon
        .stub(StorageUnversionedObjects, 'getObjectAsObjectWithType')
        .callsFake((hash, type) => {
            if (type !== 'KeyValueMap') {
                throw new TypeError(`Parameter "type" should be "KeyValueMap" but is "${type}"`);
            }

            return Promise.resolve(
                MicrodataToObject.convert(maps[hash])
            );
        });

        sinon
        .stub(StorageBase, 'readUTF8TextFile')
        .callsFake((hash, caller) => Promise.resolve(maps[hash]));
    });

    it('should find a single value by key', async () => {
        const value = await MapQuery.getValueByKeyString(
            keyValueMapHash,
            '1495145121192.7185'
        );
        return expect(value).to.equal(
            'fdc55c8cef53ca81c1846b1873dd235306fa97f1cba5b8d9cbb5611cf27e5983'
        );
    });

    it('should find an array of values by key', async () => {
        const array = await MapQuery.getArrayByKeyString(
            keyArrayMapHash,
            '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        );
        return expect(array).to.deep.equal([
            '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        ]);
    });

    it('should find an object (JSON) value by key', async () => {
        const value = await MapQuery.getValueByKeyString(typedKeyValueMapHash, '2');
        return expect(value).to.deep.equal({prop1: 1, prop2: 2, prop3: 3});
    });

    it('should find a numeric array value by key', async () => {
        const value = await MapQuery.getArrayByKeyString(typedKeyArrayMapHash, '142');
        return expect(value).to.deep.equal([123.123, 12.13, 1.23e-17]);
    });

    it('should FAIL to find non-existing keys', async () => {
        const value1 = await MapQuery.getValueByKeyString(
            typedKeyValueMapHash, 'nonsense'
        )
        .catch(err => err);

        expect(value1 instanceof Error).to.equal(true);
        expect(value1.message).to.equal('Itemprop key "nonsense" not found in ' + typedKeyValueMap);

        const value2 = await MapQuery.getArrayByKeyString(
            typedKeyArrayMapHash, 'nonsense'
        )
        .then(() => ({}))
        .catch(err => err);

        expect(value2 instanceof Error).to.equal(true);
        expect(value2.message).to.equal('Itemprop key "nonsense" not found in ' + typedKeyArrayMap);
    });

    it('should FAIL on the wrong map type (1:1 vs. 1:N)', async () => {
        const value1 = await MapQuery.getArrayByKeyString(
            typedKeyValueMapHash, '2'
        )
        .then(() => ({}))
        .catch(err => err);

        expect(value1 instanceof TypeError).to.equal(true);
        expect(value1.message).to.equal(
            'Map ' + typedKeyValueMapHash + ' is a 1:1 map, use getValueByKeyString()'
        );

        const value2 = await MapQuery.getValueByKeyString(
            typedKeyArrayMapHash, '142'
        )
        .catch(err => err);

        expect(value2 instanceof TypeError).to.equal(true);
        expect(value2.message).to.equal(
            'Map ' + typedKeyArrayMapHash + ' is a 1:N map, use getArrayByKeyString()'
        );
    });

    it('should find all keys', async () => {
        const value1 = await MapQuery.allKeys(keyArrayMapHash);
        expect(value1).to.deep.equal([
            '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
        ]);

        const value2 = await MapQuery.allKeys(typedKeyArrayMapHash);
        expect(value2).to.deep.equal([42, 142, 2242]);

        const value3 = await MapQuery.allKeys(keyValueMapHash);
        expect(value3).to.deep.equal([
            1495145120353.262,
            1495145120361.2334,
            1495145120373.4124,
            1495145120387.9412,
            1495145121192.7185,
            1495145121256.2456,
            1495145121344.0146
        ]);

        const value4 = await MapQuery.allKeys(typedKeyValueMapHash);
        expect(value4).to.deep.equal([1, 2, 3]);
    });

    it('should find all values', async () => {
        const value1 = await MapQuery.allArrayValues(keyArrayMapHash);
        expect(value1).to.deep.equal([
            [
                '25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            ],
            [
                '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            ],
            [
                '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            ]
        ]);

        const value2 = await MapQuery.allArrayValues(typedKeyArrayMapHash);
        // noinspection ConfusingFloatingPointLiteralJS
        expect(value2).to.deep.equal([
            [123.123, 12.13, 1.23e-17],
            [123.123, 12.13, 1.23e-17],
            [3.14, 12132323.13, 2.23e+28]
        ]);

        const value3 = await MapQuery.allValues(keyValueMapHash);
        expect(value3).to.deep.equal([
            '8a0544d5a654dea08594e7747defe8fe34d8a83e5c67c5a7cf7bd6e8ab9191b5',
            'e3490c07dfe3b05f8a894abce107567e5bd271169ad3ab7b8582f590fdf7a2a2',
            '565b85cf35b61365f49f5a3dc2b59a723baae421eacee3cacfec939e7590c946',
            '9aed99560e8593e8db2eeb645e0414692c73054d969231ba4728cd8abdc33ab1',
            'fdc55c8cef53ca81c1846b1873dd235306fa97f1cba5b8d9cbb5611cf27e5983',
            '6e5ce975ba39508d4a7ff2ed76d2fb428fbd39e1e5467492d6daca50cf405485',
            '48bb67bf7dbbcc021979422686bd9beb97e77ef34591779a43eadd0e8ca5baef'
        ]);

        const value4 = await MapQuery.allValues(typedKeyValueMapHash);
        expect(value4).to.deep.equal([
            {aToB: false, life: {meaning: null}},
            {prop1: 1, prop2: 2, prop3: 3},
            {aToB: true, foo: 'bar', life: {meaning: 42}}
        ]);
    });

    it('should find all entries', async () => {
        const value1 = await MapQuery.allArrayEntries(keyArrayMapHash);
        expect(value1).to.deep.equal([
            [
                '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                [
                    '25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                ]
            ],
            [
                '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                [
                    '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                ]
            ],
            [
                '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                [
                    '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                ]
            ]
        ]);

        const value2 = await MapQuery.allArrayEntries(typedKeyArrayMapHash);
        // noinspection ConfusingFloatingPointLiteralJS
        expect(value2).to.deep.equal([
            [
                42,
                [123.123, 12.13, 1.23e-17]
            ],
            [
                142,
                [123.123, 12.13, 1.23e-17]
            ],
            [
                2242,
                [3.14, 12132323.13, 2.23e+28]
            ]
        ]);

        const value3 = await MapQuery.allEntries(keyValueMapHash);
        expect(value3).to.deep.equal([
            [
                1495145120353.262,
                '8a0544d5a654dea08594e7747defe8fe34d8a83e5c67c5a7cf7bd6e8ab9191b5'
            ],
            [
                1495145120361.2334,
                'e3490c07dfe3b05f8a894abce107567e5bd271169ad3ab7b8582f590fdf7a2a2'
            ],
            [
                1495145120373.4124,
                '565b85cf35b61365f49f5a3dc2b59a723baae421eacee3cacfec939e7590c946'
            ],
            [
                1495145120387.9412,
                '9aed99560e8593e8db2eeb645e0414692c73054d969231ba4728cd8abdc33ab1'
            ],
            [
                1495145121192.7185,
                'fdc55c8cef53ca81c1846b1873dd235306fa97f1cba5b8d9cbb5611cf27e5983'
            ],
            [
                1495145121256.2456,
                '6e5ce975ba39508d4a7ff2ed76d2fb428fbd39e1e5467492d6daca50cf405485'
            ],
            [
                1495145121344.0146,
                '48bb67bf7dbbcc021979422686bd9beb97e77ef34591779a43eadd0e8ca5baef'
            ]
        ]);

        const value4 = await MapQuery.allEntries(typedKeyValueMapHash);
        expect(value4).to.deep.equal([
            [
                1,
                {aToB: false, life: {meaning: null}}
            ],
            [
                2,
                {prop1: 1, prop2: 2, prop3: 3}
            ],
            [
                3,
                {aToB: true, foo: 'bar', life: {meaning: 42}}
            ]
        ]);
    });

    after(() => {
        // $FlowExpectedError - Flow does not know about sinon - that's okay
        StorageUnversionedObjects.getObjectAsObjectWithType.restore();
        // $FlowExpectedError - Flow does not know about sinon - that's okay
        StorageBase.readUTF8TextFile.restore();
    });
});
