/**
 * mcp.core/local-browser - Platform-agnostic local MCP for browser environments
 *
 * Works in:
 * - Web browsers (main thread + workers)
 * - Android WebView
 * - iOS WKWebView
 * - React Native (with appropriate polyfills)
 *
 * Provides:
 * - Tool definitions in Granite/OpenAI format
 * - Tool executor interface (for main thread)
 * - No Node.js dependencies
 */

export * from './tool-format.js';
export * from './local-executor.js';
export type * from './types.js';
