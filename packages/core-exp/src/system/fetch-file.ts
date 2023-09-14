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

type FfBrowser = typeof import('./browser/fetch-file.js');
type FfNode = typeof import('./nodejs/fetch-file.js');

// No catch() - let it fail and crash
const LoadP: Promise<FfNode | FfBrowser> = import(`./${SYSTEM}/fetch-file.js`);

/**
 * Fetch a file from remote location via HTTPRequest (GET)
 * @param {string} url - A URL to a remote location. If relative, it is relative to the loaded
 * app if this is called from a browser.
 * @returns {Promise<string>}
 */
export function fetchFile(url: string): Promise<string> {
    return LoadP.then(exports => exports.fetchFile(url));
}
