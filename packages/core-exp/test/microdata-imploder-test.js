'use strict';

/* eslint-disable no-unreachable */
return;

const chai = require('chai');
const expect = chai.expect;
const sinon = require('sinon');

// Storage-initialization is not required, since the test imports the storage module only to
// overwrite the storage method(s) used by the imploder, so that it does not touch the actual
// storage but simulates it from data stored in RAM.
const StorageBase = require('../lib/system/storage-base.js');
const StorageBaseCommon = require('../lib/storage-base-common.js');

const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const MicrodataToObject = require('../lib/microdata-to-object.js');
const MicrodataImploder = require('../lib/microdata-imploder.js');

require('./_register-types.js');

const OBJECTS = {
    /*eslint-disable indent*/ // @formatter:off
    '3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c': [
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">someone@somewhere.org</span>',
        '</span>'
    ].join(''),
    'a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a': [
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">someother@someother.com</span>',
        '</span>'
    ].join(''),
    'a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd': [
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="email">yetanother@somewhereelse.com</span>',
        '</span>'
    ].join(''),
    /*'e9a287f8871b059289fffa253826b7608e6183a944eeb61c59e7f174e463043c': [
        '<span itemscope itemtype="http://gecko.io/Person">',
            '<span itemprop="altemail" itemscope itemtype="http://gecko.io/Reference">',
                `<a itemprop="hash" href="3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c">3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c</a>`,
            '</span>',
            '<span itemprop="email">yetanother@somewhereelse.com</span>',
        '</span>'
    ].join(''),*/
    'b67835c9de01e7d8068e12cec81680dff0f561349f7d9299b5c9c0c758f2b412': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Mascha</span>',
        '</span>'
    ].join(''),
    'f1a8c638bee0648f9d08c83ad61f48302bde5ce4f513042456ea234606d42699': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Wascha</span>',
        '</span>'
    ].join(''),
    '7975f98d495c923f1f10c6962b0f24569ad56baf29d6b13c1c90a21b18d7c1c5': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Sascha</span>',
            '<span itemprop="child" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="b67835c9de01e7d8068e12cec81680dff0f561349f7d9299b5c9c0c758f2b412">b67835c9de01e7d8068e12cec81680dff0f561349f7d9299b5c9c0c758f2b412</a>',
            '</span>',
            '<span itemprop="child" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="f1a8c638bee0648f9d08c83ad61f48302bde5ce4f513042456ea234606d42699">f1a8c638bee0648f9d08c83ad61f48302bde5ce4f513042456ea234606d42699</a>',
            '</span>',
        '</span>'
    ].join(''),
    '14312c51b896800c07e235c79eee669ac4311503c45ba5092a71b121db7c21c5': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Tascha</span>',
            '<span itemprop="child" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="7975f98d495c923f1f10c6962b0f24569ad56baf29d6b13c1c90a21b18d7c1c5">7975f98d495c923f1f10c6962b0f24569ad56baf29d6b13c1c90a21b18d7c1c5</a>',
            '</span>',
        '</span>'
    ].join(''),
    //'5020d967b67cca724b0e8e851026c1cad80d7b34e8032c7f7d3d65c285f9e168': [
    'b6e8a94cd770c225ba358a0762c9ffa9023aa261e76e9ed297b6c9cbe5dcc4ac': [
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c">' +
                    '3cb6815291af975b7b2d13dbee5d5c68aea935062adaaf38863657a5cc10fc6c' +
                '</a>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a">' +
                    'a4b23e8104facb06db172752fe645fc15a9a45a092b5c0bea1cbee9470755c3a' +
                '</a>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd">' +
                    'a80521ed3ec2569ad582bef7278a1f48134591a65360ed848a8629d05b59b3fd' +
                '</a>',
            '</span>',
            '<span itemprop="date">1438418318011</span>',
            '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77043efeafee42c006d875ca557d076f</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
        '</span>'
    ].join(''),
    '9d29aa6d4a2233cbf23d919079525be5e68ee345cc79c329207d373403bca129': [
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someone@somewhere.org</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">someother@someother.com</span>',
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">yetanother@somewhereelse.com</span>',
            '</span>',
            '<span itemprop="date">1438418318011</span>',
            '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE 455a95dae395c5ac4350c587197774fa77043efeafee42c006d875ca557d076f</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
        '</span>'
    ].join(''),
    '08c439b1fb8123171228a5883776515d95efe5cb7408f27ac87b1d6b75e6a5ae': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Nascha</span>',
            '<span itemprop="child" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="14312c51b896800c07e235c79eee669ac4311503c45ba5092a71b121db7c21c5">14312c51b896800c07e235c79eee669ac4311503c45ba5092a71b121db7c21c5</a>',
            '</span>',
        '</span>'
    ].join(''),
    '32da60b80be0f6ffa9a3ad2622a3381a1ee92bed324ba363318a2eb3fc896378': [
        '<span itemscope itemtype="http://gecko.io/Matrjoschka">',
            '<span itemprop="name">Nascha</span>',
            '<span itemprop="child" itemscope itemtype="http://gecko.io/Matrjoschka">',
                '<span itemprop="name">Tascha</span>',
                '<span itemprop="child" itemscope itemtype="http://gecko.io/Matrjoschka">',
                    '<span itemprop="name">Sascha</span>',
                    '<span itemprop="child" itemscope itemtype="http://gecko.io/Matrjoschka">',
                        '<span itemprop="name">Mascha</span>',
                    '</span>',
                    '<span itemprop="child" itemscope itemtype="http://gecko.io/Matrjoschka">',
                        '<span itemprop="name">Wascha</span>',
                    '</span>',
                '</span>',
            '</span>',
        '</span>'
    ].join('')
    /*eslint-enabled indent*/ // @formatter:on
};

