/* eslint-disable no-console */
import {expect} from 'chai';

import * as MicrodataToJSON from '../lib/microdata-to-json';
import * as ObjectUtils from '../lib/util/object';
import {stringify} from '../lib/util/sorted-stringify';
import * as TestTypes from './_register-types';

describe('Microdata to JSON conversion tests', () => {
    before(() => {
        TestTypes.addTestTypes();
    });

    it('should convert microdata of type "OneTest$Email" to a JS object', () => {
        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<a itemprop="from" data-type="id"' +
                    ' href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '<a itemprop="to" data-type="id"' +
                    ' href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                    '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                '<a itemprop="to" data-type="id"' +
                    ' href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                    'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</a>',
                '<span itemprop="date">1438418318000</span>',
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
                    '</a>',
                '<a itemprop="rawEmail" data-type="blob" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' +
                    '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' +
                    '</a>',
                '</span>'
            ].join('')
        );

        expect(json).to.equal(
            JSON.stringify({
                $type$: 'OneTest$Email',
                messageID: 'dummy-123.123@dummy.com',
                from: ['cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'],
                to: [
                    '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                    'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
                ],
                date: 1438418318000,
                subject: 'Zwei Anhänge',
                html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
                text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                attachment: [
                    '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                    'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
                ],
                rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95'
            })
        );
    });

    it('should convert microdata of type "Person" to a JS object', () => {
        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
                '</span>'
            ].join('')
        );

        expect(json).to.equal('{"$type$":"Person","email":"winfried@mail.com"}');
    });

    it('should FAIL to convert imploded microdata', () => {
        function jsonFn(): string {
            return MicrodataToJSON.convertMicrodataToJSON(
                [
                    '<span itemscope itemtype="//refin.io/Access">',
                    '<span itemprop="object" itemscope itemtype="//refin.io/Person">',
                    '<span itemprop="email">michael@onehq.net</span>',
                    '</span>',
                    '</span>'
                ].join('')
            );
        }

        expect(jsonFn).to.throw(
            Error,
            'M2J-PD1: Value for property "object" is missing but "optional" flag is not set'
        );
    });

    it('should FAIL to convert microdata of type "UNKNOWN" to a JS object', () => {
        function jsonFn(): string {
            return MicrodataToJSON.convertMicrodataToJSON(
                [
                    '<span itemscope itemtype="//refin.io/UNKNOWN">',
                    '<span itemprop="email">winfried@mail.com</span>',
                    '</span>'
                ].join('')
            );
        }

        expect(jsonFn).to.throw(Error, 'Type "UNKNOWN" not found in recipes');
    });

    // The microdata-to-json converter does FAIL to check the validity of JSON strings in values
    // because it would have to decode them, which does not seem worth the effort. The whole
    // point of this module is to save the effort of conversion but instead go straight from
    // (microdata) string to (JSON) string.
    // it('should FAIL to convert microdata with invalid JSON to a JS object', () => {
    //     const jsonFn = () => MicrodataToJSON.convertMicrodataToJSON([
    //         '<span itemscope itemtype="//refin.io/OneTest$ImapAccount">',
    //             '<span itemprop="email">winfried@mail.com</span>',
    //             '<span itemprop="host">www.mail.com</span>',
    //             '<span itemprop="user">mail</span>',
    //             '<span itemprop="tlsOptions">{not a valid json string}</span>',
    //         '</span>'
    //     ].join(''));
    //
    //     expect(jsonFn).to.throw(SyntaxError, 'foo);
    // });

    it('should FAIL to convert broken HTML in a microdata "OneTest$Email" object to a JS object', () => {
        function jsonFn(): string {
            return MicrodataToJSON.convertMicrodataToJSON(
                [
                    '<span itemscope itemtype="//refin.io/OneTest$Email"', // ERROR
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
                    '<span itemprop="date">1438418318000</span>',
                    '<span itemprop="subject">Zwei Anhänge</span>',
                    '</span>'
                ].join('')
            );
        }

        expect(jsonFn).to.throw(
            Error,
            'Type "OneTest$Email"<span itemprop="messageID" not found in recipes'
        );
    });

    it('should FAIL to convert a microdata "OneTest$Email" object with an unknown tag to a JS object', () => {
        function jsonFn(): string {
            return MicrodataToJSON.convertMicrodataToJSON(
                [
                    '<span itemscope itemtype="//refin.io/OneTest$Email">',
                    '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                    '<span itemprop="fake">UNKNOWN TAG</span>',
                    '<a itemprop="from" data-type="id" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '<a itemprop="to" data-type="id" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                        '</a>',
                    '<a itemprop="to" data-type="id" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                        '</a>',
                    '<span itemprop="date">1438418318000</span>',
                    '<span itemprop="subject">Zwei Anhänge</span>',
                    '</span>'
                ].join('')
            );
        }

        expect(jsonFn).to.throw(Error, 'Expected end-tag </span> not found (position: 109)');
    });

    it('should convert microdata with similar property names into JS object', async () => {
        const host = 'imap.gmail.com';
        const user = 'foo.bar@gmail.com';

        const imapAcctIdHash = await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$ImapAccount',
            host,
            user
        });

        const inboxIdHash = await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'INBOX'
        });

        const sentIdHash = await ObjectUtils.calculateIdHashOfObj({
            $type$: 'OneTest$Mailbox',
            account: imapAcctIdHash,
            name: 'Sent'
        });

        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$ImapAccount">',
                '<span itemprop="email">tester@foo.com</span>',
                `<span itemprop="host">${host}</span>`,
                `<span itemprop="user">${user}</span>`,
                '<span itemprop="password">topsekret</span>',
                '<span itemprop="port">993</span>',
                '<span itemprop="tls">true</span>',
                '<span itemprop="tlsOptions">{"rejectUnauthorized":false}</span>',
                '<span itemprop="delimiter">/</span>',
                `<a itemprop="mailbox" data-type="id" href="${inboxIdHash}">${inboxIdHash}</a>`,
                `<a itemprop="mailbox" data-type="id" href="${sentIdHash}">${sentIdHash}</a>`,
                '</span>'
            ].join('')
        );

        expect(json).to.equal(
            JSON.stringify({
                $type$: 'OneTest$ImapAccount',
                email: 'tester@foo.com',
                host: 'imap.gmail.com',
                user: 'foo.bar@gmail.com',
                password: 'topsekret',
                port: 993,
                tls: true,
                tlsOptions: {rejectUnauthorized: false},
                delimiter: '/',
                mailbox: [inboxIdHash, sentIdHash]
            })
        );
    });

    it('should convert "OneTest$TypeTest" microdata to object', () => {
        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$TypeTest">',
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
            ].join('')
        );

        const expectedJSON =
            '{' +
            '"$type$":"OneTest$TypeTest",' +
            '"string":["winfried",""],' +
            '"boolean":[true,false],' +
            '"number":[123.123,42,1.2e+23,0.01],' +
            '"object":[{"array":[1,2,3],"bar":"foo","obj":{}},[1,2,3]],' +
            '"Map":[[],[["key1","value1"],["key2","value2"]]],' +
            '"Set":[[],[1,2,3]]' +
            '}';

        expect(json).to.equal(expectedJSON);

        let obj;

        try {
            obj = JSON.parse(json);
        } catch (err) {
            console.log('Expected:', expectedJSON);
            console.log('Actual:  ', json);
            console.log(err);
        }

        if (!obj.Map || !obj.Set) {
            throw new Error('no Map, no Set');
        }

        expect(obj).to.deep.equal({
            $type$: 'OneTest$TypeTest',
            string: ['winfried', ''],
            boolean: [true, false],
            number: [123.123, 42, 1.2e23, 0.01],
            // Map and Set objects are represented as arrays in JSON and would need to be revived
            Map: [
                [],
                [
                    ['key1', 'value1'],
                    ['key2', 'value2']
                ]
            ],
            Set: [[], [1, 2, 3]],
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

    it('should convert "object" value type properties with primitive types', () => {
        const values = {
            bool: ['true', 'false'],
            str: ['"String with spaces"', '"1STRING"', '"Greek word \\"kosme\\": \\"κόσμε\\""'],
            nr: ['3.141592653589793', '42', '1.32e+23', '123.456789']
        } as const;

        for (const type of Object.keys(values)) {
            values[type as keyof typeof values].forEach((v: any, idx: number) => {
                const microdata = [
                    '<span itemscope itemtype="//refin.io/OneTest$TypeTest">',
                    `<span itemprop="object">${v}</span>`,
                    '</span>'
                ].join('');

                const expected = {
                    bool: [true, false],
                    str: ['String with spaces', '1STRING', 'Greek word "kosme": "κόσμε"'],
                    nr: [Math.PI, 42, 1.32e23, 123.456789]
                } as const;

                const json = MicrodataToJSON.convertMicrodataToJSON(microdata);

                expect(json).to.equal(`{"$type$":"OneTest$TypeTest","object":${v}}`);

                expect(JSON.parse(json)).to.deep.equal({
                    $type$: 'OneTest$TypeTest',
                    object: expected[type as keyof typeof expected][idx]
                });
            });
        }
    });

    it('should convert recursive microdata to a JS object', () => {
        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$KeyValueMap">',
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
            ].join('')
        );

        expect(json).to.equal(
            JSON.stringify({
                $type$: 'OneTest$KeyValueMap',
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
            })
        );
    });

    it('should convert nested key-value map microdata to key-value map object', () => {
        const json = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$KeyValueMap">',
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
            ].join('')
        );

        expect(json).to.deep.equal(
            JSON.stringify({
                $type$: 'OneTest$KeyValueMap',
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
            })
        );

        const json2 = MicrodataToJSON.convertMicrodataToJSON(
            [
                '<span itemscope itemtype="//refin.io/OneTest$KeyValueMap">',
                '<span itemprop="name">Test Map</span>',
                '</span>'
            ].join('')
        );

        expect(json2).to.deep.equal(
            JSON.stringify({
                $type$: 'OneTest$KeyValueMap',
                name: 'Test Map',
                item: []
            })
        );
    });
});
