// @flow
'use strict';

/**
 * This module contains the function to initialize a ONE application instance.
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {InstanceObj, OneObjectTypes, PersonObj, SHA256Hash} from './object-recipes';

const MessageBus = require('./message-bus.js').create('instance');
const StorageBase = require('./system/storage-base.js');
const StorageBaseCommon = require('./storage-base-common.js');
const StoragePlan = require('./storage-plan.js');
const ObjectHelpers = require('./object-helpers.js');

/**
 * Load the map files used by the app. If bootstrapping fails because the bootstrap objects
 * don't exist they are silently created.
 *
 * Required files - created if they don't exist, 8 in total:
 *
 * - Person object (instance owner) incl. Object map and Plan (4)
 * - Instance object, incl. Object map and Plan (4)
 *
 * @param {Object} options An object with options properties
 * @property {string} options.email The email address of the user owning this ONE application
 * instance
 * @property {string} options.instanceName A name given to the instance by the user
 * @property {string} [options.directory] For filesystem based storage (node.js) the directory
 * where this ONE instances can store and read its objects. On browsers the name of the IndexedDB
 * database, if this is not set a default of "OneDB" is used. This option is unused on mobile
 * (react-native).
 * @property {boolean} [createDirectoryIfMissing] Only if this is explicitly set to `true` is
 * the storage directory going to be created if it is missing, otherwise an error is thrown
 * about a "missing file or directory"
 * @returns {Promise.<InstanceObj>} Returns the Instance object
 */
module.exports.init = async function (
    options: {
        email: string,
        instanceName: string,
        directory?: string,
        createDirectoryIfMissing?: boolean
    }
): Promise<InstanceObj> {
    MessageBus.send('log', `Initializing ${options.instanceName}`);

    // Used as ID-object to find or reference an existing Person object - or, if none exists,
    // the same object is used to create a minimal Person object.
    const ownerObj: PersonObj = {
        type: 'Person',
        email: options.email
    };

    // The hash of the ID object for the given user is needed for the Instance ID object (see
    // object-recipes.js for what data is needed for a given ONE object).
    const ownerIdHash: SHA256Hash = ObjectHelpers.calculateIdHashOfObj(ownerObj);

    // Used as ID-object to find or reference an existing Instance object - or, if none exists,
    // the same object is used to create a minimal Instance object.
    const instanceObj: InstanceObj = {
        type: 'Instance',
        ownerId: {
            type: 'Reference',
            id: ownerIdHash
        },
        name: options.instanceName
    };

    let objects: Array<OneObjectTypes>;

    try {
        await StorageBase.init(options.directory, options.createDirectoryIfMissing);

        // NOTE: If those objects already exist nothing will be written.
        objects = await StoragePlan.createManyObjects(
            {
                module: 'lib/identity',
                versionMapPolicy: {'*': StorageBaseCommon.VERSION_UPDATES.NONE}
            },
            ownerObj,
            instanceObj
        );
    } catch (err) {
        // A method to get a full stack trace from async. function calls
        err.stack += (new Error()).stack;
        throw err;
    }

    // TODO load object recipes for this instance from storage

    MessageBus.send('storage-ready');

    return objects[1].obj;
};
