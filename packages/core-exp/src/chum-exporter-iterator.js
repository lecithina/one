// @flow
'use strict';

import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {AccessibleObjectsEventData, AccessibleObjectsEventResponse} from './chum-base';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

const ChumBase = require('./chum-base.js');
const CryptoHelpers = require('./system/crypto-helpers.js');
// const MessageBus = require('./message-bus.js').create('chum-exporter');
const ObjectRecipes = require('./object-recipes.js');
const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
const StorageVersionedObjects = require('./storage-versioned-objects.js');
const TypeChecks = require('./type-checks.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

// Without this assignment Flow does not recognize that isHash() delivers a type refinement.
const isHash = TypeChecks.isHash;
const isObject = TypeChecks.isObject;

/**
 * @private
 * @param {*} data Network data
 * @returns {AccessibleObjectsEventResponse} Returns the data but now with Flow type
 * "AccessibleObjectsEventResponse" and after ensuring the data has the correct structure
 */
const ensureAccessibleObjectsEventResponse = (data: mixed): AccessibleObjectsEventResponse => {
    if (
        Array.isArray(data) &&
        data.every(item =>
            isObject(item) &&
            Object.keys(item).length === 2 &&
            isHash(item.hash) &&
            typeof item.needed === 'boolean')
    ) {
        // Flow type cast: type has been checked (Flow does not recognize this)
        return ((data: any): AccessibleObjectsEventResponse);
    } else {
        throw new TypeError(
            'Expected AccessibleObjectsEventResponse, got ' + JSON.stringify(data)
        );
    }
};

/**
 * <b>NOTE</b> the different communication direction for these EVENTS: Chum exporter => Chum
 * importer
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {AccessibleObjectsEventData} accessibleObjects
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const sendAccessibleObjectsEvent = async function (
    WebsocketObj: WebsocketPromisifierAPI,
    accessibleObjects: AccessibleObjectsEventData
): Promise<AccessibleObjectsEventResponse> {
    let response: mixed;

    try {
        response = await WebsocketObj.send(
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
            accessibleObjects
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    return ensureAccessibleObjectsEventResponse(response);
};
