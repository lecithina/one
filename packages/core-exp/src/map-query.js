// @flow
'use strict';

/**
 * This module provides a query interface to application-created 1:1 and 1:N KeyValueMap objects.
 *
 * The map created in storage looks like this, example for a map from "Person" to "Email"
 * objects (the latter kind of objects contain references to the former):
 *
 * ```html
 * <span itemscope itemtype="http://gecko.io/KeyValueMap">
 *     <span itemprop="name">Person => Email</span>
 *     <span itemprop="valuesAreArrays">true</span>
 *     <span itemprop="keyJsType">string</span>
 *     <span itemprop="valueJsType">string</span>
 *     <span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">
 *         <span itemprop="key">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *     </span>
 *     <span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">
 *         <span itemprop="key">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *         <span itemprop="value">${hash}</span>
 *     </span>
 *     ...
 * </span>
 * ```
 *
 * The same as Javascript object literal:
 *
 * ```javascript
 * {
 *     type: 'KeyValueMap',
 *     name: 'Person => Email',
 *     valuesAreArrays: true,
 *     keyJsType: 'string',
 *     valueJsType: 'string',
 *     item: [
 *         {
 *             type: 'KeyValueMapItem',
 *             key: '${hash}',
 *             value: [
 *                 '${hash}',
 *                 '${hash}',
 *                 '${hash}',
 *                 '${hash}'
 *             ]
 *         },
 *         {
 *             type: 'KeyValueMapItem',
 *             key: '${hash}',
 *             value: [
 *                 '${hash}',
 *                 '${hash}'
 *             ]
 *         },
 *         ....
 *     ]
 * }
 * ```
 *
 * Application maps like the one shown above are stored under their full content hash, so they
 * don't need a namespace "object" property. They are found through the direct hash-link in the
 * object that owns (links to) them.
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    JsTypeStrings,
    KeyValueMapObj,
    KeyValueMapItemObj,
    OneObjectTypeNames,
    RecipeRuleObj,
    SHA256Hash
} from './object-recipes';

const StorageBase = require('./system/storage-base.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const MicrodataToObject = require('./microdata-to-object.js');

const ObjectRecipes = require('./object-recipes.js');

/**
 * This function finds the rule for a given itemprop and a given ONE object type in the recipes.
 * This function makes Flow happy, which does not like it if we simply assume the rule exists,
 * and I don't want to hard-code too much, who knows who is going to edit object-recipes.js some
 * day... so let's go with the Flow (ha-ha) and be verbose.
 * @private
 * @param {OneObjectTypeNames} type
 * @param {string} itemprop
 * @returns {RecipeRuleObj}
 */
const getKeyValueMapRule = (type: OneObjectTypeNames, itemprop: string): RecipeRuleObj => {
    const rules: RecipeRuleObj[] = ObjectRecipes.getRecipeRules(type);

    const rule: ?RecipeRuleObj = rules.find(
        (rule: RecipeRuleObj): boolean => rule.itemprop === itemprop
    );

    if (rule) {
        return rule;
    } else {
        throw new Error(`No rule for itemprop "${itemprop}" in KeyValueMap recipe`);
    }
};

// For microdata parsing we will again and again need a pointer to these rules from the
// KeyValueMap recipe:
const KeyJsTypeRule: RecipeRuleObj = getKeyValueMapRule('KeyValueMap', 'keyJsType');
const ValueJsTypeRule: RecipeRuleObj = getKeyValueMapRule('KeyValueMap', 'valueJsType');
const KeyRule: RecipeRuleObj = getKeyValueMapRule('KeyValueMapItem', 'key');
const ValueRule: RecipeRuleObj = getKeyValueMapRule('KeyValueMapItem', 'value');

/**
 * The microdata-to-object module's parse methods expect the ONE object property they are
 * supposed to parse to start at the exact position given to them, which is part of the strict
 * parsing necessary to ensure ONE microdata produces the same SHA-256 for the same data.
 *
 * This means that while a simple "string".indexOf("search-string") would find the key anywhere
 * in the microdata as long as it exists we can call the parser only with the exact position
 * already established.
 *
 * This function finds this exact position.
 *
 * There is no loss in efficiency, no section is parsed more than once. By searching ahead we
 * save the work that the parser performs which parses each and every item, even if we are only
 * interested in one key. This method here allows us to skip over the uninteresting section of
 * the microdata, bypassing the parser.
 *
 * @private
 * @param {string} microdata The full microdata of the KeyValueMap object.
 * @param {string} itemprop
 */
