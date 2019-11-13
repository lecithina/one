"use strict";

var _chai = require("chai");

var _sortedStringify = require("../lib/util/sorted-stringify");

describe('Sorted-stringify tests', () => {
  it('Should stringify simple values', () => {
    let json;
    json = (0, _sortedStringify.stringify)('foo');
    (0, _chai.expect)(json).to.equal('"foo"');
    (0, _chai.expect)(JSON.parse(json)).to.equal('foo');
    json = (0, _sortedStringify.stringify)(42);
    (0, _chai.expect)(json).to.equal('42');
    (0, _chai.expect)(JSON.parse(json)).to.equal(42);
    json = (0, _sortedStringify.stringify)(true);
    (0, _chai.expect)(json).to.equal('true');
    (0, _chai.expect)(JSON.parse(json)).to.equal(true);
    json = (0, _sortedStringify.stringify)(null);
    (0, _chai.expect)(json).to.equal('null');
    (0, _chai.expect)(JSON.parse(json)).to.equal(null);
  });
  it('Should stringify strings that need escapes', () => {
    let json;
    json = (0, _sortedStringify.stringify)('"Have fun!"');
    (0, _chai.expect)(json).to.equal('"\\"Have fun!\\""');
    (0, _chai.expect)(JSON.parse(json)).to.equal('"Have fun!"');
    json = (0, _sortedStringify.stringify)("''");
    (0, _chai.expect)(json).to.equal('"\'\'"');
    (0, _chai.expect)(JSON.parse(json)).to.equal("''");
    json = (0, _sortedStringify.stringify)('"$%&/()\\\\\\');
    (0, _chai.expect)(json).to.equal('"\\"$%&/()\\\\\\\\\\\\"');
    (0, _chai.expect)(JSON.parse(json)).to.equal('"$%&/()\\\\\\');
  });
  it('Should stringify simple arrays', () => {
    let json;
    const a1 = [];
    json = (0, _sortedStringify.stringify)(a1);
    (0, _chai.expect)(json).to.equal('[]');
    (0, _chai.expect)(json).to.equal(JSON.stringify(a1));
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal([]);
    const a2 = [null, null];
    json = (0, _sortedStringify.stringify)(a2);
    (0, _chai.expect)(json).to.equal('[null,null]');
    (0, _chai.expect)(json).to.equal(JSON.stringify(a2));
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal([null, null]);
    const a3 = ['foo', 11, 2, {}, 42];
    json = (0, _sortedStringify.stringify)(a3);
    (0, _chai.expect)(json).to.equal('["foo",11,2,{},42]');
    (0, _chai.expect)(json).to.equal(JSON.stringify(a3));
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal(['foo', 11, 2, {}, 42]);
    const a4 = [undefined, undefined,, null];
    json = (0, _sortedStringify.stringify)(a4);
    (0, _chai.expect)(json).to.equal(JSON.stringify(a4));
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal([null, null, null, null]);
  });
  it('Should stringify strings with newlines correctly', () => {
    const strWithNewlines = `Begin
            more text
            END`;
    (0, _chai.expect)((0, _sortedStringify.stringify)(strWithNewlines)).to.equal(JSON.stringify(strWithNewlines));
  });
  it('Should stringify objects', () => {
    let json;
    const o1 = {
      prop: true,
      foo: 'bar',
      other: 42
    };
    json = (0, _sortedStringify.stringify)(o1);
    (0, _chai.expect)(json).to.equal('{"foo":"bar","other":42,"prop":true}');
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal(o1);
    const o2 = {
      str: 'foobar',
      bool: true,
      arr: [20, 1, 2, 3, 4, 5],
      num: 42,
      obj: {
        arr: ['g', 'foo', 'bar']
      },
      strWithNewlines: `Begin
            more text
            END`,
      date: new Date('Sat Feb 14 2009 00:31:30 GMT+0100'),
      someData: {
        obj: {
          xnum: 42,
          obj: {
            num: 42,
            foo: 'bar'
          }
        },
        aaa: 1
      }
    };
    json = (0, _sortedStringify.stringify)(o2);
    (0, _chai.expect)(json).to.equal('{' + '"arr":[20,1,2,3,4,5],' + '"bool":true,' + '"date":"2009-02-13T23:31:30.000Z",' + '"num":42,' + '"obj":{"arr":["g","foo","bar"]},' + '"someData":{"aaa":1,"obj":{"obj":{"foo":"bar","num":42},"xnum":42}},' + '"str":"foobar",' + '"strWithNewlines":"Begin\\n            more text\\n            END"' + '}');
    const o = JSON.parse(json, (key, value) => key === 'date' ? new Date(value) : value);
    (0, _chai.expect)(o).to.deep.equal(o2);
  });
  it('Should ignore undefined properties', () => {
    const json = (0, _sortedStringify.stringify)({
      ignoreMe: undefined
    });
    (0, _chai.expect)(json).to.equal('{}');
    (0, _chai.expect)(JSON.parse(json)).to.deep.equal({});
  });
  it('Should FAIL to stringify objects with circular references', () => {
    const o = {
      foo: 'bar',
      circle: undefined
    };
    o.circle = o;
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(o)).to.throw(Error, 'Object cannot be stringified because it has a circle');
    o.circle = new Map([[1, o], [2, o]]);
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(o)).to.throw(Error, 'Object cannot be stringified because it has a circle');
    o.circle = new Set([o, o]);
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(o)).to.throw(Error, 'Object cannot be stringified because it has a circle');
    o.circle = [o, o];
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(o)).to.throw(Error, 'Object cannot be stringified because it has a circle');
    const a = {
      otherObj: o
    };
    o.circle = {
      inner: {
        foo: a
      }
    };
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(o)).to.throw(Error, 'Object cannot be stringified because it has a circle');
  });
  it('Should stringify objects with repeated but non-circular references', () => {
    const a = {
      foobar: 42
    };
    const o = {
      foo: 'bar',
      obj1: a,
      obj2: {
        bar: a,
        obj: {
          baz: [a, a],
          ball: new Map([[1, a], [2, a]])
        }
      },
      obj3: a
    };
    const json = (0, _sortedStringify.stringify)(o);
    (0, _chai.expect)((0, _sortedStringify.stringify)(o)).to.equal('{"foo":"bar","obj1":{"foobar":42},"obj2":{"bar":{"foobar":42},"obj":{"ball":[[1,{"foobar":42}],[2,{"foobar":42}]],"baz":[{"foobar":42},{"foobar":42}]}},"obj3":{"foobar":42}}');
    const oParsed = JSON.parse(json, (key, value) => key === 'ball' ? new Map(value) : value);
    (0, _chai.expect)(oParsed).to.deep.equal(oParsed);
  });
  it('Should stringify Error objects', () => {
    function makeError() {
      throw new TypeError('FOO');
    }

    function nestError() {
      makeError();
    }

    let errorObj, json;

    try {
      nestError();
    } catch (err) {
      errorObj = err;
      json = (0, _sortedStringify.stringify)(err);
      (0, _chai.expect)(json).to.have.string('"name":"TypeError"');
      (0, _chai.expect)(json).to.have.string('"message":"FOO"');
      (0, _chai.expect)(json).to.have.string('"stack":');
      const oParsed = JSON.parse(json);
      (0, _chai.expect)(oParsed.name).to.equal(errorObj.name);
      (0, _chai.expect)(oParsed.message).to.equal(errorObj.message);
      (0, _chai.expect)(oParsed.stack).to.equal(errorObj.stack);
      return;
    }

    (0, _chai.expect)(true).to.equal(false);
  });
  it('Should treat special values like JSON.stringify does', () => {
    const vals = [undefined, null, NaN, Infinity, -Infinity, +Infinity, -0, +0];
    vals.forEach(value => {
      (0, _chai.expect)((0, _sortedStringify.stringify)(value), `Testing value ${String(value)}`).to.equal(JSON.stringify(value));
      (0, _chai.expect)((0, _sortedStringify.stringify)([value]), `Testing value ${String(value)}`).to.equal(JSON.stringify([value]));
    });
    const o = vals.reduce((acc, val, idx) => {
      acc[`v${idx}`] = val;
      return acc;
    }, {});
    (0, _chai.expect)((0, _sortedStringify.stringify)(o)).to.equal(JSON.stringify(o));
  });
  it('Should stringify Map objects', () => {
    const m = new Map();
    m.set(1, 42);
    m.set({
      foo: 'bar'
    }, 'object');
    m.set(true, false);
    const json = (0, _sortedStringify.stringify)(m);
    (0, _chai.expect)(json).to.equal('[[1,42],[true,false],[{"foo":"bar"},"object"]]');
    (0, _chai.expect)(new Map(JSON.parse(json))).to.deep.equal(m);
    const m2 = new Map();
    m2.set({
      foo: 'bar'
    }, 'object');
    m2.set(true, false);
    m2.set(1, 42);
    const json2 = (0, _sortedStringify.stringify)(m2);
    (0, _chai.expect)(json2).to.equal('[[1,42],[true,false],[{"foo":"bar"},"object"]]');
    (0, _chai.expect)(new Map(JSON.parse(json2))).to.deep.equal(m2);
  });
  it('Should stringify Set objects', () => {
    const o = {
      foo: 'bar'
    };
    const s = new Set(['foo', 42, 1, o, 42, 1, o, [1, 2, 3]]);
    const json = (0, _sortedStringify.stringify)(s);
    (0, _chai.expect)(json).to.equal('["foo",1,42,[1,2,3],{"foo":"bar"}]');
    (0, _chai.expect)(new Set(JSON.parse(json))).to.deep.equal(s);
    const s2 = new Set([1, 42, o, 'foo', [1, 2, 3], 42, 1, o]);
    const json2 = (0, _sortedStringify.stringify)(s);
    (0, _chai.expect)(json2).to.equal('["foo",1,42,[1,2,3],{"foo":"bar"}]');
    (0, _chai.expect)(new Set(JSON.parse(json2))).to.deep.equal(s2);
  });
  it('Should use toJSON method of objects', () => {
    const obj = {
      foo: 'bar',
      toJSON: () => 'Foo Bar Object'
    };
    (0, _chai.expect)((0, _sortedStringify.stringify)(obj)).to.equal(JSON.stringify(obj));

    class Person {
      constructor(first, last) {
        this.first = first;
        this.last = last;
      }

      toJSON() {
        return {
          fullName: `${this.first} ${this.last}`
        };
      }

    }

    const person = new Person('MyFirst', 'LastName');
    (0, _chai.expect)(JSON.stringify(person)).to.equal('{"fullName":"MyFirst LastName"}');
    (0, _chai.expect)((0, _sortedStringify.stringify)(person)).to.equal(JSON.stringify(person));
  });
  it('Should not stringify symbols', () => {
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(Symbol.for('test'))).to.throw(Error, 'USS-STR4: Promise, Function or Symbol are not allowed: Symbol');
    (0, _chai.expect)((0, _sortedStringify.stringify)({
      foo: Symbol.for('test')
    })).to.equal('{}');
  });
  it('Should not stringify promises', () => {
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(new Promise((_resolve, _reject) => undefined))).to.throw(Error, 'USS-STR4: Promise, Function or Symbol are not allowed: Promise');
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)({
      foo: new Promise((_resolve, _reject) => undefined)
    })).to.throw(Error, 'USS-STR4: Promise, Function or Symbol are not allowed: Promise');
  });
  it.skip('Should not stringify functions', () => {
    function test() {}

    (0, _chai.expect)(() => (0, _sortedStringify.stringify)(test)).to.throw(Error, 'Function cannot be stringified:');
    (0, _chai.expect)(() => (0, _sortedStringify.stringify)({
      foo: test
    })).to.throw(Error, 'Function cannot be stringified:');
  });
});