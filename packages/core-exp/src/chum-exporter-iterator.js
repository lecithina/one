// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license MIT License
 * @version 0.0.1
 */

import type {WebsocketPromisifierAPI} from './websocket-promisifier';
import type {AccessibleObjectsEventData} from './chum-base';
import type {OneObjectTypes, SHA256Hash} from './object-recipes';
import type {LinkedObjectsList} from './object-helpers';

const ChumBase = require('./chum-base.js');
// const CryptoHelpers = require('./system/crypto-helpers.js');
const MessageBus = require('./message-bus.js').create('chum-exporter-iterator');
// const ObjectRecipes = require('./object-recipes.js');
const ObjectGraphIterator = require('./object-graph-iterator.js');
const StorageAccess = require('./storage-access.js');
// const StorageUnversionedObjects = require('./storage-unversioned-objects.js');
// const StorageVersionedObjects = require('./storage-versioned-objects.js');

const MESSAGE_TYPES = ChumBase.MESSAGE_TYPES;

/**
 * <b>NOTE</b> the different communication direction for these EVENTS: Chum exporter => Chum
 * importer
 * @private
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

/**
 * Decoupled function run through `setTimeout`  by the event handler for
 * ACCESSIBLE_OBJECTS_EVENTS_REQUEST requests from the remote instance.
 * @param {SHA256Hash} personIdUsedByRemote
 * @param {function(Error)} onError Since the function is not allowed to return an error (exception
 * or rejected promise) errors are sent elsewhere via this bound callback
 * @returns {function(number,boolean):Promise<void>}
 */
module.exports.createFindAccessibleObjects = (
    personIdUsedByRemote: SHA256Hash,
    onError: (Error) => void
) => async (
    since: number,
    idObjectsLatestOnly: boolean
): Promise<void> => {
    try {
        // Map of Access object hashes and their respective creation timestamp. The timestamps are
        // used to find the timestamp that after synchronization has finished is going to indicate
        // the cutoff timestamp for future synchronizations because we already exchanged everything
        // created before the given date-time
        const accessible: Map<SHA256Hash, number> = await StorageAccess.findAccessibleAccessObjHashes(
            personIdUsedByRemote,
            since
        );

        accessible.forEach((timestamp: number, hash: SHA256Hash) => ObjectGraphIterator.iterate(
            hash,
            async (obj: OneObjectTypes, links: LinkedObjectsList) => {
                // TODO
                // PromiseHelpers.serializeWithType('Storage.read', ...);
            },
            {
                topDown: false,
                idObjectsLatestOnly
            }
        ));
    } catch (err) {
        err.stack += (new Error()).stack;
        MessageBus.send('error', err);
        onError(err);
    }
};
