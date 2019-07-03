"use strict";

var _chai = require("chai");

var _objectToMicrodata = require("../lib/object-to-microdata");

var _recipes = require("../lib/recipes");

var _registerTypes = require("./_register-types");

describe('Object to Microdata conversion tests', () => {
  before(() => {
    (0, _registerTypes.addTestTypes)();
  });
  it('should convert JS "OneTest$Email" object to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com',
      from: [{
        type: 'ReferenceToId',
        idHash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
      }],
      to: [{
        type: 'ReferenceToId',
        idHash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
      }, {
        type: 'ReferenceToId',
        idHash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
      }],
      subject: 'Zwei Anhänge',
      date: 1438418318001,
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
      attachment: [{
        type: 'ReferenceToBlob',
        hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
      }, {
        type: 'ReferenceToBlob',
        hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
      }]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' + 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' + '</a>', '</span>', '<span itemprop="date">1438418318001</span>', '<span itemprop="subject">Zwei Anhänge</span>', '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">', '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' + '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' + '</a>', '</span>', '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' + '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' + 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' + '</a>', '</span>', '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' + '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' + '</a>', '</span>', '</span>'].join(''));
    (0, _chai.expect)(microdata).to.not.contain('data-id-object="true"');
  });
  it('should convert "Person" object to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'Person',
      email: 'winfried@mail.com'
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/Person">', '<span itemprop="email">winfried@mail.com</span>', '</span>'].join(''));
  });
  it('should convert "OneTest$TypeTest" object (with array to json) to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$TypeTest',
      string: ['winfried \'win\'fried\' "winfried""', ''],
      boolean: [true, false],
      number: [123.123, 42, 1.2e23, 0.01],
      Map: [new Map(), new Map([['key1', 'value1'], ['key2', 'value2']])],
      Set: [new Set(), new Set([1, 2, 3])],
      object: [{
        array: [],
        set: new Set([1, 2, 3]),
        bar: 'foo',
        map: new Map([['key1', 'value1'], ['key2', 'value2']])
      }, [1, 2, 3], 42]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$TypeTest">', '<span itemprop="string">winfried \'win\'fried\' "winfried""</span>', '<span itemprop="string"></span>', '<span itemprop="boolean">true</span>', '<span itemprop="boolean">false</span>', '<span itemprop="number">123.123</span>', '<span itemprop="number">42</span>', '<span itemprop="number">1.2e+23</span>', '<span itemprop="number">0.01</span>', '<span itemprop="object">', '[', '{', '"array":[],', '"bar":"foo",', '"map":[["key1","value1"],["key2","value2"]],', '"set":[1,2,3]', '},', '[1,2,3],', '42', ']', '</span>', '<span itemprop="Map">[]</span>', '<span itemprop="Map">[["key1","value1"],["key2","value2"]]</span>', '<span itemprop="Set">[]</span>', '<span itemprop="Set">[1,2,3]</span>', '</span>'].join(''));
  });
  it('should convert "OneTest$TypeTest" (with nested array to json) to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$TypeTest',
      object: [[{
        set: new Set([1, 2, 3]),
        map: new Map([['key1', 'value1'], ['key2', 'value2']]),
        array: [],
        bar: 'foo'
      }]]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$TypeTest">', '<span itemprop="object">', '[[{', '"array":[],', '"bar":"foo",', '"map":[["key1","value1"],["key2","value2"]],', '"set":[1,2,3]', '}]]', '</span>', '</span>'].join(''));
  });
  it('should convert "OneTest$TypeTest" (with object to json) to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$TypeTest',
      object: {
        set: new Set([1, 2, 3]),
        map: new Map([['key1', 'value1'], ['key2', 'value2']]),
        array: [],
        bar: 'foo'
      }
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$TypeTest">', '<span itemprop="object">', '{', '"array":[],', '"bar":"foo",', '"map":[["key1","value1"],["key2","value2"]],', '"set":[1,2,3]', '}', '</span>', '</span>'].join(''));
  });
  it('should convert "OneTest$Email" ID-object to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com'
    }, true);
    (0, _chai.expect)(microdata).to.equal(['<span data-id-object="true" itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '</span>'].join(''));
  });
  it('should FAIL to convert "OneTest$Email" object with invalid hash string', () => {
    const badHash = 'XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184';

    function createMicrodataFn(referenceHash, _idHash) {
      return () => (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$Email',
        messageID: 'dummy-123.123@dummy.com',
        from: [{
          type: 'ReferenceToId',
          idHash: referenceHash
        }]
      });
    }

    (0, _chai.expect)(createMicrodataFn(badHash)).to.throw(TypeError, 'Property "idHash" is not a valid hash: ' + '"XXXX9a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184"');
  });
  it('should convert invalid JS "OneTest$Email" object to microdata and leave out "FAKE"', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$Email',
      messageID: 'dummy-123.123@dummy.com',
      FAKE: 'ignore me',
      from: [{
        type: 'ReferenceToId',
        idHash: 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
      }],
      to: [{
        type: 'ReferenceToId',
        idHash: '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184'
      }, {
        type: 'ReferenceToId',
        idHash: 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208'
      }],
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
      attachment: [{
        type: 'ReferenceToBlob',
        hash: '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71'
      }, {
        type: 'ReferenceToBlob',
        hash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
      }]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$Email">', '<span itemprop="messageID">dummy-123.123@dummy.com</span>', '<span itemprop="from" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + 'cc369a0746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184">' + '1122330746bc141dbeb90ea34e3ffb106037bdc8f72c48393572b799361af184' + '</a>', '</span>', '<span itemprop="to" itemscope itemtype="http://refin.io/ReferenceToId">', '<a itemprop="idHash" href="aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208">' + 'aab51f866dae0a22c3114741b91cce6178f46b564829d4204a287d840c206208' + '</a>', '</span>', '<span itemprop="date">1438418318000</span>', '<span itemprop="subject">Zwei Anhänge</span>', '<span itemprop="html" itemscope itemtype="http://refin.io/ReferenceToClob">', '<a itemprop="hash" href="7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4">' + '7c45c413d8503a9dbd2ea8e0fb07f16c2c82ae43ee52c441bf5a396867e34fd4' + '</a>', '</span>', '<span itemprop="text" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a">' + '0996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71">' + '7bfd3c8f5fc52dc7a7845cfb648bb1ab8350cfe05d84361a67bd7c704a403f71' + '</a>', '</span>', '<span itemprop="attachment" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="d621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965">' + 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965' + '</a>', '</span>', '<span itemprop="rawEmail" itemscope itemtype="http://refin.io/ReferenceToBlob">', '<a itemprop="hash" href="59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95">' + '59a125d04ba15b790f5bf1b60115ab4a664891d7f67b41445360f56e28c23c95' + '</a>', '</span>', '</span>'].join(''));
    (0, _chai.expect)(microdata).to.not.contain('data-id-object="true"');
  });
  it('should FAIL to convert invalid object with wrong included type to microdata', () => {
    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$KeyValueMap',
        name: 'foo bar',
        keyJsType: 'string',
        valueJsType: 'string',
        item: [{
          type: 'Person',
          email: 'me@there.com'
        }]
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(Error, 'Mandatory property "key" missing; Rule:');
  });
  it('should FAIL to convert invalid object with unexpected included type to microdata', () => {
    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$KeyValueMap',
        name: {
          type: 'Person',
          email: 'mh@foo.com'
        },
        item: []
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(Error, 'Value for itemprop "name" should be type "string"');
  });
  it('should not convert imploded object', () => {
    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'Access',
        object: {
          type: 'OneTest$Email',
          messageID: '3Mai1',
          subject: 'Betreff',
          rawEmail: {
            type: 'ReferenceToBlob',
            hash: '5232653ef54ef4e32e45232653ef54ef4e32e45232653ef54ef4e32e4523265c'
          }
        },
        person: [{
          type: 'ReferenceToId',
          idHash: '3426326432132432ffed3426326432132432ffed3426326432132432ffed2222'
        }],
        group: []
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(TypeError, 'Expected "Reference", got "OneTest$Email"');
  });
  it('should FAIL to convert to ID object if the object is not versioned', () => {
    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$KeyValueMap',
        name: 'Person => OneTest$Email',
        item: [{
          key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
          value: ['3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a']
        }]
      }, true);
    }

    (0, _chai.expect)(microdataFn).to.throw(TypeError, 'Cannot make ID object from unversioned obj.');
  });
  it('should FAIL to convert object with a missing ID property to microdata', () => {
    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'Person',
        name: 'Some Name'
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(Error, 'Mandatory property "email" missing');
  });
  it('should FAIL to convert object with an array on a single-value-property to microdata', () => {
    function createEmailMicrodataFn() {
      return () => (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$Email',
        messageID: ['dummy-123.123@dummy.com'],
        from: [{
          type: 'ReferenceToId',
          idHash: 'd621eab176d9e1d3a0b8f2e594d28a17d00eb9f5bfad8d6cb366915dea215965'
        }]
      });
    }

    (0, _chai.expect)(createEmailMicrodataFn()).to.throw(Error, 'Property "messageID" should not be array; Rule: {"isId":true,"itemprop":"messageID"}');

    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'Person',
        email: 'foo@test.com',
        name: ['Some Name', 'Some Other Name']
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(Error, 'Property "name" should not be array; Rule: {"itemprop":"name","optional":true}');
  });
  it('should convert (a recursive) key-value map object to key-value map microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$KeyValueMap',
      name: 'Person => OneTest$Email',
      keyJsType: 'string',
      valueJsType: 'string',
      item: [{
        key: '0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
        value: ['2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a']
      }, {
        key: '4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
        value: ['55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a']
      }, {
        key: '5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a',
        value: ['25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a', '2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a']
      }]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">', '<span itemprop="name">Person =&gt; OneTest$Email</span>', '<span itemprop="keyJsType">string</span>', '<span itemprop="valueJsType">string</span>', '<span itemprop="item">', '<span itemprop="key">0006d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">3116d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">3226d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">3336d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">3446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">3996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">4996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '</span>', '<span itemprop="item">', '<span itemprop="key">4446d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">1236d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">55996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">6996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">7996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '</span>', '<span itemprop="item">', '<span itemprop="key">5556d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">25996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">2696d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '<span itemprop="value">2996d9bfc4a8bdb1f6b7e744b3ba3acaa9e18882ae08096a41ebe9c7356f325a</span>', '</span>', '</span>'].join(''));
  });
  it('should convert Recipe object to microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'Recipe',
      name: 'OneTest$TestUnversioned',
      rule: [{
        itemprop: 'prop1'
      }, {
        itemprop: 'prop2',
        isId: true,
        makeHref: true
      }, {
        itemprop: 'prop3',
        list: _recipes.ORDERED_BY.APP
      }, {
        itemprop: 'prop4',
        valueType: 'Map'
      }, {
        itemprop: 'prop5',
        referenceTo: new Set(['OneTest$Email', 'OneTest$Mailbox'])
      }, {
        itemprop: 'prop6',
        blobLink: true
      }]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/Recipe">', '<span itemprop="name">OneTest$TestUnversioned</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop1</span>', '</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop2</span>', '<span itemprop="makeHref">true</span>', '<span itemprop="isId">true</span>', '</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop3</span>', '<span itemprop="list">' + _recipes.ORDERED_BY.APP + '</span>', '</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop4</span>', '<span itemprop="valueType">Map</span>', '</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop5</span>', '<span itemprop="referenceTo">["OneTest$Email","OneTest$Mailbox"]</span>', '</span>', '<span itemprop="rule">', '<span itemprop="itemprop">prop6</span>', '<span itemprop="blobLink">true</span>', '</span>', '</span>'].join(''));
  });
  it('should convert nested key-value map object to key-value map microdata', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$KeyValueMap',
      name: 'Test Map',
      item: [{
        key: 'key1',
        value: ['v1-1', 'v1-2', 'v1-3', 'v1-4', 'v1-5']
      }, {
        key: 'key2',
        value: ['v2-1', 'v2-2', 'v2-3']
      }, {
        key: 'key3',
        value: ['v3-1', 'v3-2']
      }]
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">', '<span itemprop="name">Test Map</span>', '<span itemprop="item">', '<span itemprop="key">key1</span>', '<span itemprop="value">v1-1</span>', '<span itemprop="value">v1-2</span>', '<span itemprop="value">v1-3</span>', '<span itemprop="value">v1-4</span>', '<span itemprop="value">v1-5</span>', '</span>', '<span itemprop="item">', '<span itemprop="key">key2</span>', '<span itemprop="value">v2-1</span>', '<span itemprop="value">v2-2</span>', '<span itemprop="value">v2-3</span>', '</span>', '<span itemprop="item">', '<span itemprop="key">key3</span>', '<span itemprop="value">v3-1</span>', '<span itemprop="value">v3-2</span>', '</span>', '</span>'].join(''));
    const microdata2 = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$KeyValueMap',
      name: 'Test Map',
      item: []
    });
    (0, _chai.expect)(microdata2).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$KeyValueMap">', '<span itemprop="name">Test Map</span>', '</span>'].join(''));
  });
  it('should convert object with RegExp-checked string value', () => {
    const microdata = (0, _objectToMicrodata.convertObjToMicrodata)({
      type: 'OneTest$TypeTest',
      string: ['winfried', '', 'WINFRied']
    });
    (0, _chai.expect)(microdata).to.equal(['<span itemscope itemtype="http://refin.io/OneTest$TypeTest">', '<span itemprop="string">winfried</span>', '<span itemprop="string"></span>', '<span itemprop="string">WINFRied</span>', '</span>'].join(''));
  });
  it('should NOT convert object with irregular RegExp-checked string value', () => {
    const improperValue = '1$äöü&%§$&%%-&';

    function microdataFn() {
      return (0, _objectToMicrodata.convertObjToMicrodata)({
        type: 'OneTest$TypeTest',
        string: ['winfried', improperValue]
      });
    }

    (0, _chai.expect)(microdataFn).to.throw(TypeError, `Property "string" value "${improperValue}" does not match RegExp /^[\\w"'\\s]*$/`);
  });
});