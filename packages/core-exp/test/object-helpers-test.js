// @flow
'use strict';

const expect = require('chai').expect;

const sinon = require('sinon');

const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const MicrodataToObject = require('../lib/microdata-to-object.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');

const clone = require('../lib/clone-object.js').clone;

require('./_register-types.js');

/**
 * The simulated filesystem
 * @type {{SHA256Hash, string}}
 */
const files = {};

describe('Object helpers tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(() => {
        sinon
        .stub(StorageUnversionedObjects, 'getObject')
        .callsFake(
            hash => Promise.resolve(MicrodataToObject.convert(files[hash]))
        );
    });

    const obj = {
        type: 'ImapAccount',
        'DUMMY': 42,
        'email': 'hasenstein@yahoo.com',
        'host': 'demo.somewhere.com',
        'user': 'testuser'
    };

    const idHash = CryptoHelpers.createCryptoHash(
        ObjectToMicrodata.convert(obj, true)
    );

    const testMicrodata = [
        /*eslint-disable indent*/ // @formatter:off
        '<span itemscope itemtype="http://gecko.io/Email">',
            '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                '</a>',
                '<span itemprop="id">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>' +
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                '</a>',
                '<span itemprop="id">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>' +
            '</span>',
            '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                    'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                '</a>',
                '<span itemprop="id">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>' +
            '</span>',
            '<span itemprop="date">Sat Apr 01 1910 10:38:38 GMT+0200 (Mitteleuropäische Sommerzeit)</span>',
            '<span itemprop="subject">UNIQUE SUBJECT MAKES THIS FILE UNIQUE f6932c2374dcae897b03e3702d71dde1ba2465bce592dba4083219b9aabbd320</span>',
            '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
            '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
            '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
            '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
        '</span>'
        /*eslint-enabled indent*/ // @formatter:on
    ].join('');

    const testMicrodataHash = CryptoHelpers.createCryptoHash(testMicrodata);

    files[testMicrodataHash] = testMicrodata;

    const refTestObj = {
        type: 'ReferenceTest',
        versionedRef: [
            {
                type: 'Reference',
                hash: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                id: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
            }
        ],
        unversionedRef: [
            {
                type: 'Reference',
                hash: '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1'
            },
            {
                type: 'Reference',
                hash: 'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784'
            },
            {
                type: 'Reference',
                hash: '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
            }
        ],
        idRef: [
            {
                type: 'Reference',
                id: '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
            },
            {
                type: 'Reference',
                id: '51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45'
            }
        ],
        clob: [
            'f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6',
            '8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219'
        ],
        blob: [
            '4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803',
            '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
            'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        ]
    };

    it('calculateIdHashOfObj should create ID obj. different from one with only ID properties',
        () => {
            expect(ObjectHelpers.calculateIdHashOfObj(obj)).to.not.equal(
                ObjectHelpers.calculateHashOfObj(obj)
            );
        });

    it('calculateObjIdHash should create object ID', () => {
        expect(ObjectHelpers.calculateIdHashOfObj(obj)).to.equal(idHash);
    });

    it('should calculate the SHA256 hash of the test microdata', () => {
        expect(testMicrodataHash)
        .to.equal('53dbaea3d9d4732002ee4ff1571be9eee04cab8c0f129175ea15b17f1579a93c');
    });

    // It has an ID reference
    it('should find all links in a ReferenceTest object', () => {
        expect(
            ObjectHelpers.findLinks(refTestObj)
        )
        .to.deep.equal({
            objs: [
                '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1',
                'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784',
                '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
            ],
            ids: [
                '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3',
                '51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45'
            ],
            blobs: [
                '4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803',
                '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
            ],
            clobs: [
                'f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6',
                '8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219'
            ]
        });
    });

    it('should extract Reference objects from Email object', async () => {
        expect(
            ObjectHelpers.findReferenceObjects(
                await StorageUnversionedObjects.getObject(testMicrodataHash)
            )
        )
        .to.deep.equal([
            {
                type: 'Reference',
                hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                id: '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            },
            {
                type: 'Reference',
                hash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                id: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            },
            {
                type: 'Reference',
                hash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208',
                id: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            }
        ]);
    });

    it('should extract Reference objects from ReferenceTest object', () => {
        expect(
            ObjectHelpers.findReferenceObjects(refTestObj)
        )
        .to.deep.equal([
            {
                type: 'Reference',
                hash: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                id: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
            },
            {
                type: 'Reference',
                hash: '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1'
            },
            {
                type: 'Reference',
                hash: 'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784'
            },
            {
                type: 'Reference',
                hash: '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
            },
            {
                type: 'Reference',
                id: '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
            },
            {
                type: 'Reference',
                id: '51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45'
            }
        ]);
    });

    after(() => {
        // $FlowExpectedError - Flow does not know about restore() - that's okay
        StorageUnversionedObjects.getObject.restore();
    });
});
