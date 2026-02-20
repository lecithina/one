/**
 * Subject and Keyword types - canonical definitions
 *
 * These are the authoritative type definitions for Subject and Keyword.
 * lama.core imports and re-exports these for ONE.core's type system.
 *
 * Subject represents a distinct theme/topic identified by keyword combinations.
 * Keyword represents an extracted term/concept from conversations.
 */

import type { SHA256IdHash } from './one-core-types.js';

/**
 * Keyword - extracted term from conversations
 *
 * Stored as ONE.core versioned object with `term` as the ID property.
 */
export interface Keyword {
  $type$: 'Keyword';
  term: string;              // The keyword text (isId: true in recipe)
  frequency: number;         // How often it appears
  subjects: string[];        // Associated subject IDs
  score?: number;            // Relevance score 0-1
  createdAt: number;         // First extraction time
  lastSeen: number;          // Most recent occurrence
}

/**
 * Subject - distinct theme identified by keyword combination
 *
 * Stored as ONE.core versioned object with `keywords` as the ID property.
 * Subjects with identical keywords get the same ID hash (automatic deduplication).
 *
 * NOTE: Subject does NOT store metadata (timeRanges, createdAt, lastSeenAt, messageCount).
 * These are COMPUTED from Story objects via SubjectMetadataService.
 * Why: Content-addressed DB - metadata updates would create new versions.
 */
export interface Subject {
  $type$: 'Subject';
  id?: string;                    // Legacy identifier (optional)
  topic?: string;                 // Associated topic (backward compat)
  keywords?: SHA256IdHash<Keyword>[];  // ID property - determines identity
  description?: string;           // LLM-generated description
  abstractionLevel?: number;      // 1-42 scale for hierarchy
  summary?: string;               // LLM-generated summary (knowledge, not metadata)

  // Hierarchy - parent/child relationships
  parent?: SHA256IdHash<Subject>;
  children?: SHA256IdHash<Subject>[];

  // Embeddings for semantic matching
  embedding?: number[];
  embeddingModel?: string;

  // References
  topics?: string[];              // Which conversations contain this subject
  memories?: string[];            // Linked memory IDs
  messages?: string[];            // Direct ChatMessage hashes for easy text extraction
  sources?: SubjectSource[];      // Where this subject was mentioned (migration only)

  // State
  archived?: boolean;

  // === DEPRECATED METADATA (for migration compatibility) ===
  // TODO: Remove after migration completes
  /** @deprecated Compute from Stories via SubjectMetadataService */
  timeRanges?: Array<{ start: number; end: number }>;
  /** @deprecated Compute from Stories via SubjectMetadataService */
  createdAt?: number;
  /** @deprecated Compute from Stories via SubjectMetadataService */
  lastSeenAt?: number;
  /** @deprecated Compute from Stories via SubjectMetadataService */
  messageCount?: number;
  /** @deprecated Use Feedback objects linked via Story */
  feedbackRefs?: string[];
}

/**
 * SubjectSource - tracks where a subject was mentioned
 */
export interface SubjectSource {
  type: 'chat' | 'manual' | 'import';
  id: string;                    // topicId for chat, userId for manual, etc.
  extractedAt: number;
  confidence?: number;
}
