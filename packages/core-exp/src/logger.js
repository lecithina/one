// @flow
'use strict';

/* eslint-disable no-console */

/**
 * This module attaches to the global MessageBus and after start attaches to all events of the types
 * "debug", "info", "alert" and "error". It uses regular `console.log()` statements but adds
 * colorization for each message type. It was made for node.js and browser console environments.
 *
 * Defines a static namespace object. By using this object the destination of the log can easily
 * be changed. It also supports severity levels, and for production COLOR lower level calls to
 * the log function can be stripped from the source COLOR entirely by grepping for severity
 * level keywords. Development may prefer logs to the console while production COLOR would log via
 * XHR calls to a server.
 *
 * @example
 * const logger = require('One/lib/logger.js');
 * logger.start();
 *
 * // Or more simply
 * require('One/lib/logger.js').start();
 *
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @typedef {Object} Logger
 * @property {Function} debug This function is used to write "debug" messages to the console.
 * @property {Function} info This function is used to write "info" messages to the console.
 * @property {Function} alert This function is used to write "alert" messages to the console.
 * @property {Function} error This function is used to write "error" messages to the console.
 */


const MessageBus = require('./message-bus.js').create('logger');

const isBrowser = typeof window !== 'undefined' && {}.toString.call(window) === '[object Window]';

// ANSI terminal codes to turn on certain font effects
const COLOR = isBrowser ? {
    OFF: '',
    BOLD_ON: 'font-weight: bold;',
    BOLD_OFF: 'font-weight: normal;',
    INVERSE_ON: '',
    FG_BLACK: 'color: black;',
    FG_RED: 'color: red;',
    FG_GREEN: 'color: green;',
    FG_YELLOW: 'color: yellow;',
    FG_BLUE: 'color: blue;',
    FG_MAGENTA: 'color: magenta;',
    FG_CYAN: 'color: cyan;',
    FG_WHITE: 'color: white;',
    BG_BLACK: 'background-color: black;',
    BG_RED: 'background-color: red;',
    BG_GREEN: 'background-color: green;',
    BG_YELLOW: 'background-color: yellow;',
    BG_BLUE: 'background-color: blue;',
    BG_MAGENTA: 'background-color: magenta;',
    BG_CYAN: 'background-color: cyan;',
    BG_WHITE: 'background-color: white;'
} : {
    OFF: '\x1b[0m',
    BOLD_ON: '\x1b[1m',
    BOLD_OFF: '\x1b[22m',
    INVERSE_ON: '\x1b[7m',
    FG_BLACK: '\x1b[30m',
    FG_RED: '\x1b[31m',
    FG_GREEN: '\x1b[32m',
    FG_YELLOW: '\x1b[33m',
    FG_BLUE: '\x1b[34m',
    FG_MAGENTA: '\x1b[35m',
    FG_CYAN: '\x1b[36m',
    FG_WHITE: '\x1b[37m',
    BG_BLACK: '',
    BG_RED: '\x1b[41m',
    BG_GREEN: '\x1b[42m',
    BG_YELLOW: '\x1b[43m',
    BG_BLUE: '\x1b[44m',
    BG_MAGENTA: '\x1b[45m',
    BG_CYAN: '\x1b[46m',
    BG_WHITE: '\x1b[47m'
};

// Assign ANSI effect codes to log levels
const LEVEL_COLOR = isBrowser ? {
    'debug': COLOR.FG_YELLOW + COLOR.BG_BLACK,
    'info': COLOR.FG_GREEN,
    'alert': COLOR.BG_WHITE + COLOR.FG_BLUE,
    'error': COLOR.BOLD_ON + COLOR.BG_RED + COLOR.FG_BLACK
} : {
    'debug': COLOR.FG_YELLOW,
    'info': COLOR.FG_GREEN,
    'alert': COLOR.BG_WHITE + COLOR.FG_BLUE,
    'error': COLOR.BOLD_ON + COLOR.BG_RED + COLOR.FG_BLACK
};

type LogLevels = 'debug' | 'info' | 'alert' | 'error';

/**
 * @private
 * @type {Logger}
 */
const Log: {[LogLevels]: (id: string, txt: string) => void} = Object.create(null);

// Create logging functions with the id of the module that is going to use them
// already pre-filled, and ANSI color codes as well.
['debug', 'info', 'alert', 'error']
.forEach((level: LogLevels): void => {
    Log[level] = (id: string, ...messages: string[]): void => {
        // Use "+" to add the ANSI codes because when using commas the control sequences will
        // get a space character.
        isBrowser ?
            console.log(`%c ${id} ${level} ${messages.join(' ')}`, LEVEL_COLOR[level]) :
            console.log(...[LEVEL_COLOR[level] + id, level + COLOR.OFF].concat(...messages));
    };
});

/**
 * @private
 * @param {string} level
 * @param {(Object|Array|string)} msg
 * @param {string} src
 * @returns {undefined}
 */
const log = function (level: LogLevels, msg: mixed, src: string): void {
    if (Array.isArray(msg) && msg.length > 0 && typeof msg[0] === 'string') {
        Log[level](src, msg.join('\n'));
    } else if (typeof msg === 'object' && msg !== null) {
        Log[level](src, JSON.stringify(msg, null, 4));
    } else {
        Log[level](src, String(msg));
    }
};

// ------------------------------------------------------------------------------------
// LOG ANYTHING!
// Attach to _any_ event, send to the desired log-level function.
// ------------------------------------------------------------------------------------

module.exports.start = function () {
    MessageBus.on('debug', (msg, src): void => log('debug', msg, src));
    MessageBus.on('log', (msg, src): void => log('info', msg, src));
    MessageBus.on('alert', (msg, src): void => log('alert', msg, src));

    MessageBus.on('error', (msg, src): void => {
        if (msg instanceof Error) {
            Log.error(src, ...Reflect.ownKeys(msg).map((key: string) => msg[key]));
        } else {
            Log.error(src, msg);
        }
    });

    log('info', 'Logger started.', 'logger');
};
