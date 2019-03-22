// @flow
'use strict';

/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @private
 * @module
 */

import {PLATFORMS} from '../platforms.js';
import {getObjTypeName} from '../util/type-checks.js';

/**
 * Platform-specific string constant, here: platforms:PLATFORMS.REACT_NATIVE
 * @static
 * @type {string}
 */
export const platform = PLATFORMS.REACT_NATIVE;

// React Native issue: https://github.com/facebook/react-native/issues/19594

if (getObjTypeName(new Map()) !== 'Map') {
    Object.defineProperty(
        Map.prototype,
        Symbol.toStringTag,
        {
            writable: false,
            enumerable: false,
            configurable: true,
            value: 'Map'
        }
    );
}

if (getObjTypeName(new Set()) !== 'Set') {
    Object.defineProperty(
        Set.prototype,
        Symbol.toStringTag,
        {
            writable: false,
            enumerable: false,
            configurable: true,
            value: 'Set'
        }
    );
}
