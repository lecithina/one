/* eslint-disable no-console */
'use strict';

/*
This test tests the difference between two versions of map-query: One using
MicrodataToObject.convert() and then using the object to gather the data, the other one using
the individual MicrodataToObject functions to only parse the relevant part of the micrddata
string.

The test is without I/O, only the CPU component.

I only test the getValueByKey method(s) that return one value for a given key.

================================================================================================
RESULTS

- node.js 7.10:

  N = 5000

  Old map-query: 654.820ms
  New map-query single value: 39.069ms
  Old map-query array: 999.367ms
  New map-query array value: 197.187ms

  N = 25000

  Old map-query: 3113.977ms
  New map-query single value: 172.317ms
  Old map-query array: 5000.621ms
  New map-query array value: 984.451ms
================================================================================================

*/

const MicrodataToObject = require('../lib/microdata-to-object.js');

// ===========================================================================
//  TEST DATA
// ===========================================================================

const arrayMap = [
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="name">Person =&gt; Email</span>',
        '<span itemprop="valuesAreArrays">true</span>',
        '<span itemprop="keyJsType">string</span>',
        '<span itemprop="valueJsType">string</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">0006d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3116d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3226d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3336d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">3996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">4996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">146d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">2446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">3446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">4446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">5446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">6446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">7446d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">1236d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">55996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">6996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">7996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">8556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">2696d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">9556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">2696d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">10556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">2696d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">11556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">25996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325</span>',
            '<span itemprop="value">2696d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
            '<span itemprop="value">2996d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');

const valueMap = [
    // Example for a system map - which does not have a surrounding outer span tag
    /*eslint-disable indent*/ // @formatter:off
    '<span itemscope itemtype="http://gecko.io/KeyValueMap">',
        '<span itemprop="object">264dac70693df49b3b58389a4035948b2c7fcf97c39a6d0fa200b8bf8bf15972</span>',
        '<span itemprop="name">Plan =&gt; Object</span>',
        '<span itemprop="valuesAreArrays">false</span>',
        '<span itemprop="keyJsType">string</span>',
        '<span itemprop="valueJsType">string</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">1111111111111111111111111111111111111111111111111</span>',
            '<span itemprop="value">8a0544d5a654dea0e34d8a83e5c67c5a7cf7bd6e8ab9191b5</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">2222222222222222222222222222222222222222222222222</span>',
            '<span itemprop="value">e3490c07dfe3b067e5bd271169ad3ab7b8582f590fdf7a2a2</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">3333333333333333333333333333333333333333333333333</span>',
            '<span itemprop="value">565b85cf35b61365f4baae421eacee3cacfec939e7590c946</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">4444444444444444444444444444444444444444444444444</span>',
            '<span itemprop="value">9aed99560e8593e892c73054d969231ba4728cd8abdc33ab1</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">5555555555555555555555555555555555555555555555555</span>',
            '<span itemprop="value">fdc55c8cef53ca81c1846b1873dd235306fa97f1cba125983</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">6666666666666666666666666666666666666666666666666</span>',
            '<span itemprop="value">6e5ce975ba392fb428fbd39e1e5467492d6daca50cf405485</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">7777777777777777777777777777777777777777777777777</span>',
            '<span itemprop="value">ffa367bf7dbbccbeb97e77ef78a91779a43eacc0e8ca5b3e7</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">8888888888888888888888888888888888888888888888888</span>',
            '<span itemprop="value">13bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">9999999999999999999999999999999999999999999999999</span>',
            '<span itemprop="value">22bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">10FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">fcbb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">11FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">3ebb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">12FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">45bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">13FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">84bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">14FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">48bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">',
            '<span itemprop="key">15FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF</span>',
            '<span itemprop="value">00bb67bf7d1234beb97e77ef34591779a43eadd0e8ca5baef</span>',
        '</span>',
    '</span>'
    /*eslint-enabled indent*/ // @formatter:on
].join('');


// ===========================================================================
//  OLD CODE
// ===========================================================================

const getValueByKeyOLD = function (microdata, key) {
    const mapObj = MicrodataToObject.convert(microdata);

    const item = (mapObj.item || []).find(
        o => MicrodataToObject.convertJsType(mapObj.keyJsType, o.key) === key
    );

    if (mapObj.valuesAreArrays) {
        return item ?
            item.value.map(v => MicrodataToObject.convertJsType(mapObj.valueJsType, v)) :
            undefined;

    } else {
        return item ?
            MicrodataToObject.convertJsType(mapObj.valueJsType, item.value) :
            undefined;
    }
};


