"use strict";

var _chai = require("chai");

var _lruMap = require("../lib/util/lru-map");

describe('LRU Map tests', () => {
  it('should create an LRU map and set and get items', () => {
    const m = (0, _lruMap.createLruMap)(10);

    for (let i = 0; i < 20; i++) {
      m.set(i, i);
    }

    (0, _chai.expect)([...m]).to.deep.equal([[10, 10], [11, 11], [12, 12], [13, 13], [14, 14], [15, 15], [16, 16], [17, 17], [18, 18], [19, 19]]);
    (0, _chai.expect)([...m]).to.deep.equal([[10, 10], [11, 11], [12, 12], [13, 13], [14, 14], [15, 15], [16, 16], [17, 17], [18, 18], [19, 19]]);
    m.set(14, 14);
    m.set(15, 15);
    (0, _chai.expect)([...m]).to.deep.equal([[10, 10], [11, 11], [12, 12], [13, 13], [16, 16], [17, 17], [18, 18], [19, 19], [14, 14], [15, 15]]);
    (0, _chai.expect)([...m]).to.deep.equal([[10, 10], [11, 11], [12, 12], [13, 13], [16, 16], [17, 17], [18, 18], [19, 19], [14, 14], [15, 15]]);
    (0, _chai.expect)(m.get(42)).to.be.undefined;
    (0, _chai.expect)(m.get(10)).to.equal(10);
  });
});