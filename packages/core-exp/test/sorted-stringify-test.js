// @flow
'use strict';

const expect = require('chai').expect;

const sortedStringify = require('../lib/sorted-stringify.js').stringify;

// Overwrite the storage method so that the test does not actually store anything.
describe('Sorted-stringify tests', () => {
    it('Should stringify simple values', () => {
        expect(sortedStringify('foo')).to.equal('"foo"');
        expect(sortedStringify(42)).to.equal('42');
        expect(sortedStringify(true)).to.equal('true');
        expect(sortedStringify(null)).to.equal('null');
    });

    it('Should stringify strings that need escapes', () => {
        expect(sortedStringify('"Have fun!"')).to.equal('"\\"Have fun!\\""');
        expect(sortedStringify('\'\'')).to.equal('"\'\'"');
        expect(sortedStringify('"$%&/()\\\\\\')).to.equal('"\\"$%&/()\\\\\\\\\\\\"');
    });

    it('Should stringify simple arrays', () => {
        expect(sortedStringify([])).to.equal('[]');
        expect(sortedStringify([null,null])).to.equal('[null,null]');
        expect(sortedStringify(['foo', 11, 2, {}, 42])).to.equal('["foo",11,2,{},42]');
        expect(sortedStringify([undefined,undefined])).to.equal('[null,null]');
    });

    it('Should stringify objects', () => {
        const o1 = {
            'prop': true,
            'foo': 'bar',
            'other': 42
        };
        expect(sortedStringify(o1)).to.equal('{"foo":"bar","other":42,"prop":true}');

        const o2 = {
            str: 'foobar',
            bool: true,
            arr: [20, 1, 2, 3, 4, 5],
            num: 42,
            obj: {
                arr: ['g', 'foo', 'bar']
            },
            date: new Date('Sat Feb 14 2009 00:31:30 GMT+0100'),
            someData: {
                obj: {
                    xnum: 42,
                    obj: {
                        num: 42,
                        'foo': 'bar'
                    }
                },
                aaa: 1
            }
        };
        expect(sortedStringify(o2)).to.equal(
            '{' +
            '"arr":[20,1,2,3,4,5],' +
            '"bool":true,' +
            '"date":"2009-02-13T23:31:30.000Z",' +
            '"num":42,' +
            '"obj":{"arr":["g","foo","bar"]},' +
            '"someData":{"aaa":1,"obj":{"obj":{"foo":"bar","num":42},"xnum":42}},' +
            '"str":"foobar"' +
            '}'
        );
    });

    it('Should ignore undefined properties', () => {
        expect(sortedStringify({'ignoreMe': undefined})).to.equal('{}');
    });

    // NOTE: The function does not have code to check for circular references. We simply let it
    // run into a stack overflow error, why add runtime code for a condition that should halt
    // the program anyway and that also adds no additional debug value?
    it('Should FAIL to stringify objects with circular references', () => {
        const o = {
            foo: 'bar',
            circle: undefined
        };

        o.circle = o;
        expect(
            () => sortedStringify(o)
        ).to.throw(Error, 'Object cannot be stringified because it has a circle');

        o.circle = new Map([[1, o], [2, o]]);
        expect(
            () => sortedStringify(o)
        ).to.throw(Error, 'Object cannot be stringified because it has a circle');

        o.circle = new Set([o, o]);
        expect(
            () => sortedStringify(o)
        ).to.throw(Error, 'Object cannot be stringified because it has a circle');

        o.circle = [o, o];
        expect(
            () => sortedStringify(o)
        ).to.throw(Error, 'Object cannot be stringified because it has a circle');

        const a = {
            otherObj: o
        };
        o.circle = {
            inner: {
                foo: a
            }
        };
        expect(
            () => sortedStringify(o)
        ).to.throw(Error, 'Object cannot be stringified because it has a circle');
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
        // IE throws an Error, Chrome throws a RangeError
        expect(sortedStringify(o)).to.equal(
            '{"foo":"bar","obj1":{"foobar":42},"obj2":{"bar":{"foobar":42},"obj":{"ball":[[1,{"foobar":42}],[2,{"foobar":42}]],"baz":[{"foobar":42},{"foobar":42}]}},"obj3":{"foobar":42}}'
        );
    });

    it('Should stringify Map objects', () => {
        const m = new Map();
        m.set(1, 42);
        m.set({'foo': 'bar'}, 'object');
        m.set(true, false);

        expect(sortedStringify(m)).to.equal('[[1,42],[{"foo":"bar"},"object"],[true,false]]');
    });

    it('Should stringify Set objects', () => {
        const o = {'foo': 'bar'};
        const s = new Set(['foo', 42, 1, o, 42, 1, o, [1, 2, 3]]);

        expect(sortedStringify(s)).to.equal('["foo",42,1,{"foo":"bar"},[1,2,3]]');
    });
});
