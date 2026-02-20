/**
 * Registry Exports
 *
 * PlanRegistry is the canonical registry for all plan registration, tool discovery,
 * and transport-layer invocation (MCP, REST, QUIC, IPC).
 */

// PlanRegistry - canonical registry
export {
  PlanRegistry,
  createPlanRegistry,
  getGlobalPlanRegistry,
  planRegistry,
  resetGlobalPlanRegistry
} from './PlanRegistry.js';
export type {
  Plan,
  PlanMetadata,
  CallResult,
  ExecutionResult,
  PlanTransaction,
  ToolDefinition,
  ToolParam,
  PlanInfo,
  MethodMetadata,
  ParameterMetadata
} from './PlanRegistry.js';

// ONE platform initialization
export { initializeOnePlans } from './initialize-one-plans.js';

// GatedRegistry for access-controlled plan execution
export { GatedRegistry, AccessDeniedError, createAccessCheckerFromIndex } from './GatedRegistry.js';
export type {
  MethodGate,
  AccessChecker,
  GatedRegistryOptions,
  ShadowModeEvent,
  ShadowModeStats,
  ShadowModeListener
} from './GatedRegistry.js';

// TransactionalRegistry for Instance-versioned plan execution
export { TransactionalRegistry } from './TransactionalRegistry.js';
export type { TransactionOptions } from './TransactionalRegistry.js';

// @gated decorator for plan methods
export { gated, getGatedMethods, isMethodGated, getMethodGate, toMethodGate } from './PlanGate.js';
export type { GateConfig } from './PlanGate.js';
