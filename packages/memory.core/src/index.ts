/**
 * memory.core - Platform-agnostic memory management
 *
 * Provides chat memory extraction, storage, and retrieval
 * for the LAMA system using ONE.core.
 *
 * Architecture:
 * - Subject (lama.core) - Source of truth for conversation themes
 * - Memory (memory.core) - Wraps Subject with display/access metadata
 * - SubjectsPlan (lama.core) - CRUD for subjects
 * - MemoryPlan (memory.core) - Memory-specific operations
 */

// Plans
export * from './plans/ChatMemoryPlan.js';
export * from './plans/MemoryPlan.js';
export * from './plans/MemoryImportPlan.js';
export * from './plans/MemoryExportPlan.js';
export * from './plans/MemoryAutoExportPlan.js';
// SubjectMemoryPlan moved to @refinio/one.knowledge — re-export for backward compat
export { SubjectMemoryPlan } from './plans/SubjectMemoryPlan.js';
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
} from './plans/SubjectMemoryPlan.js';
export * from './plans/IngestionPlan.js';
export * from './plans/SessionMemoryPlan.js';

// Initialization
// NOTE: Subject management now uses lama.core's SubjectsPlan directly.
// The Subject type from lama.core is the source of truth.
// memory.core should adapt to use lama.core's Subject type.
// See: lama.core/plans/SubjectsPlan.ts
// export * from './initialization/MemoryServicesPlan.js';

// Services
export * from './services/ChatMemoryService.js';
export * from './services/SubjectIndex.js';

// Migration
export * from './migration/index.js';

// Types
export * from './types/chat-memory-types.js';
export * from './types/Memory.js';
export * from './types/MemoryPlanInterface.js';
export * from './types/session-memory-types.js';

// Recipes
export * from './recipes/ChatMemoryConfig.js';
export * from './recipes/MemoryRecipe.js';
