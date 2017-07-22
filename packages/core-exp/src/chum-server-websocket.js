// @flow
'use strict';
import type {PersonObj, SHA256Hash} from './object-recipes';
import * as StorageUnversionedObjects from './storage';
const MessageBus = require('./message-bus.js').create('chum-server-websocket');

/**
 * @module
 * @author Maximilian Wisgickl <wisgicklma@gmail.com>
 * @copyright REFINIO GmbH & Maximilian Wisgickl 2017
 * @license MIT License
 * @version 0.0.1
 */

module.exports.login = async function (personHash: SHA256Hash, personPassword: string): mixed {
    let storedPerson: OneObjectTypes;
    try {
        storedPerson = await StorageUnversionedObjects.getObjectAsObject(personHash);
        if (storedPerson.type !== 'Person') {
            return 'Supplyed personHash didn\'t lead to a person object.';
        }
    } catch (err) {
        if (err.name === 'FileNotFoundError') {
            return 'FileNotFoundError';
        } else {
            MessageBus.send('error', err);
            return JSON.stringify(err);
        }
    }

    if (personPassword === storedPerson.secret) {
        return true;
    }

    return 'unauthorized';
};

module.exports.identityExchange = function (person: PersonObj): PersonObj {/* code*/};

module.exports.listAccessibleObjects = function (personHash: SHA256Hash): [SHA256Hash] {/* code*/};

module.exports.getObject = function (objectHash: SHA256Hash, path: string): OneObjectTypes {/* code*/};

module.exports.done = function (): boolean | string {/* code*/};
