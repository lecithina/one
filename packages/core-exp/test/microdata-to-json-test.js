// @flow
'use strict';

const expect = require('chai').expect;

const MicrodataToJSON = require('../lib/microdata-to-json.js');
const ObjectHelpers = require('../lib/object-helpers.js');

const TestTypes = require('./_register-types.js');

describe('Microdata to JSON conversion tests', () => {
    before(() => {
        TestTypes.addTestTypes();
    });

    it('should convert microdata of type "OneTest$Email" to a JS object', () => {
        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</a>',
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
        ].join(''));

        expect(json).to.equal(JSON.stringify({
            type: 'OneTest$Email',
            messageID: 'dummy-123.123@dummy.com',
            from: [
                {
                    type: 'Reference',
                    hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
                }
            ],
            to: [
                {
                    type: 'Reference',
                    hash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
                },
                {
                    type: 'Reference',
                    hash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
                }
            ],
            date: 1438418318011,
            subject: 'Zwei Anhänge',
            html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
            text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            attachment: [
                '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
            ],
            rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
        }));
    });

    it('should convert microdata of type "Person" to a JS object', () => {
        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(json).to.equal('{"type":"Person","email":"winfried@mail.com"}');
    });

    it('should convert imploded microdata with generic reference regardless of reference type',
        () => {
            const json = MicrodataToJSON.convert([
                /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/OneTest$Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
            ].join(''));

            expect(json).to.equal(JSON.stringify({
                type: 'Access',
                object: {
                    type: 'OneTest$Email',
                    messageID: '3Mai1',
                    subject: 'Betreff'
                },
                person: [],
                group: []
            }));
        });

    it('should convert imploded microdata with correct reference type', () => {
        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/Person">',
                    '<span itemprop="email">michael@onehq.net</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(json).to.equal(JSON.stringify({
            type: 'Access',
            object: {
                type: 'Person',
                email: 'michael@onehq.net'
            },
            person: [],
            group: []
        }));
    });

    it('should FAIL to convert imploded microdata with incorrect reference type', () => {
        const jsonFn = () => MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Grant">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/OneTest$Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(jsonFn).to.throw(Error);
    });

    it('should FAIL to convert microdata of type "UNKNOWN" to a JS object', () => {
        const jsonFn = () => MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/UNKNOWN">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(jsonFn).to.throw(Error);
    });

    // The microdata-to-json converter does FAIL to check the validity of JSON strings in values
    // because it would have to decode them, which does not seem worth the effort. The whole
    // point of this module is to save the effort of conversion but instead go straight from
    // (microdata) string to (JSON) string.
    // it('should FAIL to convert microdata with invalid JSON to a JS object', () => {
    //     const jsonFn = () => MicrodataToJSON.convert([
    //         /*eslint-disable indent*/ // @formatter:off
    //         '<span itemscope itemtype="http://gecko.io/OneTest$ImapAccount">',
    //             '<span itemprop="email">winfried@mail.com</span>',
    //             '<span itemprop="host">www.mail.com</span>',
    //             '<span itemprop="user">mail</span>',
    //             '<span itemprop="tlsOptions">{not a valid json string}</span>',
    //         '</span>'
    //         /*eslint-enabled indent*/ // @formatter:on
    //     ].join(''));
    //
    //     expect(jsonFn).to.throw(SyntaxError);
    // });

    it('should FAIL to convert broken HTML in a microdata "OneTest$Email" object to a JS object', () => {
        const jsonFn = () => MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email"',  // ERROR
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
                '<span itemprop="date">1438418318000</span>',
                '<span itemprop="subject">Zwei Anhänge</span>',
                '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
                '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
                '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
                '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(jsonFn).to.throw(Error);
    });

    it('should FAIL to convert a microdata "OneTest$Email" object with an unknown tag to a JS object',
        () => {
            const jsonFn = () => MicrodataToJSON.convert([
                /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="fake">UNKNOWN TAG</span>',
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
                '<span itemprop="date">1438418318000</span>',
                '<span itemprop="subject">Zwei Anhänge</span>',
                '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
                '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
                '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
                '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
            ].join(''));

            expect(jsonFn).to.throw(Error);
        });

    it('should convert microdata with similar property names into JS object', async () => {
        const host = 'imap.gmail.com';
        const user = 'foo.bar@gmail.com';

        const imapAcctIdHash = await ObjectHelpers.calculateIdHashOfObj({
            type: 'OneTest$ImapAccount',
            host,
            user
        });

        const inboxIdHash = await ObjectHelpers.calculateIdHashOfObj({
            type: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'INBOX'
        });

        const sentIdHash = await ObjectHelpers.calculateIdHashOfObj({
            type: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'Sent'
        });

        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$ImapAccount">',
                '<span itemprop="email">tester@foo.com</span>',
                `<span itemprop="host">${host}</span>`,
                `<span itemprop="user">${user}</span>`,
                '<span itemprop="password">topsekret</span>',
                '<span itemprop="port">993</span>',
                '<span itemprop="tls">true</span>',
                '<span itemprop="tlsOptions">{"rejectUnauthorized":false}</span>',
                '<span itemprop="delimiter">/</span>',
                '<span itemprop="mailbox" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    `<span itemprop="idHash">${inboxIdHash}</span>`,
                '</span>',
                '<span itemprop="mailbox" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    `<span itemprop="idHash">${sentIdHash}</span>`,
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(json).to.equal(JSON.stringify({
            type: 'OneTest$ImapAccount',
            email: 'tester@foo.com',
            host: 'imap.gmail.com',
            user: 'foo.bar@gmail.com',
            password: 'topsekret',
            port: 993,
            tls: true,
            tlsOptions: '{"rejectUnauthorized":false}',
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
        }));
    });

    it('should convert recursive microdata to a JS object', () => {
        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Person =&gt; OneTest$Email</span>',
                '<span itemprop="valuesAreArrays">true</span>',
                '<span itemprop="keyJsType">string</span>',
                '<span itemprop="valueJsType">string</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">',
                    '<span itemprop="key">0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">',
                    '<span itemprop="key">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325</span>',
                    '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">',
                    '<span itemprop="key">5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325</span>',
                    '<span itemprop="value">2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(json).to.equal(JSON.stringify({
            type: 'OneTest$KeyValueMap',
            name: 'Person => OneTest$Email',
            valuesAreArrays: true,
            keyJsType: 'string',
            valueJsType: 'string',
            item: [
                {
                    type: 'OneTest$KeyValueMapItem',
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
                    type: 'OneTest$KeyValueMapItem',
                    key: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325',
                        '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    type: 'OneTest$KeyValueMapItem',
                    key: '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325',
                        '2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                }
            ]
        }));
    });

    it('should convert nested key-value map microdata to key-value map object', () => {
        const json = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$NestedKeyValueMap">',
                '<span itemprop="name">Test Map</span>',
                '<span itemprop="item">',
                    '<span itemprop="key">key1</span>',
                    '<span itemprop="value">v1-1</span>',
                    '<span itemprop="value">v1-2</span>',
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
        ].join(''));

        expect(json).to.deep.equal(JSON.stringify({
            type: 'OneTest$NestedKeyValueMap',
            name: 'Test Map',
            item: [
                {
                    key: 'key1',
                    value: ['v1-1', 'v1-2', 'v1-3', 'v1-4', 'v1-5']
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
        }));

        const json2 = MicrodataToJSON.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$NestedKeyValueMap">',
                '<span itemprop="name">Test Map</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(json2).to.deep.equal(JSON.stringify({
            type: 'OneTest$NestedKeyValueMap',
            name: 'Test Map',
            item: []
        }));
    });
});
