// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNamesAndBinary,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './core-types.js';

/**
 * Options object for Chum importer function
 * {@link module:chum-base.sendAccessibleObjectsEventsRequest|sendAccessibleObjectsEventsRequest}
 * @global
 * @typedef {Object} AccessibleObjectsRequestOptions
 * @property {number} [createdAfter] Numeric millisecond timestamp (since 1/1/1970) to only list
 * accessible objects created later than this
 * @property {boolean} [idObjectsLatestOnly=false] How to treat ID object links: If `true` only the
 * latest version of the linked object is visited, if `false` all versions are visited.
 * @property {boolean} [keepRunning=false] Triggers the sending of update events while the
 * websocket connection and the Chum exchange remain active, informing the Chum importer of any
 * newly created objects that it has access to (may overlap with the initial list of accessible
 * objects depending on millisecond timing - but the Chum importer has double-download prevention)
 * @property {number} maxNotificationDelay When `keepRunning` is true and the full
 * synchronization is over, what should be the maximum delay between new accessible objects
 * being created and notification events sent to us? The remote instance is going to collect all
 * new accessible hashes and only sends them after waiting this amount of milliseconds. If there
 * are a lot of new hashes, exceeding a hard-coded threshold, it sends them right away though.
 * If you require fast notifications about rare new-accessible-object events you can set the
 * delay low (**1 ms is the minimum**), if it is not urgent you can set the delay higher and let
 * the remote exporter accumulate more hashes. The delay does not have to be higher than a few
 * seconds, because it will make less and less of a difference very quickly with increasing values.
 */
export type AccessibleObjectsRequestOptions = {|
    createdAfter?: number,
    idObjectsLatestOnly?: boolean,
    keepRunning?: boolean,
    maxNotificationDelay?: number
|};

/**
 * An array of these objects is the "list" property of AccessibleObjectsEventData, which in this
 * module is detached from the full event data object and handed around.
 * A pair `[SHA256Hash, OneObjectTypeNamesAndBinary]` of object hash and object type stored
 * using an array instead of an object with named properties because the data will be
 * JSON.stringified and sent over a network, and repeating string literals for the property
 * names for every single item wastes space needlessly.
 * @typedef {Array.<SHA256Hash,OneObjectTypeNamesAndBinary>>} HashAndType
 */
export type HashAndType = [SHA256Hash, OneObjectTypeNamesAndBinary];

/**
 * @global
 * @typedef {Object} AccessibleObjectsEventData
 * @property {Array.<HashAndType>} list Array of hash and type string pairs. Type can be any ONE
 * object type name or "BIN" for all other types of files. This type is used by the
 * {@link module:chum-exporter|chum-exporter} to send events about accessible objects to the
 * connected ONE instance's {@link module:chum-importer|chum-importer}. The importer uses the
 * type information to select the right method to request the hash: ONE objects are transferred
 * as microdata strings, everything else (type "BINARY") as a binary stream.
 * @property {number} timestamp When a timestamp is sent it indicates that the hashes of all
 * accessible objects created up to this point in time have been sent. If the importer manages
 * to process all those hashes (obtain them or find that it already has the file) it can use the
 * timestamp as parameter for the next synchronization to tell the remote exporter to only send
 * hashes created after the given time.
 */
export type AccessibleObjectsEventData = {|
    list: Array<HashAndType>,
    // TODO idList: Array<SHA256Hash>,
    timestamp?: number
|};

/**
 * Chum exporter and importer both keep a log of all files sent or received. At the end of a
 * Chum synchronization those lists are written into the Chum object to get a permanent log of
 * what was exchanged. The Chum exporter log of each instance is sent to the respective other
 * instance, so that both sides can have the exact same log, and so that they can compare that
 * what was sent by one instance was successfully imported by the other. There are different
 * entries for different kinds of objects because in the Chum object links to ONE objects will
 * be written as "Reference".
 * @global
 * @typedef {Object} ChumListOfTransfers
 * @property {Array.<UnversionedReferenceObj | VersionedReferenceObj>} objects
 * @property {Array.<SHA256Hash>} hashes
 */
export type ChumListOfTransfers = {|
    objects: Array<UnversionedReferenceObj | VersionedReferenceObj>,
    hashes: Array<SHA256Hash>
|};

/**
 * @type {{
 *   AUTHENTICATE: 1,
 *   ACCESSIBLE_OBJECTS_EVENTS_REQUEST: 2,
 *   ERROR_EVENT: 3,
 *   ACCESSIBLE_OBJECTS_EVENT: 4,
 *   RECIPE: 5,
 *   GET_OBJECT: 6,
 *   GET_BLOB: 8,
 *   ACKNOWLEDGE: 9
 * }}
 */
const MESSAGE_TYPES = {
    // Checks if the com. partner is known and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    AUTHENTICATE: 1,

    // Ask the exporter to send lists of accessible objects as events to the importer
    ACCESSIBLE_OBJECTS_EVENTS_REQUEST: 2,

    // EVENT: Send errors occurring in the exporter outside of requests to the importer of the
    // remote instance
    ERROR_EVENT: 3,

    // EVENT: Chum exporter sends a list of accessible object hashes to the Chum importer one or
    // more times during a Chum exchange
    ACCESSIBLE_OBJECTS_EVENT: 4,

    // Allows the remote instance to request a Recipe object for a ONE object type it has
    // received but for which it does not already have a recipe.
    RECIPE: 5,

    // Get ONE microdata (UTF-8 string) object with hash, path (path needed for the server to check
    // if the access is legit)
    GET_OBJECT: 6,

    // Get BLOB with hash, path (path needed for the server to check if the access is legit)
    GET_BLOB: 8,

    // Acknowledge reception of objects (after they have been saved locally)
    ACKNOWLEDGE: 9
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;
