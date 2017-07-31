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

const MESSAGE_TYPES = {
    // Checks if the com. partner is know and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    LOGIN: 1,

    // Send your personObj and receive com. partner personObj.
    IDENTITY_EXCHANGE: 2,

    // Returns the root "access" objects
    LIST_ACCESSIBLE_OBJECTS: 3,

    // Get object with hash, path (path needed for the server to check if the access is legit.
    GET_OBJECT: 4,

    // Signal the partner that there won't be any more request form this side.
    DONE: 5
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;
