/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import {createError} from '../errors.js';

/**
 * @module
 */

// Platform detection using typeof checks (CSP-safe, no eval/new Function needed).
// typeof on undeclared identifiers is valid JS and returns "undefined" without throwing.

declare const WorkerGlobalScope: Function | undefined;
declare const importScripts: Function | undefined;

export const isWebWorker: boolean =
    typeof WorkerGlobalScope !== 'undefined' &&
    typeof importScripts === 'function' &&
    self instanceof (WorkerGlobalScope as Function);

// isBrowser should be true for both main thread browser AND Web Workers
export const isBrowser: boolean =
    (typeof window !== 'undefined' && typeof window.document !== 'undefined') ||
    isWebWorker;

export const isNode: boolean =
    typeof process === 'object' &&
    typeof process.versions === 'object' &&
    typeof process.versions.node === 'string';

// We're not running in Expo/React Native - this is desktop Electron
export const isExpo: boolean = false;

export const SYSTEM = isNode ? 'nodejs' : 'browser';

// Use globalThis to persist across module re-instantiations (especially in Web Workers with HMR)
declare global {
    var __ONE_CORE_PLATFORM_LOADED__: boolean | undefined;
}

export function setPlatformLoaded(pl: undefined | typeof SYSTEM): void {
    // Web Workers are considered browser platform
    if ((isBrowser && pl !== 'browser') || (isNode && pl !== 'nodejs') || (isWebWorker && pl !== 'browser')) {
        console.error('[PLATFORM] Throwing PL-SPL1 error - invalid platform combination');
        throw createError('PL-SPL1', {SYSTEM, pl});
    }

    globalThis.__ONE_CORE_PLATFORM_LOADED__ = true;
}

export function ensurePlatformLoaded(): void {
    const loaded = globalThis.__ONE_CORE_PLATFORM_LOADED__;
    if (!loaded) {
        console.error('[PLATFORM] Platform not loaded! Throwing PL-CPL1');
        throw createError('PL-CPL1');
    }
}
