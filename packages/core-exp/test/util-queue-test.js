"use strict";

var _chai = require("chai");

var _queue = require("../lib/util/queue");

describe('Queue tests', () => {
  it('should create a queue and queue and dequeue items', () => {
    const q = (0, _queue.createSimpleQueue)();
    (0, _chai.expect)(q.size()).to.equal(0);
    (0, _chai.expect)(q.isEmpty()).to.equal(true);
    q.enqueue(42);
    (0, _chai.expect)(q.size()).to.equal(1);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    q.enqueue('foo');
    (0, _chai.expect)(q.size()).to.equal(2);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    q.enqueue({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(3);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    q.enqueue({
      bar: 'foo'
    });
    (0, _chai.expect)(q.size()).to.equal(4);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.deep.equal(42);
    (0, _chai.expect)(q.size()).to.equal(3);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    q.enqueue({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(4);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.equal('foo');
    (0, _chai.expect)(q.size()).to.equal(3);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.deep.equal({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(2);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    q.enqueue({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(3);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.deep.equal({
      bar: 'foo'
    });
    (0, _chai.expect)(q.size()).to.equal(2);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.deep.equal({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(1);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeue()).to.deep.equal({
      foo: 'bar'
    });
    (0, _chai.expect)(q.size()).to.equal(0);
    (0, _chai.expect)(q.isEmpty()).to.equal(true);

    function removeFn() {
      q.dequeue();
    }

    (0, _chai.expect)(removeFn).to.throw(Error, 'Queue is empty');
    q.enqueue(42);
    q.enqueue('foo');
    q.enqueue({
      sam: 'wise'
    });
    q.enqueue({
      foo: 'bar'
    });
    q.enqueue(42);
    q.enqueue(42);
    q.enqueue('foo');
    q.enqueue({
      foo: 'bar'
    });
    q.enqueue({
      bar: 'foo'
    });
    (0, _chai.expect)(q.size()).to.equal(9);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);
    (0, _chai.expect)(q.dequeueN(2)).to.deep.equal([42, 'foo']);
    (0, _chai.expect)(q.dequeueN(4)).to.deep.equal([{
      sam: 'wise'
    }, {
      foo: 'bar'
    }, 42, 42]);
    (0, _chai.expect)(q.size()).to.equal(3);
    (0, _chai.expect)(q.isEmpty()).to.equal(false);

    function removeNFn() {
      q.dequeueN(5);
    }

    (0, _chai.expect)(removeNFn).to.throw(Error, 'Queue does not have enough elements');
    (0, _chai.expect)(q.dequeueN(3)).to.deep.equal(['foo', {
      foo: 'bar'
    }, {
      bar: 'foo'
    }]);
    (0, _chai.expect)(q.size()).to.equal(0);
    (0, _chai.expect)(q.isEmpty()).to.equal(true);
    q.enqueueN(['1', 2, '3', 4, 5]);
    (0, _chai.expect)(q.dequeueN(5)).to.deep.equal(['1', 2, '3', 4, 5]);
    (0, _chai.expect)(q.size()).to.equal(0);
    (0, _chai.expect)(q.isEmpty()).to.equal(true);
    q.enqueueN(['1', 2, '3', 4, 5]);
    (0, _chai.expect)(q.clear()).to.be.undefined;
    (0, _chai.expect)(q.size()).to.equal(0);
    (0, _chai.expect)(q.isEmpty()).to.equal(true);
  });
});