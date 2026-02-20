/**
 * @refinio/one.knowledge
 * Knowledge Assembly System for ONE Platform
 *
 * Implements Assembly Theory for federated knowledge management across platforms.
 *
 * NOTE: Complex Demand/Supply/Memory recipes REMOVED.
 * The actual matching uses MarketplaceMatchingService with embeddings and cosine similarity.
 */

// Core recipes
export { Subject, type SubjectData } from './recipes/Subject.js'
export { KeywordCleanRecipe } from './recipes/KeywordClean.js'
export { Summary, type SummaryData } from './recipes/Summary.js'
export { Assembly, type AssemblyData, type AssemblyStep } from './recipes/Assembly.js'

// KeywordClean types (replaces deprecated Keyword)
export type { KeywordClean, KeywordType, KeywordMetadata } from './types/keyword-clean.js'

// Import types for use in this file
import type { SubjectData } from './recipes/Subject.js'
import type { KeywordClean } from './types/keyword-clean.js'
import type { SummaryData } from './recipes/Summary.js'
import type { AssemblyData, AssemblyStep } from './recipes/Assembly.js'

// Models
export { KnowledgeAssembly, type KnowledgeContext } from './models/KnowledgeAssembly.js'

// Services - The actual matching logic (simple, uses embeddings)
export { MarketplaceMatchingService, type MatchConfig, type MatchResult as ServiceMatchResult, type SupplyForMatching, type DemandForMatching, type TrustLevel } from './services/MarketplaceMatchingService.js'

// Plans (IPC interfaces)
export { MarketplacePlan, type MarketplacePlanDependencies, type SupplyStatus, type DemandStatus, type UrgencyLevel } from './plans/MarketplacePlan.js'

/**
 * Knowledge Assembly System
 *
 * This package provides a semantic knowledge layer on top of ONE's Topic/Message system.
 * It implements Assembly Theory where knowledge objects are defined by their construction history.
 *
 * Key Concepts:
 *
 * 1. **Subject** - Coherent topics extracted from conversations
 * 2. **Keyword** - Significant terms and entities with semantic relationships
 * 3. **Summary** - Condensed knowledge at various abstraction levels
 * 4. **Assembly** - The object-with-context, including full construction history
 *
 * For supply/demand matching, use MarketplaceMatchingService directly:
 * - Takes a query string and supplies with embeddings
 * - Returns matches sorted by cosine similarity + keyword overlap
 */

// Assembly Theory utilities
export function calculateAssemblyIndex(steps: AssemblyStep[]): number {
  /**
   * Calculate the assembly index based on Assembly Theory
   * Higher index = more complex construction history
   */
  let index = 0
  const uniqueOperations = new Set<string>()

  for (const step of steps) {
    // Each step adds to complexity
    index += step.complexity

    // Novel operations add more complexity
    const opKey = `${step.type}:${step.operation}`
    if (!uniqueOperations.has(opKey)) {
      index += 1
      uniqueOperations.add(opKey)
    }

    // Dependencies increase complexity
    index += Math.log(1 + step.sourceIds.length)
  }

  return index
}

export function measureEmergence(assembly: AssemblyData): number {
  /**
   * Measure emergent properties in the assembly
   * Emergence = properties not predictable from individual parts
   */
  const nodeCount = assembly.currentState.knowledgeGraph.nodes.length
  const edgeCount = assembly.currentState.knowledgeGraph.edges.length
  const clusterCount = assembly.currentState.clusters.length

  // Simple emergence metric: connectivity beyond random
  const expectedEdges = nodeCount * Math.log(nodeCount)
  const emergence = edgeCount / expectedEdges

  // Cluster formation indicates emergence
  const clusterEmergence = clusterCount > 0 ?
    Math.log(1 + clusterCount) / Math.log(1 + nodeCount) : 0

  return (emergence + clusterEmergence) / 2
}

// Subject Memory
export { SubjectMemoryPlan } from './plans/SubjectMemoryPlan.js'
export type {
  ToolDefinition,
  MemoryContextResult,
  MemoryStoreResult,
  MemorySearchResult,
  MemoryRecentResult,
  MemorySubjectsResult,
  SubjectMessagesResult,
  SubjectSearchResult,
  CreateSubjectParams,
  UpdateSubjectParams,
  StoreAssemblyResult,
  ExtendedMemoryDependencies,
  SubjectSource
} from './plans/SubjectMemoryPlan.js'
export { SubjectIndex, createIndexEntry } from './services/SubjectIndex.js'
export type { SubjectIndexEntry, SubjectMatch, IndexStats } from './services/SubjectIndex.js'
export { createKeyword, keywordsToHashes } from './utils/keyword-utils.js'
export type { Subject as SubjectMemory, Keyword as KeywordMemory } from './types/subject-types.js'
export type { SHA256Hash as SubjectSHA256Hash, SHA256IdHash as SubjectSHA256IdHash } from './types/one-core-types.js'
export {
  isChatScopedSubjectId,
  parseChatScopedId,
  generateGlobalSubjectId,
  convertToGlobalSubject,
  mergeSubjects,
  groupSubjectsByName,
  analyzeSubjects,
  planMigration,
  needsMigration
} from './migration/subject-migration.js'
export type { MigrationReport } from './migration/subject-migration.js'

// Export type utilities
export type KnowledgeObject = SubjectData | KeywordClean | SummaryData | AssemblyData