const findItempropPosition = function (microdata: string, itemprop: string): number {
    const searchStr: string = '<span itemprop="' + itemprop + '">';

    // When we are given a key we can skip the header section of the KeyValueMap
    const position: number = microdata.indexOf(searchStr, 0);

    if (position === -1) {
        throw new Error(
            `Itemprop "${itemprop}" not found in ${microdata}`
        );
    } else {
        return position;
    }
};

/**
 * See {@link findItempropPosition}
 * @private
 * @param {string} microdata The full microdata of the KeyValueMap object.
 * @param {string} key
 */
const findKeyPosition = function (microdata: string, key: string): number {
    // We don't need the outer span (itemscope) <span> frame
    const searchStr: string = '<span itemprop="key">' + key + '</span>';

    // We can skip the header section of the KeyValueMap
    const position: number = microdata.indexOf(searchStr);

    if (position === -1) {
        throw new Error(
            `Itemprop key "${key}" not found in ${microdata}`
        );
    } else {
        // Advance to the "value" starting immediately after the "key" <span>
        return position + searchStr.length;
    }
};

/**
 * The function performs a string search of the microdata and does not convert the entire map to
 * a Javascript object. It only works wih 1:1 maps (each key has exactly one value).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @param {string} key The key to look for in the map - as <b>string</b>, regardless of what the
 * map's "keyJsType" property says, because we search directly in the microdata.
 * @returns {Promise.<*>} Returns the value stored for the given key, or undefined. The value is
 * converted to the type stored in the map's `valueJsType` property.
 */
module.exports.getValueByKeyString = async function (
    hash: SHA256Hash,
    key: string
): Promise<*> {
    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (microdata.indexOf('<span itemprop="valuesAreArrays">true</span>') !== -1) {
        throw new TypeError(`Map ${hash} is a 1:N map, use getArrayByKeyString()`);
    }

    const {value: jsValueType}: {value: JsTypeStrings} = MicrodataToObject.parseValue(
        microdata,
        findItempropPosition(microdata, 'valueJsType'),
        ValueJsTypeRule
    );

    const itemStart: number = findKeyPosition(microdata, key);

    const {value} = MicrodataToObject.parseValue(microdata, itemStart, ValueRule);

    return MicrodataToObject.convertJsType(jsValueType, value);
};

/**
 * The function performs a string search of the microdata and does not convert the entire map to
 * a Javascript object. It only works wih 1:N maps (values are arrays).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @param {string} key The key to look for in the map - as <b>string</b>, regardless of what the
 * map's "keyJsType" property says, because we search directly in the microdata
 * @returns {Promise.<Array>} Returns the value stored for the given key, or undefined. The value
 * is converted to the type stored in the map's `valueJsType` property.
 */
module.exports.getArrayByKeyString = async function (
    hash: SHA256Hash,
    key: string
): Promise<Array<*>> {
    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (microdata.indexOf('<span itemprop="valuesAreArrays">false</span>') !== -1) {
        throw new TypeError(`Map ${hash} is a 1:1 map, use getValueByKeyString()`);
    }

    const {value: jsValueType}: {value: JsTypeStrings} = MicrodataToObject.parseValue(
        microdata,
        findItempropPosition(microdata, 'valueJsType'),
        ValueJsTypeRule
    );

    const itemStart: number = findKeyPosition(microdata, key);

    const {value: values}: {value: Array<*>} = MicrodataToObject.parseArrayOfValues(
        microdata, itemStart, ValueRule
    );

    return values.map((v: string) => MicrodataToObject.convertJsType(jsValueType, v));
};

/**
 * This function returns all keys and works on 1:1 or 1:N maps. The keys are converted to the
 * type specified in the map's `keyJsType` property. The function performs a string search of the
 * microdata and does not convert the entire map to a Javascript object.
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @returns {Promise.<Array.<*>>} Returns an array of keys
 */
module.exports.allKeys = async function <K> (hash: SHA256Hash): Promise<Array<K>> {
    let microdata: string;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const {value: jsKeyType}: {value: JsTypeStrings} = MicrodataToObject.parseValue(
        microdata,
        findItempropPosition(microdata, 'keyJsType'),
        KeyJsTypeRule
    );

    const searchStr: string = '<span itemprop="key">';

    const keys = [];

    let position: number = microdata.indexOf(searchStr);

    while (position !== -1) {
        const {value, position: newPosition} = MicrodataToObject.parseValue(
            microdata, position, KeyRule
        );
        keys.push(MicrodataToObject.convertJsType(jsKeyType, value));
        position = microdata.indexOf(searchStr, newPosition);
    }

    return keys;
};

