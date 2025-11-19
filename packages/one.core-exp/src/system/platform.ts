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

/* eslint-disable @typescript-eslint/no-implied-eval */

// "new Function" is used to work around TypeScript errors for all the unknown symbols

export const isWebWorker: boolean = new Function(
    'return typeof WorkerGlobalScope !== "undefined" && ' +
        'typeof importScripts === "function" && ' +
        'self instanceof WorkerGlobalScope;'
)();

// isBrowser should be true for both main thread browser AND Web Workers
export const isBrowser: boolean = new Function(
    'return (typeof window !== "undefined" && typeof window.document !== "undefined") || ' +
        '(typeof WorkerGlobalScope !== "undefined" && ' +
        'typeof importScripts === "function" && ' +
        'self instanceof WorkerGlobalScope);'
)();

export const isNode: boolean = new Function(
    'return typeof process === "object" && ' +
        'typeof process.versions === "object" && ' +
        'typeof process.versions.node === "string";'
)();

// We're not running in Expo/React Native - this is desktop Electron
export const isExpo: boolean = false;

export const SYSTEM = isNode ? 'nodejs' : 'browser';

// Use globalThis to persist across module re-instantiations (especially in Web Workers with HMR)
declare global {
    var __ONE_CORE_PLATFORM_LOADED__: boolean | undefined;
}

export function setPlatformLoaded(pl: undefined | typeof SYSTEM): void {
    console.log('[PLATFORM] setPlatformLoaded called with:', pl, 'isBrowser:', isBrowser, 'isWebWorker:', isWebWorker, 'isNode:', isNode);

    // Web Workers are considered browser platform
    if ((isBrowser && pl !== 'browser') || (isNode && pl !== 'nodejs') || (isWebWorker && pl !== 'browser')) {
        console.error('[PLATFORM] Throwing PL-SPL1 error - invalid platform combination');
        throw createError('PL-SPL1', {SYSTEM, pl});
    }

    globalThis.__ONE_CORE_PLATFORM_LOADED__ = true;
    console.log('[PLATFORM] Platform flag set to true on globalThis');
}

export function ensurePlatformLoaded(): void {
    const loaded = globalThis.__ONE_CORE_PLATFORM_LOADED__;
    if (!loaded) {
        console.error('[PLATFORM] Platform not loaded! Throwing PL-CPL1');
        throw createError('PL-CPL1');
    }
}
