// @flow
'use strict';

import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {AccessibleObjectsEventData} from './chum-base';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

const ChumBase = require('./chum-base.js');
// const CryptoHelpers = require('./system/crypto-helpers.js');
// const MessageBus = require('./message-bus.js').create('chum-exporter');
// const ObjectRecipes = require('./object-recipes.js');
// const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
// const StorageVersionedObjects = require('./storage-versioned-objects.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * <b>NOTE</b> the different communication direction for these EVENTS: Chum exporter => Chum
 * importer
 * @param {WebsocketPromisifierAPI} WebsocketObj
 * @param {AccessibleObjectsEventData} accessibleObjects
 * @returns {Promise.<undefined>}
 */
const sendAccessibleObjectsEvent = async function (
    WebsocketObj: WebsocketPromisifierAPI,
    accessibleObjects: AccessibleObjectsEventData
): Promise<void> {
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

    // It may seem excessive to check "nothing", but if we get something else this is worth
    // reporting - there should not be any value.
    if (response !== undefined) {
        throw new TypeError('Expected undefined, got ' + JSON.stringify(response));
    }
};
