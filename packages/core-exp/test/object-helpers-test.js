// @flow
'use strict';

const expect = require('chai').expect;

const sinon = require('sinon');

const ObjectToMicrodata = require('../lib/object-to-microdata.js');
const MicrodataToObject = require('../lib/microdata-to-object.js');
const CryptoHelpers = require('../lib/system/crypto-helpers.js');
const ObjectHelpers = require('../lib/object-helpers.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');

const TestTypes = require('./_register-types.js');

/**
 * The simulated filesystem
 * @type {{SHA256Hash, string}}
 */
const files = {};

const obj = {
    type: 'ImapAccount',
    DUMMY: 42,
    email: 'hasenstein@yahoo.com',
    host: 'demo.somewhere.com',
    user: 'testuser',
    password: 'secret',
    port: 42
};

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

let testMicrodataHash/*: SHA256Hash*/;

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

describe('Object helpers tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(async () => {
        sinon
        .stub(StorageUnversionedObjects, 'getObject')
        .callsFake(
            hash => Promise.resolve(MicrodataToObject.convert(files[hash]))
        );

        TestTypes.addTestTypes();

        testMicrodataHash = await CryptoHelpers.createCryptoHash(testMicrodata);

        files[(testMicrodataHash/*: string*/)] = testMicrodata;
    });

    it(
        'calculateIdHashOfObj should create ID obj. different from one with only ID properties',
        async () => {
            expect(await ObjectHelpers.calculateIdHashOfObj(obj)).to.not.equal(
                await ObjectHelpers.calculateHashOfObj(obj)
            );
        }
    );

    it('calculateObjIdHash should create object ID', async () => {
        expect(await ObjectHelpers.calculateIdHashOfObj(obj)).to.equal(
            // ID hash
            await CryptoHelpers.createCryptoHash(
                ObjectToMicrodata.convert(obj, true)
            )
        );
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
            versionedReferences: [
                {
                    'hash': '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                    'id': '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                    'type': 'Reference'
                }
            ],
            unversionedReferences: [
                {
                    'hash': '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1',
                    'type': 'Reference'
                },
                {
                    'hash': 'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784',
                    'type': 'Reference'
                },
                {
                    'hash': '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e',
                    'type': 'Reference'
                }
            ],
            idReferences: [
                {
                    'id': '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3',
                    'type': 'Reference'
                },
                {
                    'id': '51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45',
                    'type': 'Reference'
                }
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

    // Test nested object
    it('should find all links in a PlanEnd object', () => {
        expect(
            ObjectHelpers.findLinks({
                type: 'PlanEnd',
                // $FlowExpectedError - does not see that this is SHA256Hash type
                plan: '4e74b2dded6687e3095b9963c6b831952ac177fabddbbb820c3f55e5b9c0aa29',
                startTime: 1522098919543,
                endTime: 1522098919575,
                child: [],
                objectVersioned: [
                    {
                        object: {
                            type: 'Reference',
                            hash: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                            id: '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
                        },
                        objType: 'Person',
                        status: 'new',
                        timestamp: 1522098919563
                    }
                ],
                objectUnversioned: [
                    {
                        object: {
                            type: 'Reference',
                            hash: '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                        },
                        objType: 'KeyValueMap',
                        status: 'new'
                    },
                    {
                        object: {
                            type: 'Reference',
                            hash: 'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
                        },
                        objType: 'ReferenceTest',
                        status: 'new'
                    }
                ],
                clob: [
                    {
                        objHash: '123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b',
                        status: 'new'
                    }
                ],
                blob: [
                    {
                        objHash: '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                        status: 'new'
                    },
                    {
                        objHash: '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                        status: 'new'
                    },
                    {
                        objHash: '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                        status: 'new'
                    }
                ],
                returns: [
                    '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                ]
            })
        )
        .to.deep.equal({
            versionedReferences: [
                {
                    type: 'Reference',
                    hash: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                    id: '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
                }
            ],
            unversionedReferences: [
                {
                    type: 'Reference',
                    hash: '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                },
                {
                    type: 'Reference',
                    hash: 'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
                }
            ],
            idReferences: [],
            blobs: [
                '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
            ],
            clobs: [
                '123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b'
            ]
        });
    });

    it('should extract Reference objects from Email object', async () => {
        const obj = await StorageUnversionedObjects.getObject(testMicrodataHash);

        const allLinks = ObjectHelpers.findLinks(obj);

        expect(
            allLinks.versionedReferences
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

    it('should create a read-only real-time tracking object of an object', () => {
        const obj/*: Object*/ = {
            a: 1,
            b: true,
            c: [1, 2, 3],
            d: {foo: 'bar'},
            s: Symbol.for('test')
        };

        const trackingObj = ObjectHelpers.createReadonlyTrackingObj(obj);

        const readFn = key => () => trackingObj[key];

        const writeFn = key => () => {
            // $FlowExpectedError "is not writable"
            trackingObj[key] = 'other';
        };

        // Access to all primitive type properties only
        expect(trackingObj.a).to.equal(1);
        expect(trackingObj.b).to.equal(true);
        expect(readFn('c')).to.throw(Error, 'Access to "c" denied: Reference to a mutable object');
        expect(readFn('d')).to.throw(Error, 'Access to "d" denied: Reference to a mutable object');
        expect(trackingObj.s).to.equal(Symbol.for('test'));

        expect(writeFn('a')).to.throw(Error, 'Write access to "a" denied');
        expect(writeFn('b')).to.throw(Error, 'Write access to "b" denied');
        expect(writeFn('c')).to.throw(Error, 'Write access to "c" denied');
        expect(writeFn('d')).to.throw(Error, 'Write access to "d" denied');
        expect(writeFn('s')).to.throw(Error, 'Write access to "s" denied');

        // Does it track changes?
        obj.a = 42;
        obj.b = false;
        obj.s = Symbol.for('other');
        expect(trackingObj.a).to.equal(42);
        expect(trackingObj.b).to.equal(false);
        expect(trackingObj.s).to.equal(Symbol.for('other'));

        // Change the type of value (temporarily)
        // Does it deny access now?
        // $FlowExpectedError
        obj.a = [5, 6, 7];
        expect(readFn('a')).to.throw(Error, 'Access to "a" denied: Reference to a mutable object');

        // Reset to original state
        obj.a = 1;
        obj.b = true;
        obj.s = Symbol.for('test');

        // Access to all properties including object references (DANGER - mutable)
        const trackingObjWithReferences = ObjectHelpers.createReadonlyTrackingObj(obj, true);

        expect(trackingObjWithReferences).to.deep.equal(obj);
        obj.a = 123;
        obj.b = 123;
        obj.c = false;
        obj.s = Symbol.for('luck');
        trackingObjWithReferences.d.newProp = 1;  // Mutate the referenced object - no protection
        expect(trackingObjWithReferences).to.deep.equal(obj);
    });

    after(() => {
        // $FlowExpectedError - Flow does not know about restore() - that's okay
        StorageUnversionedObjects.getObject.restore();
    });
});
