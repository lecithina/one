/* eslint-disable @typescript-eslint/no-var-requires,@typescript-eslint/no-unsafe-call */

import {expect} from 'chai';

// August 2022: The types for "sinon" have a "FakeTimers not defined" issue, which is really
// hard to get rid of (they have commits that claim it is fixed, but it is not). We don't even
// use any of that. Until they fix their types we are better off not using those types.
// @ts-ignore
import * as sinon from 'sinon';

import {convertMicrodataToObject} from '../lib/microdata-to-object';

import type {BLOB, CLOB, Person} from '../lib/recipes';
import * as StorageUnversionedObjects from '../lib/storage-unversioned-objects';
import {createCryptoHash} from '../lib/system/crypto-helpers';
import {
    findLinkedHashesAndItempropsInObject,
    findLinkedHashesInObject
} from '../lib/util/object-find-links';
import type {SHA256Hash} from '../lib/util/type-checks';
import {ensureHash, ensureIdHash} from '../lib/util/type-checks';
import {addCoreRecipesToRuntime, clearRuntimeRecipes} from '../lib/object-recipes';
import type {OneTest$Email, OneTest$KeyValueMap, OneTest$ReferenceTest} from './_register-types';
import {addTestTypes} from './_register-types';

// The simulated filesystem
const files: Record<string, string> = {};

const testMicrodata = [
    '<div itemscope itemtype="//refin.io/OneTest$Email">',
    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
    '<ul itemprop="from">',
    '<li>',
    '<a data-type="id"' +
        '>' +
        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
        '</a>',
    '</li>',
    '</ul>',
    '<ul itemprop="to">',
    '<li>',
    '<a data-type="id"' +
        '>' +
        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
        '</a>',
    '</li>',
    '<li>',
    '<a data-type="id"' +
        '>' +
        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
        '</a>',
    '</li>',
    '</ul>',
    '<span itemprop="date">1438418318000</span>',
    '<span itemprop="subject">Zwei Anhänge</span>',
    '<a itemprop="html" data-type="clob">' +
        '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
        '</a>',
    '<a itemprop="text" data-type="blob">' +
        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
        '</a>',
    '<ul itemprop="attachment">',
    '<li>' +
        '<a data-type="blob">' +
        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
        '</a>' +
        '</li>' +
        '<li>' +
        '<a data-type="blob">' +
        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
        '</a>',
    '</li>',
    '</ul>',
    '<a itemprop="rawEmail" data-type="blob">' +
        '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
        '</a>',
    '</div>'
].join('');

let testMicrodataHash: SHA256Hash<OneTest$Email>;

const refTestObj: OneTest$ReferenceTest = {
    $type$: 'OneTest$ReferenceTest',
    versionedRef: [ensureHash('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')],
    unversionedRef: [
        ensureHash('63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1'),
        ensureHash('b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784'),
        ensureHash('5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e')
    ],
    idRef: [
        ensureIdHash('7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'),
        ensureIdHash('51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45')
    ],
    clob: [
        ensureHash<CLOB>('f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6'),
        ensureHash<CLOB>('8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219')
    ],
    blob: [
        ensureHash<BLOB>('4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803'),
        ensureHash<BLOB>('7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'),
        ensureHash<BLOB>('d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965')
    ]
};

// @todo implement more complex tests for this

