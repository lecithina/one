// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

import type {
    OneObjectTypeNames,
    SHA256Hash,
    UnversionedReferenceObj,
    VersionedReferenceObj
} from './object-recipes';

/**
 * Options object for Chum importer function
 * {@link module:chum-base.sendAccessibleObjectsEventsRequest|sendAccessibleObjectsEventsRequest}
 * @global
 * @typedef {Object} AccessibleObjectsRequestOptions
 * @property {number} [since] Numeric millisecond timestamp (since 1/1/1970) to only list
 * accessible objects created later than this
 * @property {boolean} [idObjectsLatestOnly=false] How to treat ID object links: If `true` only the
 * latest version of the linked object is visited, if `false` all versions are visited.
 * @property {boolean} [keepRunning=false] Triggers the sending of update events while the
 * websocket connection and the Chum exchange remain active, informing the Chum importer of any
 * newly created objects that it has access to (may overlap with the initial list of accessible
 * objects depending on millisecond timing - but the Chum importer has double-download prevention)
 */
export type AccessibleObjectsRequestOptions = {|
    since?: number,
    idObjectsLatestOnly?: boolean,
    keepRunning?: boolean
|};

/**
 * An array of these objects is the "list" property of AccessibleObjectsEventData, which in this
 * module is detached from the full event data object and handed around.
 * @typedef {Object} HashAndType
 * @property {SHA256Hash} hash
 * @property {string} type
 */
export type HashAndType = {hash: SHA256Hash, type: OneObjectTypeNames | 'BINARY'};

/**
 * @global
 * @typedef {Object} AccessibleObjectsEventData
 * @property {boolean} done Initially false, turns to true with the last list of accessible
 * hashes that were found through the initial search for accessible objects. When `keepRunning`
 * is `true` for the connection and the exporter keeps watching for objects that become
 * accessible to the logged-in person the flag remains set to `true`, indicating that each batch
 * could be the last one.
 * @property {Array.<HashAndType>} list Array of hash and type string pairs. Type can be any ONE
 * object type name or "BIN" for all other types of files. This type is used by the
 * {@link module:chum-exporter|chum-exporter} to send events about accessible objects to the
 * connected ONE instance's {@link module:chum-importer|chum-importer}. The importer uses the
 * type information to select the right method to request the hash: ONE objects are transferred
 * as microdata strings, everything else (type "BINARY") as a binary stream.
 */
export type AccessibleObjectsEventData = {|
    done: boolean,
    list: Array<HashAndType>
|};

/**
 * Response object for Chum exporter function
 * {@link module:chum-exporter.createAccessibleObjectsEventsRequestFn|createAccessibleObjectsEventsRequestFn}
 *
 * Array of hash/boolean pairs, where each boolean value indicates whether the Chum importer needs
 * the object or not. This only serves to inform the exporter so that it can remove hashes marked
 * "needed:false" from its cache used to grant access when the importer tries to download that
 * particular object (identified by the hash). The actual downloads are performed in independent
 * requests. Hashes marked "needed:true" are kept in the cache created during graph-traversal to
 * find accessible objects and allow the exporter to recognize that the importer has access to that
 * object without having to check access rights (again).
 * @global
 * @typedef {Array.<{hash:SHA256Hash,needed:boolean}>} AccessibleObjectsEventResponse
 */
export type AccessibleObjectsEventResponse = Array<{|
    hash: SHA256Hash,
    needed: boolean
|}>;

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
