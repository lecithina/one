/**
 * mcp.core - Model Context Protocol integration for LAMA
 *
 * Submodules:
 * - @refinio/mcp.core/local - Node.js only, local MCP execution
 * - @refinio/mcp.core/remote - All platforms, remote MCP via chat
 * - @refinio/mcp.core/router - Unified plan router with policy engine
 * - @refinio/mcp.core/policy - Policy engine with Supply/Demand pattern
 * - @refinio/mcp.core/audit - Audit logging
 *
 * Common exports available from main entry point.
 */

// Common exports (platform-agnostic)
export * from './interface/index.js';
export * from './tools/index.js';
export * from './recipes/index.js';
// Note: types/mcp-types.js exports are already covered by interface/index.js

// Re-export remote types (platform-agnostic)
export * from './remote/types.js';

// Note: local/ exports require Node.js - import directly:
// import { MCPManager, MCPLocalServer } from '@refinio/mcp.core/local';

// Note: router/, policy/, audit/ exports - import directly:
// import { PlanRouter, IPCAdapter } from '@refinio/mcp.core/router';
// import { PolicyEngine } from '@refinio/mcp.core/policy';
// import { AuditLogger } from '@refinio/mcp.core/audit';

// Browser-compatible local MCP (platform-agnostic)
// Works on: web, Android, iOS
// import { LocalToolExecutor, getDefaultLocalToolsGraniteFormat } from '@refinio/mcp.core/local-browser';
export * from './local-browser/index.js';
