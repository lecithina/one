'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

/**
 * These constants are used in {@link system/storage-base.ts|`system/storage-base`}
 * to provide easy runtime platform
 * detection without code. Import `platform` from `system/storage-base.js`, it will be one of
 * these constants. The actual strings may change, but if you use this enum they keys will
 * remain constant. The enum also helps to avoid duplicating string constants across different
 * code modules. A type checker can check the enum keys used here, but not string constants.
 * @static
 * @type {Object}
 * @property {'node'} NODE_JS
 * @property {'low'} LOW_JS
 * @property {'moddable'} MODDABLE
 * @property {'rn'} REACT_NATIVE
 * @property {'browser'} BROWSER
 */
export const PLATFORMS = {
    NODE_JS: 'node',
    LOW_JS: 'low',
    MODDABLE: 'moddable',
    REACT_NATIVE: 'rn',
    BROWSER: 'browser'
} as const;
