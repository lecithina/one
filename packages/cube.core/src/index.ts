/**
 * cube.core - Multidimensional datacube with pluggable dimensions
 *
 * Provides:
 * - CubeStorage: Main storage and query interface
 * - DimensionRegistry: Track available dimensions
 * - CustomDimensionManager: Register custom dimensions
 * - SemanticDimension: HNSW-backed semantic similarity dimension
 * - HNSWIndex: Approximate nearest neighbor search
 * - QueryBuilder: Fluent API for building queries
 * - QueryExecutor: Cost-based query execution
 */

// Export recipes
export * from './recipes/index.js';

// Export types
export * from './types/CubeTypes.js';

// Export main API
// TODO: Implement storage layer
// export {CubeStorage} from './storage/CubeStorage.js';
// export {QueryResultStorage} from './storage/QueryResultStorage.js';

// Export dimension management
export {
    DimensionStateManager,
    CustomDimensionManager,
    StringDimension,
    SemanticDimension
} from './dimensions/index.js';
export type {DimensionStateStorage, SemanticDimensionConfig} from './dimensions/index.js';

// Export vector index
export {HNSWIndex, type HNSWSearchResult} from './vector-index/index.js';

// Export trie primitive
export {TrieService} from './trie/index.js';

// TODO: Export when implemented
// export { QueryBuilder } from './query/QueryBuilder.js';
// export { DimensionRegistry } from './dimensions/DimensionRegistry.js';
