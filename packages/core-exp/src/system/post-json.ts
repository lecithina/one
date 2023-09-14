/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2023
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

/**
 * @module
 */

import {SYSTEM} from './platform.js';

type PJBrowser = typeof import('./browser/post-json.js');
type PJNode = typeof import('./nodejs/post-json.js');

// No catch() - let it fail and crash
const LoadP: Promise<PJNode | PJBrowser> = import(`./${SYSTEM}/post-json.js`);

/**
 * Post a JSON string to a remote location via HTTPRequest (POST)
 * @param {string} url - A URL to a remote location. If relative, it is relative to the loaded
 * app if this is called from a browser.
 * @param {string} jsonContent - Already stringified JSON
 * @returns {Promise<void>}
 */
export function postJson(url: string, jsonContent: string): Promise<void> {
    return LoadP.then(exports => exports.postJson(url, jsonContent));
}
