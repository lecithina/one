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

/**
 * @type {{AUTHENTICATE: 1, LIST_ACCESSIBLE_OBJECTS: 2, GET_OBJECT: 3, DONE: 4}}
 */
const MESSAGE_TYPES = {
    // Checks if the com. partner is known and if the passwords match. Returns true or error as
    // string. Error example: password doesn't match, person not found.
    AUTHENTICATE: 1,

    // Returns the list of directly accessible objects
    LIST_ACCESSIBLE_OBJECTS: 2,

    // Get object with hash, path (path needed for the server to check if the access is legit)
    GET_OBJECT: 3,

    // Signal the partner that there won't be any more requests from this side, and send the
    // list of objects successfully transferred to us
    DONE: 4
};

module.exports.MESSAGE_TYPES = MESSAGE_TYPES;
