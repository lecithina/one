"use strict";

var _chai = require("chai");

var CryptoHelpers = require("../lib/system/crypto-helpers");

var TypeChecks = require("../lib/util/type-checks");

const s1 = ['<span itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<span itemprop="from" itemscope itemtype="http://refin.io/Reference">', '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '<span itemprop="type">Person</span>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/Reference">', '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '<span itemprop="type">Person</span>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/Reference">', '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' + 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' + '</a>', '<span itemprop="type">Person</span>', '</span>', '<span itemprop="date">1438418318011</span>', '<span itemprop="subject">Zwei Anhänge</span>', '<span itemprop="html">' + '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' + '</span>', '<span itemprop="text">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</span>', '<span itemprop="attachment">' + '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' + '</span>', '<span itemprop="attachment">' + 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' + '</span>', '<span itemprop="rawEmail">' + '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' + '</span>', '</span>'].join('');
describe('Crypto-helpers tests', () => {
  let testHash;
  before(async () => {
    testHash = await CryptoHelpers.createCryptoHash('foobar');
  });
  it('should create a correct SHA-256 hash', async () => {
    (0, _chai.expect)((await CryptoHelpers.createCryptoHash(s1))).to.equal('ac64e252296f9d072ddc0bfa6780fe9a1aa65ac75203c0328a759f128a3b12c3');
  });
  it('should regex-check that string is a valid hash', () => {
    (0, _chai.expect)(TypeChecks.isHash(testHash)).to.equal(true);
  });
  it('should regex-check that these strings are NOT valid hashes', () => {
    (0, _chai.expect)(TypeChecks.isHash(testHash.substr(1))).to.equal(false);
    (0, _chai.expect)(TypeChecks.isHash('testHash'.toUpperCase())).to.equal(false);
  });
  it('should create random hexaddecimal strings of the desired length', async () => {
    (0, _chai.expect)((await CryptoHelpers.createRandomString(32)).length).to.equal(32);
    (0, _chai.expect)((await CryptoHelpers.createRandomString(481)).length).to.equal(481);
    (0, _chai.expect)((await CryptoHelpers.createRandomSHA256Hash()).length).to.equal(64);
    (0, _chai.expect)(TypeChecks.isHash((await CryptoHelpers.createRandomSHA256Hash()))).to.be.true;
    (0, _chai.expect)(TypeChecks.ensureHash((await CryptoHelpers.createRandomSHA256Hash()))).to.exist;
    (0, _chai.expect)((await CryptoHelpers.createRandomString(32))).to.not.equal((await CryptoHelpers.createRandomString(32)));
    (0, _chai.expect)((await CryptoHelpers.createRandomString(332))).to.not.equal((await CryptoHelpers.createRandomString(332)));
  });
});