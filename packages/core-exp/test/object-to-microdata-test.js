// @flow
'use strict';

const expect = require('chai').expect;

const ObjectToMicrodata = require('../lib/object-to-microdata.js');

require('./_register-types.js');

describe('Object to Microdata conversion tests', () => {
    it('should convert JS "Email" object to microdata', () => {
        const microdata/*: string*/ = ObjectToMicrodata.convert({
            type: 'Email',
            messageID: 'dummy-123.123@dummy.com',
            // "from" is an array. TEST: Is the value automatically converted to an array?
            from: {
                type: 'Reference',
                hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                id: '0000000000001111111111111222222222222233333333333344444445555555'
            },
            to: [
                {
                    type: 'Reference',
                    hash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                    id: '237432423423946926386232432ffafafffaf4fafffa4f44af4f4f22f2f3faa3'
                },
                {
                    type: 'Reference',
                    hash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208',
                    id: 'ffffffa4234aaaa5627800993712984872364782354723547235423ffacddeee'
                }
            ],
            subject: 'Zwei Anhänge',
            date: 1438418318001,
            rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
            html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
            text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            attachment: [
                '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
            ]
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                    '<span itemprop="id">0000000000001111111111111222222222222233333333333344444445555555</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                    '<span itemprop="id">237432423423946926386232432ffafafffaf4fafffa4f44af4f4f22f2f3faa3</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</a>',
                    '<span itemprop="id">ffffffa4234aaaa5627800993712984872364782354723547235423ffacddeee</span>',
                '</span>',
                '<span itemprop="date">1438418318001</span>',
                '<span itemprop="subject">Zwei Anhänge</span>',
                '<span itemprop="html">7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4</span>',
                '<span itemprop="text">0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '<span itemprop="attachment">7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71</span>',
                '<span itemprop="attachment">d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965</span>',
                '<span itemprop="rawEmail">59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));

        // Make sure that the microdata does not include the property used to identify ID objects
        expect(microdata).to.not.contain('data-id-object="true"');
    });

    it('should convert "Person" object to microdata', () => {
        const microdata/*: string*/ = ObjectToMicrodata.convert({
            type: 'Person',
            email: 'winfried@mail.com'
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Person">',
                '<span itemprop="email">winfried@mail.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert "Email" ID-object to microdata', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'Email',
            messageID: 'dummy-123.123@dummy.com'
        }, true); // "true" is the parameter "makeIdObject"

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span data-id-object="true" itemscope itemtype="http://gecko.io/Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should FAIL to convert "Email" object with invalid hash string', () => {
        const badHash = 'XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184';
        const goodHash = 'f2349a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184';

        const microdataFn = (referenceHash, idHash) => () => ObjectToMicrodata.convert({
            type: 'Email',
            messageID: 'dummy-123.123@dummy.com',
            from: [
                {
                    type: 'Reference',
                    hash: referenceHash,
                    id: idHash
                }
            ]
        });

        expect(microdataFn(badHash, goodHash)).to.throw(
            TypeError,
            'Property "hash" is not a valid hash: ' +
            '"XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184"'
        );
        expect(microdataFn(goodHash, badHash)).to.throw(
            TypeError,
            'Property "id" is not a valid hash: ' +
            '"XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184"'
        );
    });

    // It is an apps responsibility to check for this kind of problem. Checking for this
    // condition would not be free with the current conversion code, so it would be run each and
    // every time a conversion takes place. On the other hand, this is an extremely rare problem
    // that can easily be caught during development.
    it('should convert invalid JS "Email" object to microdata and leave out "FAKE"', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'Email',
            messageID: 'dummy-123.123@dummy.com',
            FAKE: 'ignore me',  // no rule for this property
            from: [
                {
                    type: 'Reference',
                    hash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                    id: '0000000000001111111111111222222222222233333333333344444445555555'
                }
            ],
            to: [
                {
                    type: 'Reference',
                    hash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184',
                    id: '237432423423946926386232432ffafafffaf4fafffa4f44af4f4f22f2f3faa3'
                },
                {
                    type: 'Reference',
                    hash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208',
                    id: 'ffffffa4234aaaa5627800993712984872364782354723547235423ffacddeee'
                }
            ],
            subject: 'Zwei Anhänge',
            date: 1438418318000,
            rawEmail: '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95',
            html: '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4',
            text: '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
            attachment: [
                '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71',
                'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
            ]
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
                '<span itemprop="from" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                    '<span itemprop="id">0000000000001111111111111222222222222233333333333344444445555555</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' +
                        '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' +
                    '</a>',
                    '<span itemprop="id">237432423423946926386232432ffafafffaf4fafffa4f44af4f4f22f2f3faa3</span>',
                '</span>',
                '<span itemprop="to" itemscope itemtype="http://gecko.io/Reference">',
                    '<a itemprop="hash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' +
                        'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' +
                    '</a>',
                    '<span itemprop="id">ffffffa4234aaaa5627800993712984872364782354723547235423ffacddeee</span>',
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

        // Make sure that the microdata does not include the property used to identify ID objects
        expect(microdata).to.not.contain('data-id-object="true"');
    });

    it('should FAIL to convert invalid object with wrong included type to microdata', () => {
        // $FlowExpectedError
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'KeyValueMap',
            name: 'foo bar',
            valuesAreArrays: false,
            keyJsType: 'string',
            valueJsType: 'string',
            item: [
                {
                    // Wrong type: The rule for "KeyValueMap" says this must be a
                    // "KeyValueMapItem" object.
                    type: 'Person',
                    email: 'me@there.com'
                }
            ]
        });

        expect(microdataFn).to.throw();
    });

    it('should FAIL to convert invalid object with unexpected included type to microdata', () => {
        // $FlowExpectedError - Test for failure
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'KeyValueMap',
            object: 'some hash',
            // This should be a string, not an included object
            name: {
                type: 'Person',
                email: 'mh@foo.com'
            }
        });

        expect(microdataFn).to.throw(Error);
    });

    it('should convert imploded object with generic reference regardless of reference type', () => {
        // $FlowFixMe - Imploded objects don't yet have Flow support
        const microdata = ObjectToMicrodata.convert({
            type: 'Access',
            object: {
                type: 'Email',
                messageID: '3Mai1',
                subject: 'Betreff',
                rawEmail: '5232653ef54ef4e32e45232653ef54ef4e32e45232653ef54ef4e32e4523265c'
            },
            grant: [
                {
                    type: 'Grant',
                    accessIsGrantedTo: {
                        type: 'Reference',
                        hash: '222222222222222221111111111111111111111cccccccccccccccdddddddddd'
                    }
                }
            ]
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                    '<span itemprop="rawEmail">5232653ef54ef4e32e45232653ef54ef4e32e45232653ef54ef4e32e4523265c</span>',
                '</span>',
                '<span itemprop="grant" itemscope itemtype="http://gecko.io/Grant">',
                    '<span itemprop="accessIsGrantedTo" itemscope itemtype="http://gecko.io/Reference">',
                        '<a itemprop="hash" href="222222222222222221111111111111111111111cccccccccccccccdddddddddd">' +
                            '222222222222222221111111111111111111111cccccccccccccccdddddddddd' +
                        '</a>',
                    '</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert imploded object with correct reference type', () => {
        // $FlowFixMe - Imploded objects don't yet have Flow support
        const microdata = ObjectToMicrodata.convert({
            type: 'Grant',
            accessIsGrantedTo: {
                type: 'Person',
                email: 'michael@onehq.net'
            }
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Grant">',
                '<span itemprop="accessIsGrantedTo" itemscope itemtype="http://gecko.io/Person">',
                    '<span itemprop="email">michael@onehq.net</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should FAIL to convert imploded object with incorrect reference type', () => {
        // $FlowFixMe - Imploded objects don't yet have Flow support
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'Grant',
            accessIsGrantedTo: {
                type: 'Email',
                messageID: '3Mai1',
                subject: 'Betreff',
                rawEmail: 'hashToRawEmailBlob'
            }
        });

        expect(microdataFn).to.throw();
    });

    it('should FAIL to convert to ID object if the object is not versioned', () => {
        // $FlowExpectedError - Test for failure
        const microdataFn = () => ObjectToMicrodata.convert({
                type: 'KeyValueMap',
                object: 'ownerObjectHash',
                name: 'Person => Email',
                valuesAreArrays: true,
                item: [
                    {
                        type: 'KeyValueMapItem',
                        key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        value: [
                            '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                            '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                            '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                        ]
                    }
                ]
            },
            true);

        expect(microdataFn).to.throw(TypeError, 'Cannot make ID object from unversioned obj.');
    });

    it('should FAIL to convert object with a missing ID property to microdata', () => {
        // $FlowExpectedError - Test for failure
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'Person',
            // ID property "email" is missing
            name: 'Some Name'
        });

        expect(microdataFn).to.throw(Error, 'mandatory property "email" missing');
    });

    it('should FAIL to convert object with an array on a single-value-property to microdata',
        () => {
            // $FlowExpectedError - Test for failure
            const microdataFn = () => ObjectToMicrodata.convert({
                type: 'Person',
                email: 'foo@test.com',
                name: [
                    'Some Name',
                    'Some Other Name'
                ]
            });

            expect(microdataFn).to.throw(Error, 'property "name" should be a single value');
        });

    it('should convert (a recursive) key-value map object to key-value map microdata', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'KeyValueMap',
            name: 'Person => Email',
            valuesAreArrays: true,
            keyJsType: 'string',
            valueJsType: 'string',
            item: [
                {
                    type: 'KeyValueMapItem',
                    key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    type: 'KeyValueMapItem',
                    key: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    type: 'KeyValueMapItem',
                    key: '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                }
            ]
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
                '<span itemprop="name">Person =&gt; Email</span>',
                '<span itemprop="valuesAreArrays">true</span>',
                '<span itemprop="keyJsType">string</span>',
                '<span itemprop="valueJsType">string</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
                    '<span itemprop="key">0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
                    '<span itemprop="key">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
                    '<span itemprop="key">5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert Recipe object to microdata', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'Recipe',
            name: 'Demo',
            rule: [
                // itemprop: string,
                // makeHref: boolean,
                // includedType: Set<OneObjectTypeNames | '*'>,
                // isId: boolean,
                // multiple: boolean,
                // idLink: true,
                // clobLink: boolean,  // CLOB file link (plain hash)
                // blobLink: boolean,  // BLOB file link (plain hash)
                // sequenceMatters: boolean,
                // jsType: JsTypeStrings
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
                    multiple: true,
                    sequenceMatters: true
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop4',
                    jsType: 'Map'
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop5',
                    includedType: new Set(['Email', 'Mailbox'])
                },
                {
                    type: 'RecipeRule',
                    itemprop: 'prop6',
                    blobLink: true
                }
            ]
        });

        expect(microdata).to.equal([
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
                    '<span itemprop="multiple">true</span>',
                    '<span itemprop="sequenceMatters">true</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop4</span>',
                    '<span itemprop="jsType">Map</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop5</span>',
                    '<span itemprop="includedType">["Email","Mailbox"]</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop6</span>',
                    '<span itemprop="blobLink">true</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert a Chum with included recursive Link object', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'Chum',
            name: 'Katzenfotos',
            instance: [
                'GeckoDev',
                'MhaDev'
            ],
            person: [
                '34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807',
                '0a8b2bff19a44a510c01232951176a3866cd840848f1bc9312c2c1a828c59982'
            ],
            password: [
                'meow',
                'oink'
            ],
            host: [
                '127.0.0.1',
                '127.0.0.1'
            ],
            port: [
                2001,
                2002
            ],
            atob: [
                {
                    type: 'Link',
                    object: {
                        type: 'Reference',
                        hash: '625c6a2c7917c0aad02a3b98b1f5bf37c5716393e77632652362883ce7f9cebd'
                    },
                    referenceLink: [
                        {
                            type: 'Link',
                            object: {
                                type: 'Reference',
                                hash: 'a1823a6d5f6cac21d63ef1160c01daf0628fab00e9599e22f4680565ac13e6d9'
                            },
                            referenceLink: [],
                            clobLink: [],
                            blobLink: []
                        },
                        {
                            type: 'Link',
                            object: {
                                type: 'Reference',
                                hash: '34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807'
                            },
                            referenceLink: [],
                            clobLink: [],
                            blobLink: []
                        }
                    ],
                    clobLink: [
                        'a136e0f27ca746220f65f594ce53c3e7ea688d8f2d273d2afea22736e21798cc',
                        '502145810059e44a6553a12ece963796f18a5b954b00b82cbb2378d2b16074c5'
                    ],
                    blobLink: [
                        '53f52aafab3626baea81c968e85737815afdc57dcd396a6d5a816a79428873b1'
                    ]
                },
                {
                    type: 'Link',
                    object: {
                        type: 'Reference',
                        hash: '2d3079e934728862ab315ed54f9459c133e9a23b48d078bb69def7b0cc099819'
                    },
                    referenceLink: [
                        {
                            type: 'Link',
                            object: {
                                type: 'Reference',
                                hash: 'df0c6dd1e2ff74e06708a7ff8296a86531259b4ac1d55ae2fadc71cebe090e55'
                            },
                            referenceLink: [],
                            clobLink: [],
                            blobLink: []
                        },
                        {
                            type: 'Link',
                            object: {
                                type: 'Reference',
                                hash: '34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807'
                            },
                            referenceLink: [],
                            clobLink: [],
                            blobLink: []
                        }
                    ],
                    clobLink: [
                        '2eb3d6e62f7a92f901f29f4143d5acd9322c64b0da2185e0ccc3587d3247e5cd',
                        '0a3ab0f20b7fc091536e3dc32a70cc5d440c54ce1093dcf356a5d97c40603602'
                    ],
                    blobLink: [
                        '83f2071ec45f2a1e36e1704bda183061af741b2126800d94d57b3f7a65162d36'
                    ]
                }
            ],
            btoa: []
        });

        expect(microdata).to.equal(
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Chum">' +
                '<span itemprop="name">Katzenfotos</span>' +
                '<span itemprop="person">34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807</span>' +
                '<span itemprop="person">0a8b2bff19a44a510c01232951176a3866cd840848f1bc9312c2c1a828c59982</span>' +
                '<span itemprop="instance">GeckoDev</span>' +
                '<span itemprop="instance">MhaDev</span>' +
                '<span itemprop="password">meow</span>' +
                '<span itemprop="password">oink</span>' +
                '<span itemprop="host">127.0.0.1</span>' +
                '<span itemprop="host">127.0.0.1</span>' +
                '<span itemprop="port">2001</span>' +
                '<span itemprop="port">2002</span>' +
                '<span itemprop="atob" itemscope itemtype="http://gecko.io/Link">' +
                    '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="2d3079e934728862ab315ed54f9459c133e9a23b48d078bb69def7b0cc099819">' +
                            '2d3079e934728862ab315ed54f9459c133e9a23b48d078bb69def7b0cc099819' +
                        '</a>' +
                    '</span>' +
                    '<span itemprop="referenceLink" itemscope itemtype="http://gecko.io/Link">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                            '<a itemprop="hash" href="34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807">' +
                                '34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807' +
                            '</a>' +
                        '</span>' +
                    '</span>' +
                    '<span itemprop="referenceLink" itemscope itemtype="http://gecko.io/Link">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="df0c6dd1e2ff74e06708a7ff8296a86531259b4ac1d55ae2fadc71cebe090e55">' +
                            'df0c6dd1e2ff74e06708a7ff8296a86531259b4ac1d55ae2fadc71cebe090e55' +
                        '</a>' +
                        '</span>' +
                    '</span>' +
                    '<span itemprop="clobLink">0a3ab0f20b7fc091536e3dc32a70cc5d440c54ce1093dcf356a5d97c40603602</span>' +
                    '<span itemprop="clobLink">2eb3d6e62f7a92f901f29f4143d5acd9322c64b0da2185e0ccc3587d3247e5cd</span>' +
                    '<span itemprop="blobLink">83f2071ec45f2a1e36e1704bda183061af741b2126800d94d57b3f7a65162d36</span>' +
                '</span>' +
                '<span itemprop="atob" itemscope itemtype="http://gecko.io/Link">' +
                    '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="625c6a2c7917c0aad02a3b98b1f5bf37c5716393e77632652362883ce7f9cebd">' +
                            '625c6a2c7917c0aad02a3b98b1f5bf37c5716393e77632652362883ce7f9cebd' +
                        '</a>' +
                    '</span>' +
                    '<span itemprop="referenceLink" itemscope itemtype="http://gecko.io/Link">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807">' +
                            '34f40fd4ed275ab042dde240fb3d4afafed7ba94153d0a24242f940133c01807' +
                        '</a>' +
                        '</span>' +
                    '</span>' +
                    '<span itemprop="referenceLink" itemscope itemtype="http://gecko.io/Link">' +
                        '<span itemprop="object" itemscope itemtype="http://gecko.io/Reference">' +
                        '<a itemprop="hash" href="a1823a6d5f6cac21d63ef1160c01daf0628fab00e9599e22f4680565ac13e6d9">' +
                            'a1823a6d5f6cac21d63ef1160c01daf0628fab00e9599e22f4680565ac13e6d9</a>' +
                        '</span>' +
                    '</span>' +
                    '<span itemprop="clobLink">502145810059e44a6553a12ece963796f18a5b954b00b82cbb2378d2b16074c5</span>' +
                    '<span itemprop="clobLink">a136e0f27ca746220f65f594ce53c3e7ea688d8f2d273d2afea22736e21798cc</span>' +
                    '<span itemprop="blobLink">53f52aafab3626baea81c968e85737815afdc57dcd396a6d5a816a79428873b1</span>' +
                '</span>' +
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        );
    });
});
