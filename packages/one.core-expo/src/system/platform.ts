/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import {createError} from '@refinio/one.core/lib/errors.js';

/**
 * @module
 */

// Detect the actual runtime environment
declare const window: any;
declare const self: any;

export const isBrowser: boolean = typeof window !== 'undefined' && typeof window.document !== 'undefined';

export const isWebWorker: boolean = typeof self !== 'undefined' && typeof self.importScripts === 'function';

export const isNode: boolean = typeof process !== 'undefined' && process.versions != null && process.versions.node != null;

export const isExpo: boolean = typeof global !== 'undefined' && (global as any).__expo !== undefined;

/**
 * Valid platform types for the system
 */
export type PlatformType = 'nodejs' | 'browser' | 'expo';

// Detect the actual platform
export const SYSTEM: PlatformType = isNode ? 'nodejs' : (isExpo ? 'expo' : 'browser');

// Use globalThis to persist across module re-instantiations (for HMR compatibility)
// This MUST match one.core's platform.ts so ensurePlatformLoaded() works
declare global {
    var __ONE_CORE_PLATFORM_LOADED__: boolean | undefined;
}

let currentPlatform: PlatformType | undefined;

/**
 * Sets the current platform as loaded
 * @param platform The platform that was loaded
 */
export function setPlatformLoaded(platformType: PlatformType): void {
    // Idempotent: allow re-loading the same platform (hot reload compatibility)
    if (currentPlatform !== undefined) {
        if (currentPlatform === platformType) {
            // Same platform being loaded again - this is fine (hot reload)
            return;
        }
        throw createError('PL-CPL2', { message: 'Platform already loaded' });
    }

    currentPlatform = platformType;
    // Set the global flag that one.core's ensurePlatformLoaded() checks
    globalThis.__ONE_CORE_PLATFORM_LOADED__ = true;
}

/**
 * Gets the current platform
 * @returns The current platform or undefined if not loaded
 */
export function getPlatform(): PlatformType | undefined {
    return currentPlatform;
}

export function ensurePlatformLoaded(): void {
    if (!globalThis.__ONE_CORE_PLATFORM_LOADED__) {
        throw createError('PL-CPL1', { message: 'Platform modules have not been loaded yet' });
    }
}
