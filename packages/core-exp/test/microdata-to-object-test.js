// @flow
'use strict';

const expect = require('chai').expect;

const MicrodataToObject = require('../lib/microdata-to-object.js');
const ObjectHelpers = require('../lib/object-helpers.js');

const LIST_OPTIONS = require('../lib/object-recipes.js').LIST_OPTIONS;

const TestTypes = require('./_register-types.js');

describe('Microdata to Object conversion tests', () => {
    before(() => {
        TestTypes.addTestTypes();
    });

    it('should convert microdata of type "OneTest$Email" to a JS object', () => {
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</span>',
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
            date: 1438418318011,
            rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
            html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
            text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            attachment: [
                '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
            ]
        });
    });

    it('should convert microdata of type "Person" to a JS object', () => {
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(obj).to.deep.equal({
            type: 'Person',
            email: 'winfried@mail.com'
        });
    });

    it(
        'should convert imploded microdata with generic reference regardless of reference type',
        () => {
            const obj = MicrodataToObject.convert([
                /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/OneTest$Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
            ].join(''));

            expect(obj).to.deep.equal({
                type: 'Access',
                object: {
                    type: 'OneTest$Email',
                    messageID: '3Mai1',
                    subject: 'Betreff'
                },
                person: [],
                group: []
            });
        }
    );

    it('should convert imploded microdata with correct reference type', () => {
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                '<span itemprop="person" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">' +
                        '111119bfc4a8bdb1f6b7e344b3ba3acbb9e18882ee08096a41ebe9c7356f121e' +
                    '</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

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
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '</span>',
                // EMPTY array properties: person, group
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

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
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/OneTest$Email">',
                    '<span itemprop="id">' +
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' +
                    '</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(objFn).to.throw(Error);
    });

    it('should FAIL to convert microdata of type "UNKNOWN" to a JS object', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/UNKNOWN">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(objFn).to.throw(Error);
    });

    it('should FAIL to convert microdata with invalid JSON to a JS object', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$ImapAccount">',
                '<span itemprop="email">winfried@mail.com</span>',
                '<span itemprop="host">www.mail.com</span>',
                '<span itemprop="user">mail</span>',
                '<span itemprop="password">password</span>',
                '<span itemprop="port">42</span>',
                '<span itemprop="tlsOptions">{not a valid json string}</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(objFn).to.throw(SyntaxError);
    });

    it('should FAIL to convert broken HTML in a microdata "OneTest$Email" object to a JS object', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email"',  // ERROR
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208</a>',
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

        expect(objFn).to.throw(Error);
    });

    it('should FAIL to convert an "OneTest$Email" object with an unknown tag to a JS object', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="fake">UNKNOWN TAG</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184</a>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208</a>',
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

        expect(objFn).to.throw(Error);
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

        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$ImapAccount">',
                '<span itemprop="email">tester@demo.org</span>',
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
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$TypeTest">',
                '<span itemprop="string">winfried</span>',
                '<span itemprop="string"></span>',
                '<span itemprop="boolean">true</span>',
                '<span itemprop="boolean">false</span>',
                '<span itemprop="number">123.123</span>',
                '<span itemprop="number">42</span>',
                '<span itemprop="number">1.2e+23</span>',
                '<span itemprop="number">0.01</span>',
                '<span itemprop="object">[{"array":[1,2,3],"bar":"foo","obj":{}},[1,2,3]]</span>',
                '<span itemprop="Map">[[],[["key1","value1"],["key2","value2"]]]</span>',
                '<span itemprop="Set">[[],[1,2,3]]</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(obj.Map[0] instanceof Map).to.be.true;
        expect(obj.Map[1] instanceof Map).to.be.true;
        expect(obj.Set[0] instanceof Set).to.be.true;
        expect(obj.Set[1] instanceof Set).to.be.true;

        expect(obj).to.deep.equal({
            type: 'OneTest$TypeTest',
            string: ['winfried', ''],
            boolean: [true, false],
            number: [123.123, 42, 1.2e23, 0.01],
            Map: [
                new Map(),
                new Map([['key1', 'value1'], ['key2', 'value2']])
            ],
            Set: [
                new Set(),
                new Set([1, 2, 3])
            ],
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
        const obj = MicrodataToObject.convert([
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

        expect(obj).to.deep.equal({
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
        });
    });

    it('should FAIL to convert recursive microdata if the subobject has the wrong type', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Person =&gt; OneTest$Email</span>',
                '<span itemprop="valuesAreArrays">true</span>',
                '<span itemprop="keyJsType">string</span>',
                '<span itemprop="valueJsType">string</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/Person">',
                    '<span itemprop="email">winfried@mail.com</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(objFn).to.throw(TypeError);
    });

    it('should FAIL to convert microdata if the object has the wrong type', () => {
        const objFn = () => MicrodataToObject.convert(
            [
                /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
            ].join(''),
            // We expect an Access object
            'Access'
        );

        expect(objFn).to.throw(TypeError);
    });

    it('should FAIL to convert microdata with an invalid hash string in a link property', () => {
        const objFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$ImapAccount">',
                '<span itemprop="email">foo@bar.com</span>',
                '<span itemprop="host">foo.bar.com</span>',
                '<span itemprop="user">foobar</span>',
                '<span itemprop="password">topsekret</span>',
                '<span itemprop="port">993</span>',
                '<span itemprop="tls">true</span>',
                '<span itemprop="tlsOptions">{"rejectUnauthorized":false}</span>',
                '<span itemprop="delimiter">/</span>',
                '<span itemprop="mailbox" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">NOT A HASH</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(objFn).to.throw(TypeError);
    });

    it('should to convert microdata all three Reference types', () => {
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$ReferenceTest">',
                '<span itemprop="versionedRef" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544">',
                        '96b88fae53f592899aa81b1f406ef05cd20630e6119b2589a034996562e63544',
                    '</a>',
                '</span>',
                '<span itemprop="unversionedRef" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e">',
                        '5662e0e416171d7702f8e1832c2376393f45e8ab0af4024c7fbeaf01658da35e',
                    '</a>',
                '</span>',
                '<span itemprop="idRef" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="idHash">7097aa8204cd91f066331795ec33fc0d837ab72ff75e5f9b949927f12e34b1e3</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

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
        const obj = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Recipe">',
                '<span itemprop="name">Demo</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop1</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop2</span>',
                    '<span itemprop="makeHref">true</span>',
                    '<span itemprop="isId">true</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop3</span>',
                    '<span itemprop="list">' + LIST_OPTIONS.ORDERED_BY_APP + '</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop4</span>',
                    '<span itemprop="valueType">object</span>',
                    '<span itemprop="parser">json =&gt; new Set(JSON.parse(json))</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop5</span>',
                    '<span itemprop="referenceTo">["OneTest$Email","OneTest$Mailbox"]</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop6</span>',
                    '<span itemprop="blobLink">true</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(obj.rule[3].parser.toString()).to.equal('json => new Set(JSON.parse(json))');
        // HACK: "deep.equal" cannot compare a function. We just checked it so just for the test
        // we replace it with a string so that makes it clear what it is supposed to be.
        obj.rule[3].parser = 'json => new Set(JSON.parse(json))';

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
                    type: 'RecipeRule',
                    itemprop: 'prop1'
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop2',
                    isId: true,
                    makeHref: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop3',
                    list: LIST_OPTIONS.ORDERED_BY_APP
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop4',
                    valueType: 'object',
                    parser: 'json => new Set(JSON.parse(json))'  // SEE HACK COMMENT ABOVE
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop5',
                    referenceTo: new Set(['OneTest$Email', 'OneTest$Mailbox'])
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop6',
                    blobLink: true
                }
            ]
        });
    });

    it('should convert nested key-value map microdata to key-value map object', () => {
        const obj = MicrodataToObject.convert([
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

        expect(obj).to.deep.equal({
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
        });

        const obj2 = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$NestedKeyValueMap">',
                '<span itemprop="name">Test Map</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(obj2).to.deep.equal({
            type: 'OneTest$NestedKeyValueMap',
            name: 'Test Map',
            item: []
        });
    });

    it('should convert object with RegExp-checked string value', () => {
        const microdata/*: string*/ = MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$TypeTest">',
                '<span itemprop="string">winfried</span>',
                '<span itemprop="string"></span>',
                '<span itemprop="string">WINFRied</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(microdata).to.deep.equal({
            type: 'OneTest$TypeTest',
            string: ['winfried', '', 'WINFRied']
        });
    });

    it('should NOT convert object with irregular RegExp-checked string value', () => {
        const improperValue = '1$äöü&%§$&%%&';
        const convertFn = () => MicrodataToObject.convert([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$TypeTest">',
                '<span itemprop="string">winfried</span>',
                '<span itemprop="string">' + improperValue + '</span>',
                '<span itemprop="string">WINFRied</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        expect(convertFn).to.throw(
            TypeError, `Value "${improperValue}" does not match RegExp /^\\w*$/`
        );
    });
});