// ===========================================================================
//  NEW CODE
// ===========================================================================

const ObjectRecipes = require('../lib/object-recipes.js');

// Micro-optimization: When looking for a value we can skip this many characters of the
// KeyValueMap header (at least - the list of values may not begin at this exact position).
const CONTENT_START = require('../lib/map-append.js').CONTENT_START;

const getKeyValueMapRule = (type, itemprop) => {
    const rule = ObjectRecipes.getType(type).find(
        rule => rule.itemprop === itemprop
    );

    if (rule) {
        return rule;
    } else {
        throw new Error(`No rule for itemprop "${itemprop}" in KeyValuFValueeMap recipe`);
    }
};

const ValueJsTypeRule = getKeyValueMapRule('KeyValueMap', 'valueJsType');
const ValueRule = getKeyValueMapRule('KeyValueMapItem', 'value');

const findItempropPosition = function (microdata, itemprop) {
    const searchStr = '<span itemprop="' + itemprop + '">';
    const position = microdata.indexOf(searchStr, 0);

    if (position === -1) {
        throw new Error(
            `Itemprop "${itemprop}" not found in ${microdata}`
        );
    } else {
        return position;
    }
};

const findKeyPosition = function (microdata, key) {
    const searchStr = '<span itemprop="key">' + key + '</span>';
    const position = microdata.indexOf(searchStr, CONTENT_START);

    if (position === -1) {
        throw new Error(
            `Itemprop key "${key}" not found in ${microdata}`
        );
    } else {
        return position + searchStr.length;
    }
};

const getValueByKeyStringNEW = function (microdata, key) {
    if (microdata.indexOf('<span itemprop="valuesAreArrays">true</span>') !== -1) {
        throw new TypeError('Map is a 1:N map, use getArrayByKeyString()');
    }

    const {value: jsValueType} = MicrodataToObject.parseValue(
        microdata,
        findItempropPosition(microdata, 'valueJsType'),
        ValueJsTypeRule
    );

    const itemStart = findKeyPosition(microdata, key);
    const {value} = MicrodataToObject.parseValue(microdata, itemStart, ValueRule);
    return MicrodataToObject.convertJsType(jsValueType, value);
};

const getArrayByKeyStringNEW = function (microdata, key) {
    if (microdata.indexOf('<span itemprop="valuesAreArrays">false</span>') !== -1) {
        throw new TypeError('Map is a 1:1 map, use getValueByKeyString()');
    }

    const {value: jsValueType} = MicrodataToObject.parseValue(
        microdata,
        findItempropPosition(microdata, 'valueJsType'),
        ValueJsTypeRule
    );

    const itemStart = findKeyPosition(microdata, key);

    const {value: values} = MicrodataToObject.parseArrayOfValues(
        microdata, itemStart, ValueRule
    );

    return values.map(v => MicrodataToObject.convertJsType(jsValueType, v));
};

const N = 25000;

console.time('Old map-query');

for (let i = 0; i < N; i++) {
    const v = getValueByKeyOLD(valueMap, '14FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF');

    if (v !== '48bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef') {
        console.log(v);
        throw new Error();
    }
}

console.timeEnd('Old map-query');

console.time('New map-query single value');

for (let i = 0; i < N; i++) {
    const v = getValueByKeyStringNEW(valueMap, '14FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF');

    if (v !== '48bb67bf7dbbccbeb97e77ef34591779a43eadd0e8ca5baef') {
        console.log(v);
        throw new Error();
    }
}

console.timeEnd('New map-query single value');

console.time('Old map-query array');

for (let i = 0; i < N; i++) {
    const v = getValueByKeyOLD(arrayMap, '11556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a');

    if (v.length !== 12) {
        console.log(v);
        throw new Error();
    }
}

console.timeEnd('Old map-query array');

console.time('New map-query array value');

for (let i = 0; i < N; i++) {
    const v = getArrayByKeyStringNEW(arrayMap, '11556d9bfc4a8bdb1f6b7e741ae08096a41ebe9c7356f325a');

    if (v.length !== 12) {
        console.log(v);
        throw new Error();
    }
}

console.timeEnd('New map-query array value');
