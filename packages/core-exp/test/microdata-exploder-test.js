'use strict';

/* eslint-disable no-unreachable */
return;

const chai = require('chai');
const expect = chai.expect;

const sinon = require('sinon');

const MicrodataExploder = require('../lib/microdata-exploder.js');
const StorageBase = require('../lib/system/storage-base.js');
const StorageBaseCommon = require('../lib/storage-base-common.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectToMicrodata = require('../lib/object-to-microdata.js');

const OBJECTS = {};

[
    /*eslint-disable indent*/ // @formatter:off
    [
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someone@somewhere.org</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someother@someother.com</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">yetanother@somewhereelse.com</span>',
            '</span>',
            '<span itemprop="subject">UNIQUE SUBJECT</span>',
            '<span itemprop="date">1427877518000</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
        '</span>'
    ].join(''),
    [
        // 3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">someone@somewhere.org</span>',
        '</span>'
    ].join(''),
    [
        // a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">someother@someother.com</span>',
        '</span>'
    ].join(''),
    [
        // a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">yetanother@somewhereelse.com</span>',
        '</span>'
    ].join(''),
    [
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c">3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c</a>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a">a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a</a>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd">a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd</a>',
            '</span>',
            '<span itemprop="subject">UNIQUE SUBJECT</span>',
            '<span itemprop="date">1427877518000</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
        '</span>'
    ].join(''),
    // an object with a broken sub-object
    [
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someone@somewhere.org</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someother@someother.com</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">yetanother@somewhereelse.com',  // ERROR
            '</span>',
            '<span itemprop="subject">UNIQUE SUBJECT</span>',
            '<span itemprop="date">1427877518000</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
        '</span>'
    ].join('')
    /*eslint-enabled indent*/ // @formatter:on
].forEach(microdata => {
    OBJECTS[CryptoHelpers.createCryptoHash(microdata)] = microdata;
    return microdata;
});

const HASHES = Object.keys(OBJECTS);

// Sanity check to see if anyone edited the strings without adjusting the crypto hash
Object.keys(OBJECTS).forEach(key => {
    const hash = CryptoHelpers.createCryptoHash(OBJECTS[key]);

    if (key !== hash) {
        throw new Error(`Crypto key ${key} expected but actual hash is ${hash}`);
    }
});

describe('Microdata Exploder tests', () => {
    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    before(() => {
        sinon.stub(StorageBase, 'readUTF8TextFile').callsFake(
            (hash, caller) => Promise.resolve(OBJECTS[hash])
        );

        sinon.stub(StorageUnversionedObjects, 'storeUnversionedObject').callsFake(
            obj => Promise.resolve(
                CryptoHelpers.createCryptoHash(
                    ObjectToMicrodata.convert(obj)
                )
            )
        );
    });

    it('should convert imploded JS "Email" object to microdata', async () => {
        expect(
            await MicrodataExploder.explode(HASHES[0])
        )
        .to.equal(HASHES[4]);
    });

    it('should return an object without includes unaltered', async () => {
        expect(
            await MicrodataExploder.explode(HASHES[4])
        )
        .to.equal(HASHES[4]);
    });

    it('should return an error for a non-existent object (hash)', async () => {
        const failure = await MicrodataExploder
        .explode(
            '000000000000000000000000000000000fffffffffffffffffffffffffffffff'
        )
        .catch(err =>
            ({isError: err instanceof StorageBaseCommon.FileNotFoundError, message: err.message})
        );

        expect(failure.isError).to.equal(true);
        expect(failure.message).to.equal(
            '000000000000000000000000000000000fffffffffffffffffffffffffffffff'
        );
    });

    it('should return an error for a broken object (hash)', async () => {
        const failure = await MicrodataExploder
        .explode(HASHES[5])
        .catch(err =>
            ({isError: err instanceof Error, message: err.message})
        );

        expect(failure.isError).to.equal(true);
        expect(failure.message).to.equal('Invalid microdata');
    });

    after(() => {
        // $FlowExpectedError - Flow does not know about sinon - that's okay
        StorageBase.readUTF8TextFile.restore();
        // $FlowExpectedError - Flow does not know about sinon - that's okay
        StorageUnversionedObjects.storeUnversionedObject.restore();
    });
});
