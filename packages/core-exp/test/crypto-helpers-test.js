// @flow
'use strict';

const expect = require('chai').expect;

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');

const CRYPTO_HASH_RE = require('../lib/storage-base-common.js').CRYPTO_HASH_RE;

const s1 = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/Email">',
        '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
        '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
            '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
            '<span itemprop="type">Person</span>',
        '</span>',
        '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
            '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
            '<span itemprop="type">Person</span>',
        '</span>',
        '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
            '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208</a>',
            '<span itemprop="type">Person</span>',
        '</span>',
        '<span itemprop="date">1438418318011</span>',
        '<span itemprop="subject">Zwei Anhänge</span>',
        '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
        '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
        '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
        '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
        '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

describe('Crypto-helpers tests', () => {
    it('should create a correct SHA-256 hash', () => {
        expect(CryptoHelpers.createCryptoHash(s1)).to.equal('4db97d824210fcd264312032365695ce5760b0af3093dca6406cb12d98b587e4');
    });

    const testHash = CryptoHelpers.createCryptoHash('foobar');

    it('should regex-check that string is a valid hash', () => {
        expect(ObjectHelpers.isHash(testHash)).to.equal(true);
    });

    it('should regex-check that these strings are NOT valid hashes', () => {
        // too short
        expect(ObjectHelpers.isHash(testHash.substr(1))).to.equal(false);
        // only lowercase
        expect(ObjectHelpers.isHash('testHash'.toUpperCase())).to.equal(false);
    });

    it('should create random hexaddecimal strings of the desired length', () => {
        expect(
            ObjectHelpers.isHash(
                CryptoHelpers.createRandomHexString(64)
            )
        ).to.equal(true);
        expect(CryptoHelpers.createRandomHexString(32).length).to.equal(32);
        expect(CryptoHelpers.createRandomHexString(32)).to.not.equal(CryptoHelpers.createRandomHexString(32));
    });
});
