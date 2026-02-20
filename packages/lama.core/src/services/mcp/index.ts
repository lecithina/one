/**
 * MCP Module for lama.core
 *
 * Re-exports from @refinio/mcp.core for backward compatibility.
 * All MCP functionality is now consolidated in @refinio/mcp.core.
 *
 * For new code, import directly from @refinio/mcp.core:
 * - Tool definitions: import { allTools } from '@refinio/mcp.core'
 * - Tool interface: import { MCPToolInterface } from '@refinio/mcp.core'
 * - Adapters: import { MCPLocalAdapter } from '@refinio/mcp.core/router'
 */

// Re-export everything from @refinio/mcp.core interface
export * from '@refinio/mcp.core';
