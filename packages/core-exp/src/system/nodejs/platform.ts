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

import {PLATFORMS} from '../../platforms.js';

/**
 * Platform-specific string constant, here: platforms:PLATFORMS.NODE_JS
 * @static
 * @type {string}
 */
export const platform: string = PLATFORMS.NODE_JS;

// Type is "string" instead of the actual constant so that comparisons against "platform" don't
// cause Typescript errors of the "comparison is always false/true" kind.
