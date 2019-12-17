"use strict";

var _chai = require("chai");

var _cloneObject = require("../lib/util/clone-object");

var _function = require("../lib/util/function");

var _typeChecksBasic = require("../lib/util/type-checks-basic");

const sparseArray = [];
sparseArray[5] = 10;
const original = {
  num: 42,
  str: 'foobar',
  bool: true,
  date: new Date('Sat Feb 14 2009 00:31:30 GMT+0100'),
  arr: [1, 2, 3, 4, 5],
  map: new Map([['key1', 'value1'], ['key2', 'value2']]),
  set: new Set(['value1', 'value2']),
  regex: /^[123]*.*$/gi,
  specialVals: {
    a: NaN,
    b: Infinity,
    c: undefined,
    d: sparseArray
  },
  obj: {
    cycle: {},
    innerCycle: {},
    arr: ['g', 'foo', 'bar']
  }
};
original.obj.cycle = original;
original.obj.innerCycle = original.obj;
describe('Object deep clone tests', () => {
  it('Should not equal the original object but its contents', () => {
    const c = (0, _cloneObject.clone)(original);
    (0, _chai.expect)(c).to.not.equal(original);
    (0, _chai.expect)(c.obj).to.not.equal(original.obj);
    (0, _chai.expect)(c.regex).to.not.equal(original.regex);
    (0, _chai.expect)(c.obj.arr).to.not.equal(original.obj.arr);
    (0, _chai.expect)(c.obj.arr[0]).to.equal(original.obj.arr[0]);
    (0, _chai.expect)(c).to.deep.equal(original);
  });
  it('Should have the same cycles as the original object', () => {
    const c = (0, _cloneObject.clone)(original);
    (0, _chai.expect)(c.obj.cycle).to.not.equal(original);
    (0, _chai.expect)(c.obj.cycle).to.equal(c);
    (0, _chai.expect)(c.obj.cycle.num).to.equal(42);
    (0, _chai.expect)(c.obj.innerCycle).to.not.equal(original.obj);
    (0, _chai.expect)(c.obj.innerCycle.arr).to.deep.equal(['g', 'foo', 'bar']);
    c.obj.innerCycle.arr.push(42);
    (0, _chai.expect)(c.obj.innerCycle.arr).to.deep.equal(['g', 'foo', 'bar', 42]);
    (0, _chai.expect)(original.obj.innerCycle.arr).to.deep.equal(['g', 'foo', 'bar']);
  });
  it('Should have same date as the original object but it is a different Date object', () => {
    const c = (0, _cloneObject.clone)(original);
    (0, _chai.expect)(c.date.toUTCString()).to.equal(original.date.toUTCString());
    (0, _chai.expect)(c.date).to.not.equal(original.date);
  });
  it('Should have same RegExp as the original object but it is a different RegExp object', () => {
    const c = (0, _cloneObject.clone)(original);
    (0, _chai.expect)(c.regex.toString()).to.equal(original.regex.toString());
    (0, _chai.expect)(c.regex).to.not.equal(original.regex);
  });
  it('Should not show changes in the original object', () => {
    const c = (0, _cloneObject.clone)(original);
    c.num = 1;
    c.arr.push(42);
    c.obj.newProp = 'string';
    (0, _chai.expect)(original.num).to.equal(42);
    (0, _chai.expect)(original.arr).to.deep.equal([1, 2, 3, 4, 5]);
    (0, _chai.expect)(original.obj.newProp).to.be.undefined;
  });

  function errObjConverter(value) {
    if (value instanceof Error) {
      return (0, _function.uniqueArrayFromArray)(['name', 'message', 'stack', ...Reflect.ownKeys(value).filter(_typeChecksBasic.isString)]).reduce((obj, key) => {
        obj[key] = value[key];
        return obj;
      }, {});
    }

    return value;
  }

  it('Should clone Error objects', () => {
    const err0 = new Error('Foo error');
    err0.code = 1000;
    const c0 = (0, _cloneObject.clone)({
      prop: err0
    });
    (0, _chai.expect)(c0.prop instanceof Error).to.be.true;
    (0, _chai.expect)({
      prop: errObjConverter(c0.prop)
    }).to.deep.equal({
      prop: errObjConverter(err0)
    });
    const err1 = new TypeError('Foo type error');
    const c1 = (0, _cloneObject.clone)(err1);
    (0, _chai.expect)(c1 instanceof TypeError).to.be.true;
    (0, _chai.expect)(errObjConverter(c1)).to.deep.equal(errObjConverter(err1));
    const err2 = new EvalError('Foo type error');
    err2.fileName = 'file';
    err2.code = 123;
    err2.extraProp = new Date(123456);
    const c2 = (0, _cloneObject.clone)(err2);
    (0, _chai.expect)(c2 instanceof EvalError).to.be.true;
    (0, _chai.expect)(errObjConverter(c2)).to.deep.equal(errObjConverter(err2));
  });
});