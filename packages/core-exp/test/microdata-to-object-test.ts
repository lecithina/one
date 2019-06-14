/* eslint-disable @typescript-eslint/no-var-requires */

import {OneObjectTypes} from '@OneCoreTypes';
import {expect} from 'chai';
import {convertMicrodataToObject} from '../lib/microdata-to-object';

import {ORDERED_BY} from '../lib/recipes';
import * as ObjectUtils from '../lib/util/object';

import * as TestTypes from './_register-types';

describe('Microdata to Object conversion tests', () => {
    before(() => {
        TestTypes.addTestTypes();
    });

    it('should convert microdata of type "OneTest$Email" to a JS object', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                    'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</a>',
                '</span>',
                '<span itemprop="date">1438418318000</span>',
                '<span itemprop="subject">Zwei Anhänge</span>',
                '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">',
                '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' +
                    '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
                    '</a>',
                '</span>',
                '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
                    '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                    '</a>',
                '</span>',
                '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' +
                    '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
                    '</a>',
                '</span>',
                '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' +
                    'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
                    '</a>',
                '</span>',
                '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
                    '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
                    '</a>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'OneTest$Email',
            messageID: 'dummy-123.123@dummy.com',
            from: [
                {
                    type: 'ReferenceToId',
                    idHash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
                }
            ],
            to: [
                {
                    type: 'ReferenceToId',
                    idHash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
                },
                {
                    type: 'ReferenceToId',
                    idHash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
                }
            ],
            subject: 'Zwei Anhänge',
            date: 1438418318000,
            rawEmail: {
                type: 'ReferenceToBlob',
                hash: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
            },
            html: {
                type: 'ReferenceToClob',
                hash: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4'
            },
            text: {
                type: 'ReferenceToBlob',
                hash: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
            },
            attachment: [
                {
                    type: 'ReferenceToBlob',
                    hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
                },
                {
                    type: 'ReferenceToBlob',
                    hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                }
            ]
        });
    });

    it('should convert microdata of type "Person" to a JS object', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'Person',
            email: 'winfried@mail.com'
        });
    });

    it('should NOT convert imploded microdata', () => {
        function fn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/Access">',
                    '<span itemprop="object" itemscope itemtype="http://refin.io/OneTest$Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(fn).to.throw(Error, 'Expected type Reference, got OneTest$Email;');
    });

    it('should convert microdata with reference type', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://refin.io/Reference">',
                '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="person" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<a itemprop="idHash" href="111119bfc4a8bdb1f6b7e344b3ba3acbb9e18882ee08096a41ebe9c7356f121e">' +
                    '111119bfc4a8bdb1f6b7e344b3ba3acbb9e18882ee08096a41ebe9c7356f121e' +
                    '</a>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'Access',
            object: {
                type: 'Reference',
                hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
            },
            person: [
                {
                    type: 'ReferenceToId',
                    idHash: '111119bfc4a8bdb1f6b7e344b3ba3acbb9e18882ee08096a41ebe9c7356f121e'
                }
            ],
            group: []
        });
    });

    it('should convert microdata with empty array field to an empty array', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://refin.io/Reference">',
                '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                // EMPTY array properties: person, group
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'Access',
            object: {
                type: 'Reference',
                hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
            },
            person: [],
            group: []
        });
    });

    it('should FAIL to convert imploded microdata with incorrect reference type', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/Access">',
                    '<span itemprop="object" itemscope itemtype="http://refin.io/OneTest$Email">',
                    '<a itemprop="id" href="3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                        '</a>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(Error, 'Expected type Reference, got OneTest$Email');
    });

    it('should FAIL to convert microdata of type "UNKNOWN" to a JS object', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/UNKNOWN">',
                    '<span itemprop="email">winfried@mail.com</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(Error, 'Type "UNKNOWN" not found in recipes');
    });

    it('should FAIL to convert microdata with invalid JSON to a JS object', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$ImapAccount">',
                    '<span itemprop="email">winfried@mail.com</span>',
                    '<span itemprop="host">www.mail.com</span>',
                    '<span itemprop="user">mail</span>',
                    '<span itemprop="password">password</span>',
                    '<span itemprop="port">42</span>',
                    '<span itemprop="tlsOptions">{not a valid json string}</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(SyntaxError, 'Unexpected token n in JSON at position 1');
    });

    it('should FAIL to convert broken HTML in a microdata "OneTest$Email" object to a JS object', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$Email"', // ERROR
                    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                    '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '</span>',
                    '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '</span>',
                    '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                        '</a>',
                    '</span>',
                    '<span itemprop="date">1438418318001</span>',
                    '<span itemprop="subject">Zwei Anhänge</span>',
                    '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">',
                    '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' +
                        '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
                        '</a>',
                    '</span>',
                    '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
                        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                        '</a>',
                    '</span>',
                    '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' +
                        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
                        '</a>',
                    '</span>',
                    '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' +
                        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
                        '</a>',
                    '</span>',
                    '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
                        '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
                        '</a>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(
            Error,
            'Type "OneTest$Email"<span itemprop="messageID" not found in recipes'
        );
    });

    it('should FAIL to convert an "OneTest$Email" object with an unknown tag to a JS object', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$Email">', // ERROR
                    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                    '<span itemprop="fake">UNKNOWN TAG</span>',
                    '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '</span>',
                    '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '</span>',
                    '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                        '</a>',
                    '</span>',
                    '<span itemprop="date">1438418318001</span>',
                    '<span itemprop="subject">Zwei Anhänge</span>',
                    '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">',
                    '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' +
                        '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' +
                        '</a>',
                    '</span>',
                    '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' +
                        '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                        '</a>',
                    '</span>',
                    '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' +
                        '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' +
                        '</a>',
                    '</span>',
                    '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' +
                        'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' +
                        '</a>',
                    '</span>',
                    '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">',
                    '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
                        '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
                        '</a>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(Error, 'Expected end-tag </span> not found (position: 114)');
    });

    it('should convert microdata with similar property names into JS object', async () => {
        const host = 'imap.gmail.com';
        const user = 'foo.bar@gmail.com';

        const imapAcctIdHash = await ObjectUtils.calculateIdHashOfObj({
            type: 'OneTest$ImapAccount',
            host,
            user
        });

        const inboxIdHash = await ObjectUtils.calculateIdHashOfObj({
            type: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'INBOX'
        });

        const sentIdHash = await ObjectUtils.calculateIdHashOfObj({
            type: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'Sent'
        });

        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$ImapAccount">',
                '<span itemprop="email">tester@demo.org</span>',
                `<span itemprop="host">${host}</span>`,
                `<span itemprop="user">${user}</span>`,
                '<span itemprop="password">topsekret</span>',
                '<span itemprop="port">993</span>',
                '<span itemprop="tls">true</span>',
                '<span itemprop="tlsOptions">{"rejectUnauthorized":false}</span>',
                '<span itemprop="delimiter">/</span>',
                '<span itemprop="mailbox" itemscope itemtype="http://refin.io/ReferenceToId">',
                `<a itemprop="idHash" href="${inboxIdHash}">${inboxIdHash}</a>`,
                '</span>',
                '<span itemprop="mailbox" itemscope itemtype="http://refin.io/ReferenceToId">',
                `<a itemprop="idHash" href="${sentIdHash}">${sentIdHash}</a>`,
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'OneTest$ImapAccount',
            email: 'tester@demo.org',
            host: 'imap.gmail.com',
            user: 'foo.bar@gmail.com',
            password: 'topsekret',
            port: 993,
            tls: true,
            tlsOptions: {
                rejectUnauthorized: false
            },
            delimiter: '/',
            mailbox: [
                {
                    type: 'ReferenceToId',
                    idHash: inboxIdHash
                },
                {
                    type: 'ReferenceToId',
                    idHash: sentIdHash
                }
            ]
        });
    });

    it('should convert "OneTest$TypeTest" microdata to object', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$TypeTest">',
                '<span itemprop="string">winfried</span>',
                '<span itemprop="string"></span>',
                '<span itemprop="boolean">true</span>',
                '<span itemprop="boolean">false</span>',
                '<span itemprop="number">123.123</span>',
                '<span itemprop="number">42</span>',
                '<span itemprop="number">1.2e+23</span>',
                '<span itemprop="number">0.01</span>',
                '<span itemprop="object">[{"array":[1,2,3],"bar":"foo","obj":{}},[1,2,3]]</span>',
                '<span itemprop="Map">[]</span>',
                '<span itemprop="Map">[["key1","value1"],["key2","value2"]]</span>',
                '<span itemprop="Set">[]</span>',
                '<span itemprop="Set">[1,2,3]</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join(''),
            'OneTest$TypeTest'
        );

        if (!obj.Map || !obj.Set) {
            throw new Error('no Map, no Set');
        }

        expect(obj.Map[0] instanceof Map).to.be.true;
        expect(obj.Map[1] instanceof Map).to.be.true;
        expect(obj.Set[0] instanceof Set).to.be.true;
        expect(obj.Set[1] instanceof Set).to.be.true;

        expect(obj).to.deep.equal({
            type: 'OneTest$TypeTest',
            string: ['winfried', ''],
            boolean: [true, false],
            number: [123.123, 42, 1.2e23, 0.01],
            Map: [new Map(), new Map([['key1', 'value1'], ['key2', 'value2']])],
            Set: [new Set(), new Set([1, 2, 3])],
            // Always stored as single value even if list was set (which checks forbid)
            object: [
                {
                    array: [1, 2, 3],
                    bar: 'foo',
                    obj: {}
                },
                [1, 2, 3]
            ]
        });
    });

    it('should convert recursive microdata to a JS object', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Person =&gt; OneTest$Email</span>',
                '<span itemprop="keyJsType">string</span>',
                '<span itemprop="valueJsType">string</span>',
                '<span itemprop="item">',
                '<span itemprop="key">0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item">',
                '<span itemprop="key">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325</span>',
                '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item">',
                '<span itemprop="key">5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325</span>',
                '<span itemprop="value">2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'OneTest$KeyValueMap',
            name: 'Person => OneTest$Email',
            keyJsType: 'string',
            valueJsType: 'string',
            item: [
                {
                    key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    key: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325',
                        '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    key: '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325',
                        '2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                }
            ]
        });
    });

    it('should FAIL to convert recursive microdata if the subobject has the properties', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">',
                    '<span itemprop="name">Person =&gt; OneTest$Email</span>',
                    '<span itemprop="keyJsType">string</span>',
                    '<span itemprop="valueJsType">string</span>',
                    '<span itemprop="item">',
                    '<span itemprop="email">winfried@mail.com</span>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(
            Error,
            'Value for property "key" is missing but "optional" flag is not set'
        );
    });

    it('should FAIL to convert microdata if the object has the wrong type', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/Person">',
                    '<span itemprop="email">winfried@mail.com</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join(''),
                // We expect an Access object
                'Access'
            );
        }

        expect(objFn).to.throw(TypeError, 'Expected type Access, got Person');
    });

    it('should FAIL to convert microdata with an invalid hash string in a link property', () => {
        function objFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$ImapAccount">',
                    '<span itemprop="email">foo@bar.com</span>',
                    '<span itemprop="host">foo.bar.com</span>',
                    '<span itemprop="user">foobar</span>',
                    '<span itemprop="password">topsekret</span>',
                    '<span itemprop="port">993</span>',
                    '<span itemprop="tls">true</span>',
                    '<span itemprop="tlsOptions">{"rejectUnauthorized":false}</span>',
                    '<span itemprop="delimiter">/</span>',
                    '<span itemprop="mailbox" itemscope itemtype="http://refin.io/ReferenceToId">',
                    '<a itemprop="idHash" href="NOT A HASH">NOT A HASH</a>',
                    '</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        expect(objFn).to.throw(TypeError, 'Property "idHash" is not a valid hash');
    });

    it('should to convert microdata all three Reference types', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$ReferenceTest">',
                '<span itemprop="versionedRef" itemscope itemtype="http://refin.io/Reference">',
                '<a itemprop="hash" href="96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544">',
                '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                '</a>',
                '</span>',
                '<span itemprop="unversionedRef" itemscope itemtype="http://refin.io/Reference">',
                '<a itemprop="hash" href="5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e">',
                '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e',
                '</a>',
                '</span>',
                '<span itemprop="idRef" itemscope itemtype="http://refin.io/ReferenceToId">',
                '<a itemprop="idHash" href="7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3">' +
                    '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3' +
                    '</a>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'OneTest$ReferenceTest',
            idRef: [
                {
                    type: 'ReferenceToId',
                    idHash: '7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3'
                }
            ],
            unversionedRef: [
                {
                    type: 'Reference',
                    hash: '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e'
                }
            ],
            versionedRef: [
                {
                    type: 'Reference',
                    hash: '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544'
                }
            ]
        });
    });

    it('should convert Recipe object to microdata', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/Recipe">',
                '<span itemprop="name">Demo</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop1</span>',
                '</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop2</span>',
                '<span itemprop="makeHref">true</span>',
                '<span itemprop="isId">true</span>',
                '</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop3</span>',
                '<span itemprop="list">' + ORDERED_BY.APP + '</span>',
                '</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop4</span>',
                '<span itemprop="valueType">object</span>',
                '</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop5</span>',
                '<span itemprop="referenceTo">["OneTest$Email","OneTest$Mailbox"]</span>',
                '</span>',
                '<span itemprop="rule">',
                '<span itemprop="itemprop">prop6</span>',
                '<span itemprop="blobLink">true</span>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'Recipe',
            name: 'Demo',
            rule: [
                // itemprop: string,
                // makeHref: boolean,
                // referenceTo: Set<OneObjectTypeNames | '*'>,
                // isId: boolean,
                // list: 'sortedByONE'|'sortedByAPP',
                // idLink: true,
                // clobLink: boolean,  // CLOB file link (plain hash)
                // blobLink: boolean,  // BLOB file link (plain hash)
                // valueType: ValueTypeStrings
                {
                    itemprop: 'prop1'
                },
                {
                    itemprop: 'prop2',
                    isId: true,
                    makeHref: true
                },
                {
                    itemprop: 'prop3',
                    list: ORDERED_BY.APP
                },
                {
                    itemprop: 'prop4',
                    valueType: 'object'
                },
                {
                    itemprop: 'prop5',
                    referenceTo: new Set(['OneTest$Email', 'OneTest$Mailbox'])
                },
                {
                    itemprop: 'prop6',
                    blobLink: true
                }
            ]
        });
    });

    it('should convert nested key-value map microdata to key-value map object', () => {
        const obj = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Test Map</span>',
                '<span itemprop="item">',
                // Add a few quote characters (uneven number too)
                '<span itemprop="key">"key"1"</span>',
                '<span itemprop="value">"v\'1-1</span>',
                '<span itemprop="value">\'v1-2\'</span>',
                '<span itemprop="value">v1-3</span>',
                '<span itemprop="value">v1-4</span>',
                '<span itemprop="value">v1-5</span>',
                '</span>',
                '<span itemprop="item">',
                '<span itemprop="key">key2</span>',
                '<span itemprop="value">v2-1</span>',
                '<span itemprop="value">v2-2</span>',
                '<span itemprop="value">v2-3</span>',
                '</span>',
                '<span itemprop="item">',
                '<span itemprop="key">key3</span>',
                '<span itemprop="value">v3-1</span>',
                '<span itemprop="value">v3-2</span>',
                '</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj).to.deep.equal({
            type: 'OneTest$KeyValueMap',
            name: 'Test Map',
            item: [
                {
                    key: '"key"1"',
                    // eslint-disable-next-line quotes
                    value: ['"v\'1-1', "'v1-2'", 'v1-3', 'v1-4', 'v1-5']
                },
                {
                    key: 'key2',
                    value: ['v2-1', 'v2-2', 'v2-3']
                },
                {
                    key: 'key3',
                    value: ['v3-1', 'v3-2']
                }
            ]
        });

        const obj2 = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Test Map</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(obj2).to.deep.equal({
            type: 'OneTest$KeyValueMap',
            name: 'Test Map',
            item: []
        });
    });

    it('should convert object with RegExp-checked string value', () => {
        const microdata /*: string*/ = convertMicrodataToObject(
            [
                /*eslint-disable indent*/ // @formatter:off
                '<span itemscope itemtype="http://refin.io/OneTest$TypeTest">',
                '<span itemprop="string">winfried</span>',
                '<span itemprop="string"></span>',
                '<span itemprop="string">WINFRied</span>',
                '</span>'
                /*eslint-enabled indent*/ // @formatter:on
            ].join('')
        );

        expect(microdata).to.deep.equal({
            type: 'OneTest$TypeTest',
            string: ['winfried', '', 'WINFRied']
        });
    });

    it('should NOT convert object with irregular RegExp-checked string value', () => {
        const improperValue = '1$äöü&%§$&%%&';

        function convertFn(): OneObjectTypes {
            return convertMicrodataToObject(
                [
                    /*eslint-disable indent*/ // @formatter:off
                    '<span itemscope itemtype="http://refin.io/OneTest$TypeTest">',
                    '<span itemprop="string">winfried</span>',
                    '<span itemprop="string">' + improperValue + '</span>',
                    '<span itemprop="string">WINFRied</span>',
                    '</span>'
                    /*eslint-enabled indent*/ // @formatter:on
                ].join('')
            );
        }

        // @ts-ignore - "can be undefined" - so what...
        const re: RegExp = TestTypes.RECIPES.find(recipe => recipe.name === 'OneTest$TypeTest')
            .rule[0].regexp;

        expect(convertFn).to.throw(
            TypeError,
            `Value "${improperValue}" does not match RegExp ` + re.toString()
        );
    });
});
