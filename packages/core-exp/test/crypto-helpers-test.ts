/* eslint-disable @typescript-eslint/no-var-requires */

import {expect} from 'chai';
import * as CryptoHelpers from '../lib/system/crypto-helpers';
import * as TypeChecks from '../lib/util/type-checks';
import {SHA256Hash} from '@OneCoreTypes';

const s1 = [
    '<span itemscope itemtype="http://refin.io/OneTest$Email">',
    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
    '<a itemprop="from" data-type="id" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
        '</a>',
    '<a itemprop="to" data-type="id" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
        '</a>',
    '<a itemprop="to" data-type="id" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
        '</a>',
    '<span itemprop="date">1438418318011</span>',
    '<span itemprop="subject">Zwei Anhänge</span>',
    '<a itemprop="html" data-type="clob" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' +
        '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
        '</a>',
    '<a itemprop="text" data-type="blob" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<a itemprop="attachment" data-type="blob" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' +
        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
        '</a>',
    '<a itemprop="attachment" data-type="blob" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' +
        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
        '</>',
    '<a itemprop="rawEmail" data-type="blob" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
        '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
        '</a>',
    '</span>'
].join('');

describe('Crypto-helpers tests', () => {
    let testHash: SHA256Hash;

    before(async () => {
        testHash = await CryptoHelpers.createCryptoHash('foobar');
    });

    it('should create a correct SHA-256 hash', async () => {
        expect(await CryptoHelpers.createCryptoHash(s1)).to.equal(
            'eef73d17db632e119297fddad49ec496a259706019d1026117abe22a005de0ee'
        );
    });

    it('should regex-check that string is a valid hash', () => {
        expect(TypeChecks.isHash(testHash)).to.equal(true);
    });

    it('should regex-check that these strings are NOT valid hashes', () => {
        // too short
        expect(TypeChecks.isHash(testHash.substr(1))).to.equal(false);
        // only lowercase
        expect(TypeChecks.isHash('testHash'.toUpperCase())).to.equal(false);
    });

    it('should create random hexaddecimal strings of the desired length', async () => {
        expect((await CryptoHelpers.createRandomString(32)).length).to.equal(32);
        expect((await CryptoHelpers.createRandomString(481)).length).to.equal(481);
        expect((await CryptoHelpers.createRandomSHA256Hash()).length).to.equal(64);
        expect(TypeChecks.isHash(await CryptoHelpers.createRandomSHA256Hash())).to.be.true;
        expect(TypeChecks.ensureHash(await CryptoHelpers.createRandomSHA256Hash())).to.exist;
        expect(await CryptoHelpers.createRandomString(32)).to.not.equal(
            await CryptoHelpers.createRandomString(32)
        );
        expect(await CryptoHelpers.createRandomString(332)).to.not.equal(
            await CryptoHelpers.createRandomString(332)
        );
    });
});
