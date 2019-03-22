// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * This module attaches to the global MessageBus and after start attaches to all events of the types
 * "debug", "log", "alert" and "error". It uses regular `console.log()` statements but adds
 * colorization for each message type. It was made for node.js and browser console environments.
 *
 * Defines a static namespace object. By using this object the destination of the log can easily
 * be changed. It also supports severity levels, and for production COLOR lower level calls to
 * the log function can be stripped from the source COLOR entirely by grepping for severity
 * level keywords. Development may prefer logs to the console while production COLOR would log via
 * XHR calls to a server.
 *
 * Example
 *
 * ```
 * const logger from 'one.core/lib/logger.js');
 * logger.start();
 *
 * // Or more simply
 * require('one.core/lib/logger.js').start();
 * ```
 * @private
 * @module
 */

/* eslint-disable no-console */

import type {AnyObject} from './core-types.js';
import type {MessageBusObj} from './message-bus.js';

import {getInstanceName} from './instance.js';
import {createMessageBus} from './message-bus.js';
import {uniqueArrayFromArray} from './util/function.js';
import {getObjTypeName, isObject, isString} from './util/type-checks.js';

const MessageBus: MessageBusObj = createMessageBus('logger');

const isBrowser = typeof window !== 'undefined' && getObjTypeName(window) === 'Window';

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
    'log': COLOR.FG_GREEN,
    'alert': COLOR.BG_WHITE + COLOR.FG_BLUE,
    'error': COLOR.BOLD_ON + COLOR.BG_RED + COLOR.FG_BLACK
} : {
    'debug': COLOR.FG_YELLOW,
    'log': COLOR.FG_GREEN,
    'alert': COLOR.BG_WHITE + COLOR.FG_BLUE,
    'error': COLOR.BOLD_ON + COLOR.BG_RED + COLOR.FG_BLACK
};

type LogLevels = 'debug' | 'log' | 'alert' | 'error';

const LOG_LEVELS = ['debug', 'log', 'alert', 'error'];

/**
 * @private
 * @typedef {Object} Logger
 * @property {Function} debug - This function is used to write "debug" messages to the console.
 * @property {Function} log - This function is used to write "log" messages to the console.
 * @property {Function} alert - This function is used to write "alert" messages to the console.
 * @property {Function} error - This function is used to write "error" messages to the console.
 */
type Logger = {[LogLevels]: (id: string, txt: string) => void};

/**
 * @private
 * @type {Logger}
 */
const Log: Logger = {};

let printInstanceName: boolean = false;

// Create logging functions with the id of the module that is going to use them
// already pre-filled, and ANSI color codes as well.
LOG_LEVELS.forEach((level: LogLevels): void => {
    Log[level] = (id: string, ...messages: Array<string>): void => {
        const instanceName = getInstanceName() || 'n/a';
        const name = printInstanceName ? '[' + instanceName + '] ' : '';

        isBrowser ?

            console.log(
                `${name}%c ${id} ${level} ${messages.join(' ')}`,
                LEVEL_COLOR[level]
            ) :

            // Use "+" to add the ANSI codes because console.log turns commas into spaces
            console.log(
                ...[name + LEVEL_COLOR[level] + id, level + COLOR.OFF],
                ...messages
            );
    };
});

/**
 * @private
 * @param {string} type
 * @param {string} src
 * @param {Array<*>} messages
 * @returns {undefined}
 */
function log (type: string, src: string, messages: $ReadOnlyArray<mixed>): void {
    // $FlowIssue - Flow fails to understand the includes() type refinement
    const level: LogLevels = LOG_LEVELS.includes(type) ? type : 'debug';

    Log[level](
        src,
        messages
        .map((message: mixed) => {
            // To satisfy Flow, which thinks "messages" be mutated so the "if" check does not
            // extend to within the inner map() function
            const msg = message;

            if (isObject(msg)) {
                // Use "duck typing" because "msg instanceof Error" would fail across execution
                // contexts (frames, windows, node's vm.runInNewContext, etc.)
                if (isString(msg.message) && isString(msg.stack)) {
                    // Make sure to include all guaranteed-to-be-there Error properties on all
                    // platforms, and go through a set to ensure we include them only once
                    return uniqueArrayFromArray([
                        'name',
                        'message',
                        'stack',
                        ...Reflect.ownKeys(msg)
                    ])
                    .map((key: string): mixed => msg[key])
                    .join(' ');
                }

                // A circle-proof JSON.stringify. Details are lost - better than a crash.
                // DETECTS ALL DUPLICATE REFERENCES - not just circles. Actually dealing with
                // loops would take quite a bit more code, not worth it for this logging
                // function.
                const seenObjects: Set<AnyObject> = new Set();

                return JSON.stringify(msg, (_key: string, value: mixed): mixed => {
                    if (isObject(value)) {
                        if (seenObjects.has(value)) {
                            return '[~CIRCLE-OR-DUPLICATE]';
                        }
                        seenObjects.add(value);
                    }

                    return value;
                });
            }

            return msg;
        })
        .join('\n')
    );
}

// ------------------------------------------------------------------------------------
// LOG ANYTHING!
// Attach to _any_ event, send to the desired log-level function.
// ------------------------------------------------------------------------------------

/**
 * This function attaches the log functions for message bus message types "debug", "log",
 * "alert" and "error" to the message bus. The function take an option object parameter.
 * @static
 * @param {Object} options
 * @param {boolean} [options.includeInstanceName=false] - If set to true the console output is
 * going to include the name of the instance
 * @param {boolean} [options.types=['error','alert','log','debug']] - Which message types to
 * subscribe to for logging? If none are provided subscribe to the four default log message types.
 * @returns {undefined} Returns nothing
 */
export function start (
    {
        includeInstanceName = false,
        types = ['error', 'alert', 'log', 'debug']
    }: {
        includeInstanceName?: boolean,
        types?: Array<string>
    } = {}
) {
    printInstanceName = includeInstanceName;

    for (const type: string of types) {
        MessageBus.on(type, (src, ...messages): void => log(type, src, messages));
    }

    MessageBus.send('log', 'Logger started.');
}
