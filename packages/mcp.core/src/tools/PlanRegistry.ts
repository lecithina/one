/**
 * Plan Registry for MCP
 *
 * Re-exports from canonical location in @refinio/api/registry
 * All plan registration should use the global singleton from refinio.api
 */

// Re-export everything from canonical location
export {
  PlanRegistry,
  createPlanRegistry,
  getGlobalPlanRegistry,
  planRegistry,
  resetGlobalPlanRegistry
} from '@refinio/api/registry';

export type {
  Plan,
  PlanMetadata,
  ExecutionResult,
  PlanTransaction,
  ToolDefinition,
  ToolParam,
  PlanInfo,
  MethodMetadata,
  ParameterMetadata
} from '@refinio/api/registry';

// Type alias (PlanMethod = MethodMetadata)
export type { MethodMetadata as PlanMethod } from '@refinio/api/registry';
