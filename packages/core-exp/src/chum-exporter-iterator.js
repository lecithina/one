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

/**
 * <b>NOTE</b> the different communication direction for these EVENTS: Chum exporter => Chum
 * importer
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {AccessibleObjectsEventData} lists Two lists of hashes of accessible objects, for ONE
 * objects and for BLOBs
 * @returns {Promise.<AccessibleObjectsEventResponse>}
 */
const sendAccessibleObjectsEvent = async function (
    WebsocketObj: WebsocketPromisifierAPI,
    lists: AccessibleObjectsEventData
): Promise<AccessibleObjectsEventResponse> {
    let response: mixed;

    try {
        response = await WebsocketObj.send(
            MESSAGE_TYPES.ACCESSIBLE_OBJECTS_EVENT,
            lists
        );
    } catch (err) {
        err.stack += (new Error()).stack;
        throw err;
    }

    if (
        Array.isArray(response) &&
        response.every(item =>
            typeof item === 'object' && item !== null &&
            Object.keys(item).length === 2 &&
            isHash(item.hash) &&
            typeof item.needed === 'boolean')
    ) {
        // Flow type cast: type has been checked (Flow does not recognize this)
        return ((response: any): AccessibleObjectsEventResponse);
    } else {
        throw new TypeError(
            'Expected AccessibleObjectsEventResponse, got ' + JSON.stringify(response)
        );
    }
};