/**
 * This function converts the KeyValueMap to a Javascript object and then returns all values. The
 * values are converted to the type specified in the map's `valueJsType` property. It only works
 * wih 1:1 maps (each key has exactly one value).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @returns {Promise.<Array.<*>>} Returns an array of values
 */
module.exports.allValues = async function <V> (hash: SHA256Hash): Promise<Array<V>> {
    let obj: KeyValueMapObj<string, string>;

    try {
        obj = await StorageUnversionedObjects.getObjectAsObjectWithType(hash, 'KeyValueMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (obj.valuesAreArrays) {
        throw new TypeError(`Map ${hash} is a 1:N map, use allArrayValues()`);
    }

    return (obj.item || []).map(
        (o: KeyValueMapItemObj<string, string>): any =>
            MicrodataToObject.convertJsType(obj.valueJsType, o.value)
    );
};

/**
 * This function converts the KeyValueMap to a Javascript object and then returns all values. The
 * values are converted to the type specified in the map's `valueJsType` property. It only works
 * wih 1:N maps (values are arrays).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @returns {Promise.<Array.<Array<*>>>} Returns an array of values, and each value is an array
 */
module.exports.allArrayValues = async function <V> (hash: SHA256Hash): Promise<Array<V>> {
    let obj: KeyValueMapObj<string, string>;

    try {
        obj = await StorageUnversionedObjects.getObjectAsObjectWithType(hash, 'KeyValueMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!obj.valuesAreArrays) {
        throw new TypeError(`Map ${hash} is a 1:1 map, use allValues()`);
    }

    return (obj.item || []).map(
        // Flow gets confused when we tell it the 2nd type is "string[]" so we use "any"
        (o: KeyValueMapItemObj<string, any>): any =>
            o.value.map(
                (v: string): any => MicrodataToObject.convertJsType(obj.valueJsType, v)
            )
    );
};

/**
 * This function converts the KeyValueMap to a Javascript object and then returns all keys and
 * values. The keys and the values are converted to the types specified in the map's `keyJsType`
 * and `valueJsType` property, respectively. It only works wih 1:1 maps (each key has exactly
 * one value).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @returns {Promise.<Array.<Array>>} Returns an array of [key,value] pairs
 */
module.exports.allEntries = async function <K, V> (hash: SHA256Hash): Promise<Array<[K, V]>> {
    let obj: KeyValueMapObj<string, any>;

    try {
        obj = await StorageUnversionedObjects.getObjectAsObjectWithType(hash, 'KeyValueMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (obj.valuesAreArrays) {
        throw new TypeError(`Map ${hash} is a 1:N map, use allArrayValues()`);
    }

    return (obj.item || []).map(
        (o: KeyValueMapItemObj<string, any>): [*, any] => [
            MicrodataToObject.convertJsType(obj.keyJsType, o.key),
            MicrodataToObject.convertJsType(obj.valueJsType, o.value)
        ]
    );
};

/**
 * This function converts the KeyValueMap to a Javascript object and then returns all keys and
 * values. The keys and the values are converted to the types specified in the map's `keyJsType`
 * and `valueJsType` property, respectively. It only works wih 1:N maps (values are arrays).
 * @param {SHA256Hash} hash The hash and filename of the map to be loaded
 * @returns {Promise.<Array.<Array>>} Returns an array of [key,value] pairs
 */
module.exports.allArrayEntries = async function <K, V> (hash: SHA256Hash): Promise<Array<[K, V]>> {
    let obj: KeyValueMapObj<string, any>;

    try {
        obj = await StorageUnversionedObjects.getObjectAsObjectWithType(hash, 'KeyValueMap');
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    if (!obj.valuesAreArrays) {
        throw new TypeError(`Map ${hash} is a 1:1 map, use allValues()`);
    }

    return (obj.item || []).map(
        (o: KeyValueMapItemObj<string, any>): [*, any] => [
            MicrodataToObject.convertJsType(obj.keyJsType, o.key),
            o.value.map((v: string) => MicrodataToObject.convertJsType(obj.valueJsType, v))
        ]
    );
};
