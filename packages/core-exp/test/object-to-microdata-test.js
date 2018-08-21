// @flow
'use strict';

const expect = require('chai').expect;

const ObjectToMicrodata = require('../lib/object-to-microdata.js');

const LIST_OPTIONS = require('../lib/object-recipes.js').LIST_OPTIONS;

const TestTypes = require('./_register-types.js');

describe('Object to Microdata conversion tests', () => {
    before(() => {
        TestTypes.addTestTypes();
    });

    it('should convert JS "OneTest$Email" object to microdata', () => {
        const microdata/*: string*/ = ObjectToMicrodata.convert({
            type: 'OneTest$Email',
            messageID: 'dummy-123.123@dummy.com',
            // "from" is an array. TEST: Is the value automatically converted to an array?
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
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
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

    it('should convert "OneTest$TypeTest" object to microdata', () => {
        // $FlowExpectedError
        const microdata/*: string*/ = ObjectToMicrodata.convert({
            type: 'OneTest$TypeTest',
            string: ['winfried', ''],
            boolean: [
                true,
                false
            ],
            number: [
                123.123, 42, 1.2e23, 0.01
            ],
            Map: [
                new Map(),
                new Map([['key1', 'value1'], ['key2', 'value2']])
            ],
            Set: [
                new Set(),
                new Set([1, 2, 3])
            ],
            // Always stored as single value even if "list" was set (which checks forbid)
            object: [
                {
                    array: [],
                    bar: 'foo',
                    set: new Set([1, 2, 3]),
                    map: new Map([['key1', 'value1'], ['key2', 'value2']])
                },
                [1, 2, 3]
            ]
        });

        expect(microdata).to.equal([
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
                '<span itemprop="object">[{"array":[],"bar":"foo","map":[["key1","value1"],["key2","value2"]],"set":[1,2,3]},[1,2,3]]</span>',
                '<span itemprop="Map">[[],[["key1","value1"],["key2","value2"]]]</span>',
                '<span itemprop="Set">[[],[1,2,3]]</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert "OneTest$Email" ID-object to microdata', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'OneTest$Email',
            messageID: 'dummy-123.123@dummy.com'
        }, true); // "true" is the parameter "makeIdObject"

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span data-id-object="true" itemscope itemtype="http://gecko.io/OneTest$Email">',
                '<span itemprop="messageID">dummy-123.123@dummy.com</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should FAIL to convert "OneTest$Email" object with invalid hash string', () => {
        const badHash = 'XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184';
        const goodHash = 'f2349a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184';

        const microdataFn = (referenceHash, idHash) => () => ObjectToMicrodata.convert({
            type: 'OneTest$Email',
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
    it('should convert invalid JS "OneTest$Email" object to microdata and leave out "FAKE"', () => {
        const microdata = ObjectToMicrodata.convert({
            type: 'OneTest$Email',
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
            '<span itemscope itemtype="http://gecko.io/OneTest$Email">',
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
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'OneTest$KeyValueMap',
            name: 'foo bar',
            valuesAreArrays: false,
            keyJsType: 'string',
            valueJsType: 'string',
            item: [
                {
                    // Wrong type: The rule for "OneTest$KeyValueMap" says this must be a
                    // "OneTest$KeyValueMapItem" object.
                    type: 'Person',
                    email: 'me@there.com'
                }
            ]
        });

        expect(microdataFn).to.throw();
    });

    it('should FAIL to convert invalid object with unexpected included type to microdata', () => {
        const microdataFn = () => ObjectToMicrodata.convert({
            type: 'OneTest$KeyValueMap',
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
                type: 'OneTest$Email',
                messageID: '3Mai1',
                subject: 'Betreff',
                rawEmail: '5232653ef54ef4e32e45232653ef54ef4e32e45232653ef54ef4e32e4523265c'
            },
            person: [
                {
                    type: 'ReferenceToId',
                    id: '3426326432132432ffed3426326432132432ffed3426326432132432ffed2222'
                }
            ],
            group: []
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/OneTest$Email">',
                    '<span itemprop="messageID">3Mai1</span>',
                    '<span itemprop="subject">Betreff</span>',
                    '<span itemprop="rawEmail">5232653ef54ef4e32e45232653ef54ef4e32e45232653ef54ef4e32e4523265c</span>',
                '</span>',
                '<span itemprop="person" itemscope itemtype="http://gecko.io/ReferenceToId">',
                    '<span itemprop="id">3426326432132432ffed3426326432132432ffed3426326432132432ffed2222</span>',
                '</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });

    it('should convert imploded object with correct reference type', () => {
        // $FlowFixMe - Imploded objects don't yet have Flow support
        const microdata = ObjectToMicrodata.convert({
            type: 'Access',
            object: {
                type: 'Person',
                email: 'michael@onehq.net'
            },
            person: [],
            group: []
        });

        expect(microdata).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/Access">',
                '<span itemprop="object" itemscope itemtype="http://gecko.io/Person">',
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
                type: 'OneTest$Email',
                messageID: '3Mai1',
                subject: 'Betreff',
                rawEmail: 'hashToRawEmailBlob'
            }
        });

        expect(microdataFn).to.throw();
    });

    it('should FAIL to convert to ID object if the object is not versioned', () => {
        const microdataFn = () => ObjectToMicrodata.convert({
                type: 'OneTest$KeyValueMap',
                object: 'ownerObjectHash',
                name: 'Person => OneTest$Email',
                valuesAreArrays: true,
                item: [
                    {
                        type: 'OneTest$KeyValueMapItem',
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
                        '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    type: 'OneTest$KeyValueMapItem',
                    key: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                    value: [
                        '55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
                        '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a'
                    ]
                },
                {
                    type: 'OneTest$KeyValueMapItem',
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
                    '<span itemprop="value">55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                    '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>',
                '</span>',
                '<span itemprop="item" itemscope itemtype="http://gecko.io/OneTest$KeyValueMapItem">',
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
                    parser: json => new Map(JSON.parse(json))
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
                    '<span itemprop="list">' + LIST_OPTIONS.ORDERED_BY_APP + '</span>',
                '</span>',
                '<span itemprop="rule" itemscope itemtype="http://gecko.io/RecipeRule">',
                    '<span itemprop="itemprop">prop4</span>',
                    '<span itemprop="valueType">object</span>',
                    '<span itemprop="parser">json =&gt; new Map(JSON.parse(json))</span>',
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
    });

    it('should convert nested key-value map object to key-value map microdata', () => {
        const microdata = ObjectToMicrodata.convert({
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

        expect(microdata).to.equal([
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

        const microdata2 = ObjectToMicrodata.convert({
            type: 'OneTest$NestedKeyValueMap',
            name: 'Test Map',
            item: []
        });

        expect(microdata2).to.equal([
            /*eslint-disable indent*/ // @formatter:off
            '<span itemscope itemtype="http://gecko.io/OneTest$NestedKeyValueMap">',
                '<span itemprop="name">Test Map</span>',
            '</span>'
            /*eslint-enabled indent*/ // @formatter:on
        ].join(''));
    });
});
