/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

/**
 * Options object for Chum importer function
 * {@link chum-base.sendAccessibleObjectsEventsRequest|chum-base.sendAccessibleObjectsEventsRequest}
 * @global
 * @typedef {object} AccessibleObjectsRequestOptions
 * @property {number} [createdAfter] - Numeric millisecond timestamp (since 1/1/1970) to only list
 * accessible objects created later than this
 * @property {boolean} [idObjectsLatestOnly=false] - How to treat ID object links: If `true`
 * only the latest version of the linked object is visited, if `false` all versions are visited.
 * @property {boolean} [keepRunning=false] - Triggers the sending of update events while the
 * websocket connection and the Chum exchange remain active, informing the Chum importer of any
 * newly created objects that it has access to (may overlap with the initial list of accessible
 * objects depending on millisecond timing - but the Chum importer has double-download prevention)
 * @property {number} maxNotificationDelay - When `keepRunning` is true and the full
 * synchronization is over, what should be the maximum delay between new accessible objects
 * being created and notification events sent to us? The remote instance is going to collect all
 * new accessible hashes and only sends them after waiting for this amount of milliseconds. If there
 * are a lot of new hashes, exceeding a hard-coded threshold, it sends them right away though.
 * If you require fast notifications about rare new-accessible-object events you can set the
 * delay low (**1 ms is the minimum**), if it is not urgent you can set the delay higher and let
 * the remote exporter accumulate more hashes. The delay does not have to be higher than a few
 * seconds, because it will make less and less of a difference very quickly with increasing values.
 */
export interface AccessibleObjectsRequestOptions {
    createdAfter?: number;
    idObjectsLatestOnly?: boolean;
    keepRunning?: boolean;
    maxNotificationDelay?: number;
}

/**
 * An array of these objects is the "list" property of AccessibleObjectsEventData.
 * A triplet `[SHA256Hash, HashTypes, SHA256Hash[]]` of object
 * hash, object type and a list of hashes from the resolution of ID links - if the object has
 * any. Those hashes are direct dependencies of the object which the importer could not
 * determine on its own because it has no way to know how ID references resolve into versioned
 * object hashes on the exporter's side. If the object has no ID references the third item is
 * an empty array. If the object is of type CLOB or BLOB it is `null`.
 *
 * The data is stored using an array instead of an object with named properties because the data
 * will be JSON.stringified and sent over a network, and repeating string literals for the property
 * names for every single item wastes space needlessly.
 * @typedef {Array<SHA256Hash,HashTypes,null|SHA256Hash[]>} AccessibleObjectsList
 */
export type AccessibleObjectsList = [
    SHA256Hash<HashTypes>,
    OneObjectTypeNames | 'BLOB' | 'CLOB',
    null | Array<SHA256Hash<HashTypes>>
];

/**
 * @typedef {object} AccessibleObjectsEventData
 * @property {AccessibleObjectsList[]} list - Array of hash and type string pairs. Type can be
 * any ONE object type name or "BIN" for all other types of files. This type is used by the
 * {@link chum-exporter.ts|chum-exporter} to send events about accessible objects to the
 * connected ONE instance's {@link chum-importer.ts|chum-importer}. The importer uses the
 * type information to select the right method to request the hash: ONE objects are transferred
 * as microdata strings, everything else (type "BLOB") as a binary stream.
 * @property {number} timestamp - When a timestamp is sent it indicates that the hashes of all
 * accessible objects created up to this point in time have been sent. A timestamp is only sent
 * if graph iteration completed successfully.
 * If the importer manages to process all those hashes (obtain them or find that it already has
 * the file) it can use the timestamp as parameter for the next synchronization to tell the
 * remote exporter to only send hashes created after the given time.
 */
export interface AccessibleObjectsEventData {
    list: AccessibleObjectsList[];
    timestamp?: number;
}