// Sanity check to see if anyone edited the strings without adjusting the crypto hash
Object.keys(OBJECTS).forEach(key => {
    // Run the conversion to check the microdata is valid, it will throw an Error if it isn't
    MicrodataToObject.convert(OBJECTS[key]);
    const hash = CryptoHelpers.createCryptoHash(OBJECTS[key]);
    if (key !== hash) {
        throw new Error(`Crypto key ${key} expected but actual hash is ${hash}`);
    }
});

// Overwrite the storage method so that the test does not actually store anything.
describe('Microdata Imploder tests', () => {
    // For this test replace these storage functions so that we don't actually go
    // to storage. Replace the replacement with the original in after().
    before(() => {
        // The imploder only uses this one storage method:
        sinon.stub(StorageBase, 'readUTF8TextFile').callsFake((hash, caller) => {
            if (typeof OBJECTS[hash] === 'string') {
                return Promise.resolve(OBJECTS[hash]);
            } else {
                return Promise.reject(new StorageBaseCommon.FileNotFoundError(
                    hash
                ));
            }
        });
    });

    it('should implode an Email microdata ONE object', async () => {
        const imploded = await MicrodataImploder.implode(
            'b6e8a94cd770c225ba358a0762c9ffa9023aa261e76e9ed297b6c9cbe5dcc4ac'
        );

        expect(
            CryptoHelpers.createCryptoHash(imploded)
        )
        .to.equal('9d29aa6d4a2233cbf23d919079525be5e68ee345cc79c329207d373403bca129');
    });

    it('should return unchanged an object that has no references', async () => {
        const imploded = await MicrodataImploder.implode(
            '9d29aa6d4a2233cbf23d919079525be5e68ee345cc79c329207d373403bca129'
        );

        expect(
            CryptoHelpers.createCryptoHash(imploded)
        )
        .to.equal('9d29aa6d4a2233cbf23d919079525be5e68ee345cc79c329207d373403bca129');
    });

    it('should implode an object AND recurse to include an object referenced by an included object',
        async () => {
            // THIS OBJECT IS FAKE - it's sole purpose is to test recursive includes.
            const imploded = await MicrodataImploder.implode(
                '08c439b1fb8123171228a5883776515d95efe5cb7408f27ac87b1d6b75e6a5ae'
            );

            expect(
                CryptoHelpers.createCryptoHash(imploded)
            )
            .to.equal('32da60b80be0f6ffa9a3ad2622a3381a1ee92bed324ba363318a2eb3fc896378');
        });

    it('should return an error', async () => {
        const failure = await MicrodataImploder.implode(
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

    after(() => {
        // $FlowFixMe Flow does not know about sinon - that's okay
        StorageBase.readUTF8TextFile.restore();
    });
});
