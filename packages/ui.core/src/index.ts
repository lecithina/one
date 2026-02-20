/**
 * @refinio/lama.ui-core
 * Platform-agnostic UI infrastructure for LAMA
 *
 * Exports:
 * - Contexts (PlansContext, etc.)
 * - Types (LAMAPlans, LLMConfig, etc.)
 * - Transport adapters (IPC, HTTP, Stdio)
 * - Routing infrastructure
 */

// Contexts
export * from './contexts/PlansContext.js';
export type { LAMAPlansContext } from './contexts/PlansContext.js';

// Types
export * from './types/plans.js';
export * from './types/llm.js';

// Transport (StdioTransportAdapter excluded - import directly via deep path if needed in Node.js)
export * from './transport/TransportAdapter.js';
export * from './transport/HTTPTransportAdapter.js';
export * from './transport/IPCTransportAdapter.js';

// Routing
export * from './routing/index.js';

// Bridge
export * from './contexts/BridgeContext.js';
export type { LAMABridge, Message as BridgeMessage, Peer as BridgePeer } from './contexts/BridgeContext.js';

// Hooks
export * from './hooks/useTopics.js';
export * from './hooks/useLamaMessages.js';
export * from './hooks/useLamaAuth.js';
export * from './hooks/useLamaPeers.js';
export * from './hooks/useEntityResolver.js';