describe('Object find references tests', () => {
    // Make sure the test file about to be created does not exist yet. We can just
    // blindly delete it because the name is the crypto hash of content that won't
    // occur anywhere else and is therefore unique to this test.
    before(async () => {
        addCoreRecipesToRuntime();
        sinon
            .stub(StorageUnversionedObjects, 'getObject')
            // The "any" type is because we don't have types for sinon, see message at the
            // import sinon statement
            .callsFake((hash: any) => Promise.resolve(convertMicrodataToObject(files[hash])));

        addTestTypes();

        testMicrodataHash = await createCryptoHash(testMicrodata);

        files[testMicrodataHash] = testMicrodata;
    });
    after(clearRuntimeRecipes);

    // It has an ID reference
    it('should find all links in a OneTest$ReferenceTest object (hash)', () => {
        expect(findLinkedHashesInObject(refTestObj)).to.deep.equal({
            references: [
                '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1',
                'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784',
                '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
            ],
            idReferences: [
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

    // It has an ID reference
    it('should find all links in a OneTest$ReferenceTest object (hash and itemprop)', () => {
        expect(findLinkedHashesAndItempropsInObject(refTestObj)).to.deep.equal({
            references: [
                {
                    itemprop: 'versionedRef',
                    hash: ensureHash(
                        '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                    )
                },
                {
                    itemprop: 'unversionedRef',
                    hash: ensureHash(
                        '63458d0ffd052c2dae1283a86f443be67ffc55544382d4c5cc28946c5725d0d1'
                    )
                },
                {
                    itemprop: 'unversionedRef',
                    hash: ensureHash(
                        'b434d5c0b11d867a54a14d50e3ec476e3e806d4b133f1a96deed518af853b784'
                    )
                },
                {
                    itemprop: 'unversionedRef',
                    hash: ensureHash(
                        '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                    )
                }
            ],
            idReferences: [
                {
                    itemprop: 'idRef',
                    hash: ensureIdHash(
                        '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
                    )
                },
                {
                    itemprop: 'idRef',
                    hash: ensureIdHash(
                        '51bb2ec3a48532dbf8922cc73b10638c2698783eee4ee9cb081328093b09fb45'
                    )
                }
            ],
            blobs: [
                {
                    itemprop: 'blob',
                    hash: ensureHash<BLOB>(
                        '4a2094ab1418294f1856e63f77e63d867b1f938e8c5e25129dc50b15f3807803'
                    )
                },
                {
                    itemprop: 'blob',
                    hash: ensureHash<BLOB>(
                        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
                    )
                },
                {
                    itemprop: 'blob',
                    hash: ensureHash<BLOB>(
                        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                    )
                }
            ],
            clobs: [
                {
                    itemprop: 'clob',
                    hash: ensureHash<CLOB>(
                        'f146357922940cac14f7d7854d7644785d4b30d570e4b1e74bfe08b09b0f80f6'
                    )
                },
                {
                    itemprop: 'clob',
                    hash: ensureHash<CLOB>(
                        '8a00bb61caa1a995d45fa82f8061af9e1c6daf384e46e43166b6876fd6d25219'
                    )
                }
            ]
        });
    });

    // Test nested object
    it('should find all links in a Plan object (hash)', () => {
        expect(
            findLinkedHashesInObject({
                $type$: 'Plan',
                parameters: '',
                moduleName: 'nothing',
                startTime: 1522098919543,
                endTime: 1522098919575,
                child: [],
                object: [
                    {
                        reference: ensureHash<Person>(
                            '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                        ),
                        type: 'Person',
                        status: 'new',
                        timestamp: 1522098919563
                    },
                    {
                        reference: ensureHash<OneTest$KeyValueMap>(
                            '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                        ),
                        type: 'OneTest$KeyValueMap',
                        status: 'new'
                    },
                    {
                        reference: ensureHash<OneTest$ReferenceTest>(
                            'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
                        ),
                        type: 'OneTest$ReferenceTest',
                        status: 'new'
                    }
                ],
                clob: [
                    {
                        reference: ensureHash<CLOB>(
                            '123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b'
                        ),
                        status: 'new'
                    }
                ],
                blob: [
                    {
                        reference: ensureHash<BLOB>(
                            '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    },
                    {
                        reference: ensureHash<BLOB>(
                            '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    },
                    {
                        reference: ensureHash<BLOB>(
                            '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    }
                ],
                errors: [],
                returns: [
                    ensureHash('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')
                ]
            })
        ).to.deep.equal({
            references: [
                '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e',
                'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
            ],
            idReferences: [],
            blobs: [
                '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890',
                '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
            ],
            clobs: ['123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b']
        });
    });

    // Test nested object
    it('should find all links in a Plan object (hash and itemprop)', () => {
        expect(
            findLinkedHashesAndItempropsInObject({
                $type$: 'Plan',
                parameters: '',
                moduleName: 'nothing',
                startTime: 1522098919543,
                endTime: 1522098919575,
                child: [],
                object: [
                    {
                        reference: ensureHash<Person>(
                            '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                        ),
                        type: 'Person',
                        status: 'new',
                        timestamp: 1522098919563
                    },
                    {
                        reference: ensureHash<OneTest$KeyValueMap>(
                            '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                        ),
                        type: 'OneTest$KeyValueMap',
                        status: 'new'
                    },
                    {
                        reference: ensureHash<OneTest$ReferenceTest>(
                            'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
                        ),
                        type: 'OneTest$ReferenceTest',
                        status: 'new'
                    }
                ],
                clob: [
                    {
                        reference: ensureHash<CLOB>(
                            '123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b'
                        ),
                        status: 'new'
                    }
                ],
                blob: [
                    {
                        reference: ensureHash<BLOB>(
                            '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    },
                    {
                        reference: ensureHash<BLOB>(
                            '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    },
                    {
                        reference: ensureHash<BLOB>(
                            '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                        ),
                        status: 'new'
                    }
                ],
                errors: [],
                returns: [
                    ensureHash('96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544')
                ]
            })
        ).to.deep.equal({
            references: [
                {
                    itemprop: 'object.reference',
                    hash: ensureHash(
                        '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                    )
                },
                {
                    itemprop: 'object.reference',
                    hash: ensureHash(
                        '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                    )
                },
                {
                    itemprop: 'object.reference',
                    hash: ensureHash(
                        'd16431b5e357d403df5c0721810745f962fa0cc23d52f225bd2072f31b6a0e1b'
                    )
                }
            ],
            idReferences: [],
            blobs: [
                {
                    itemprop: 'blob.reference',
                    hash: ensureHash<BLOB>(
                        '1962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                    )
                },
                {
                    itemprop: 'blob.reference',
                    hash: ensureHash<BLOB>(
                        '2962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                    )
                },
                {
                    itemprop: 'blob.reference',
                    hash: ensureHash<BLOB>(
                        '3962fa0cc23d52f225bd2072f31b6a0e1b123456789012345678901234567890'
                    )
                }
            ],
            clobs: [
                {
                    itemprop: 'clob.reference',
                    hash: ensureHash<CLOB>(
                        '123456789012345678901234567890f962fa0cc23d52f225bd2072f31b6a0e1b'
                    )
                }
            ]
        });
    });

    it('should extract Reference objects from OneTest$Email object (hash)', async () => {
        const obj = await StorageUnversionedObjects.getObject(testMicrodataHash);

        const allLinks = findLinkedHashesInObject(obj);

        expect(allLinks.idReferences).to.deep.equal([
            'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
            '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
            'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
        ]);
    });

    it('should extract Reference objects from OneTest$Email object (hash and itemprop)', async () => {
        const obj = await StorageUnversionedObjects.getObject(testMicrodataHash);

        const allLinks = findLinkedHashesAndItempropsInObject(obj);

        expect(allLinks.idReferences).to.deep.equal([
            {
                itemprop: 'from',
                hash: ensureHash('cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184')
            },
            {
                itemprop: 'to',
                hash: ensureHash('1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184')
            },
            {
                itemprop: 'to',
                hash: ensureHash('aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208')
            }
        ]);
    });

    after(() => {
        (StorageUnversionedObjects.getObject as any).restore();
    });
});