/**
 * This event is sent when the chum-exporter has iterated through all accessible objects found
 * in the initial full scan. It is mostly useful for non-ending `keepRunning:true` chums,
 * although if the receiving importer's ONE instance still is not done with its own
 * chum-exporter task of sending accessible objects this event still appears before the chum
 * exchange is over. When both sides' chum-exporter sent this event a full-sync chum without
 * `keepRunning:true` will be over.
 * @global
 * @typedef {object} ExporterEventFullSync
 * @property {1} type
 */
export interface ExporterEventFullSync {
    type: 1;
}

/**
 * @global
 * @typedef {object} ExporterEventError
 * @property {2} type
 * @property {string} code
 * @property {string} message
 */
export interface ExporterEventError {
    type: 2;
    code: string;
    message: string;
}

/**
 * The union of all event types that the chum-exporter can send to the chum-importer.
 * @global
 * @typedef {object} ExporterEvent
 */
export type ExporterEvent = ExporterEventFullSync | ExporterEventError;

import type {HashTypes, OneObjectTypeNames} from './recipes';
import type {SHA256Hash} from './util/type-checks';
import {countEnumerableProperties} from './util/type-checks';
import {isObject, isString} from './util/type-checks-basic';

/**
 * The chum-exporter may send event notifications of this type to the chum-importer through the
 * websocket connection.
 * @global
 * @typedef {object} EXPORTER_EVENT_TYPES
 * @property {1} FULL_SYNC
 * @property {2} ERROR
 */
export const EXPORTER_EVENT_TYPES = {
    FULL_SYNC: 1,
    ERROR: 2
} as const;

/**
 * Runtime type check function for {@link EXPORTER_EVENT_TYPES} chum-exporter event message
 * objects. Anything received over the network needs to be fully type-checked.
 * @static
 * @param {*} thing
 * @returns {boolean} Returns `true`if thing is an {@link ExporterEvent} object, `false` otherwise
 */
export function isExporterEventObj(thing: unknown): thing is ExporterEvent {
    if (!isObject(thing)) {
        return false;
    }

    switch (thing.type) {
        case 1:
            return countEnumerableProperties(thing) === 1;
        case 2:
            return (
                countEnumerableProperties(thing) === 3 &&
                isString(thing.code) &&
                isString(thing.message)
            );
        default:
            return false;
    }
}

/**
 * @static
 * @type {object}
 * @property {2} ACCESSIBLE_OBJECTS_EVENTS_REQUEST - 2
 * @property {2} EXPORTER_EVENT - 3
 * @property {4} ACCESSIBLE_OBJECTS_EVENT - 4
 * @property {5} RECIPE - 5
 * @property {6} GET_OBJECT - 6
 * @property {7} GET_BLOB - 7
 * @property {8} ACKNOWLEDGE - 8
 */
export const MESSAGE_TYPES = {
    // Ask the exporter to send lists of accessible objects as events to the importer
    // EXPORTER handles this event
    ACCESSIBLE_OBJECTS_EVENTS_REQUEST: 2,

    // The exporter uses this message type to send event notifications to the importer. An
    // example is the event telling the importer the initial "full sync" is finished in a
    // keepRunning:true chum.
    // IMPORTER handles this event
    EXPORTER_EVENT: 3,

    // EVENT: Chum exporter sends a list of accessible object hashes to the Chum importer one or
    // more times during a Chum exchange
    // IMPORTER handles this event
    ACCESSIBLE_OBJECTS_EVENT: 4,

    // Allows the remote instance to request a Recipe object for a ONE object type it has
    // received but for which it does not already have a recipe.
    // EXPORTER handles this event
    RECIPE: 5,

    // Get ONE microdata (UTF-8 string) object with hash, path (path needed for the server to check
    // if the access is legit)
    // EXPORTER handles this event
    GET_OBJECT: 6,

    // Get BLOB with hash, path (path needed for the server to check if the access is legit)
    // EXPORTER handles this event
    GET_BLOB: 7,

    // Acknowledge reception of objects (after they have been saved locally)
    // EXPORTER handles this event
    ACKNOWLEDGE: 8,

    // Get ONE microdata (UTF-8 string) for metadata object of a crdt object.
    // EXPORTER handles this event
    GET_CRDT_META_OBJECT: 9
} as const;
