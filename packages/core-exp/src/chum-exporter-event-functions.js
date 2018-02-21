// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {AccessibleObjectsEventData} from './chum-base';
import type {WebsocketPromisifierAPI} from './websocket-promisifier';

/**
 * @typedef {Object} ExporterEventFunctions
 * @property {function(AccessibleObjectsEventData):Promise.<undefined>} sendAccessibleObjectsEvent
 */
export type ExporterEventFunctions = {|
    sendAccessibleObjectsEvent: (AccessibleObjectsEventData) => Promise<void>
|};

const MESSAGE_TYPES = require('./chum-base.js').MESSAGE_TYPES;

/**
 * @param {WebsocketPromisifierAPI} WebsocketObj An API object created by
 * {@link module:websocket-promisifier|websocket-promisifier}
 * @returns {ExporterEventFunctions} Returns an object with functions bound to a websocket
 * connection, which can be used to send events from a Chum exporter of one instance to a Chum
 * importer of another instance
 */
module.exports.createEventFunctions = function (
    WebsocketObj: WebsocketPromisifierAPI
): ExporterEventFunctions {

    /**
     * @param {AccessibleObjectsEventData} accessibleObjects
     * @returns {Promise.<undefined>}
     */
    const sendAccessibleObjectsEvent = async function (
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

    return {
        sendAccessibleObjectsEvent
    };
};
