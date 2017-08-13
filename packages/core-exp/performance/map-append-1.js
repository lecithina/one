/* eslint-disable */
'use strict';

const StorageBase = require('../lib/nodejs/storage-base.js');
const StorageRawFiles = require('../lib/nodejs/storage-streams.js');
const StorageUnversionedObjects = require('../lib/storage-unversioned-objects.js');
const StorageBaseCommon = require('../lib/storage-base-common.js');
const PromiseHelpers = require('../lib/promise-helpers.js');

const innerAppendWithChecks = async function (
    hash, key, value, {
        checkForDuplicates = true,
        skipIfValueExistsAsAny = false,
        skipIfValueExistsAsLatest = false
    } = {}
) {
    let microdata;

    try {
        microdata = await StorageBase.readUTF8TextFile(hash);
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    const CONTENT_START = 380;

    const keyString = '<span itemprop="key">' + key + '</span>';
    const valueString = '<span itemprop="value">' + value + '</span>';

    const newEntry =
        '<span itemprop="item" itemscope itemtype="http://gecko.io/KeyValueMapItem">' +
        keyString + valueString +
        '</span>\n';

    if (checkForDuplicates) {
        const keyFoundAtPosition = microdata.indexOf(keyString, CONTENT_START);

        if (keyFoundAtPosition > 0 && microdata.startsWith(valueString, keyFoundAtPosition)) {
            return {
                objHash: hash,
                status: StorageBaseCommon.CREATION_STATUS.EXISTS
            };
        } else {
            throw new Error(
                `1:1 Map ${hash} has a different value than ${value} for key ${key}`
            );
        }
    }

    if (skipIfValueExistsAsAny) {
        const valueFoundAtPosition = microdata.indexOf(valueString, CONTENT_START);

        if (valueFoundAtPosition > 0) {
            return {
                objHash: hash,
                status: StorageBaseCommon.CREATION_STATUS.EXISTS
            };
        }
    }

    if (skipIfValueExistsAsLatest) {
        if (microdata.endsWith(valueString + '</span></span>')) {
            return {
                objHash: hash,
                status: StorageBaseCommon.CREATION_STATUS.EXISTS
            };
        }
    }

    await StorageBase.writeUTF8TextFile(
        microdata.slice(0, -7) + newEntry + '</span>',
        hash,
        {force: true}
    );

    return {
        objHash: hash,
        status: StorageBaseCommon.CREATION_STATUS.APPENDED
    };
};

module.exports.appendWithChecks = function (hash, key, value, options) {
    return PromiseHelpers.serializeWithType(
        'Storage.write ' + hash,
        () => innerAppendWithChecks(hash, key, value, options)
    );
};
