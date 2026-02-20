/**
 * Knowledge Navigator Types
 * Shared type definitions for tree-based knowledge navigation
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

// ─── Runtime Types (not persisted) ───────────────────────────────────────────

export interface NavigableNode {
  subjectIdHash: SHA256IdHash<any>;
  title: string;
  description: string;
  summary: string;
  parentContext: string;
  childCount: number;
  children: NavigableNode[];

  // Provenance metadata (for weighting)
  lastMentioned: Date;
  mentionCount: number;
  relevanceScore: number;
  assemblyConfidence: number;
}

export interface NavigableTree {
  roots: NavigableNode[];
  nodeCount: number;
  maxDepth: number;
  buildTimestamp: number;
  nodeMap: Map<SHA256IdHash<any>, NavigableNode>;
}

// ─── Result Types ────────────────────────────────────────────────────────────

export interface SubjectMatch {
  subjectIdHash: SHA256IdHash<any>;
  title: string;
  description: string;
  treePath: string[];
  contextSnippets: Array<{
    snippet: string;
    topicId: SHA256IdHash<any>;
    timestamp: Date;
  }>;
  confidence: number;
  source: 'tree' | 'embedding' | 'both';
}

export interface TraversalTrace {
  nodesConsidered: Array<{
    subjectIdHash: SHA256IdHash<any>;
    title: string;
    decision: 'selected' | 'rejected' | 'explored';
    reasoning: string;
  }>;
  llmModel: string;
  llmPromptTokens: number;
  llmResponseTokens: number;

  timing: {
    treeBuildMs: number;
    llmReasoningMs: number;
    embeddingSearchMs: number;
    mergeMs: number;
    provenanceMs: number;
    totalMs: number;
  };

  treeNodeCount: number;
  embeddingCandidateCount: number;
  mergeMethod: 'rrf';
  treeBoostFactor: number;
}

export interface HybridResult {
  results: Array<{
    subjectIdHash: SHA256IdHash<any>;
    rrfScore: number;
    provenanceScore: number;
    finalScore: number;
    embeddingRank: number | null;
    treeRank: number | null;
    source: 'tree' | 'embedding' | 'both';
  }>;

  stats: {
    embeddingCount: number;
    treeCount: number;
    overlapCount: number;
    totalUnique: number;
  };
}

export interface ProvenanceFactor {
  recencyDecay: number;
  confidence: number;
  evidenceWeight: number;
  combined: number;
}

// ─── Plan Request/Response Interfaces ────────────────────────────────────────

export interface NavigateParams {
  query: string;
  topicId?: SHA256IdHash<any>;
  maxResults?: number;
  embeddingWeight?: number;
  treeWeight?: number;
  includeTrace?: boolean;
  provenanceEnabled?: boolean;
}

export interface NavigateResponse {
  results: SubjectMatch[];
  treeAvailable: boolean;
  trace?: TraversalTrace;
  totalTimeMs: number;
}

export interface NavigateTreeOnlyParams {
  query: string;
  topicId?: SHA256IdHash<any>;
  maxResults?: number;
}

export interface NavigateTreeOnlyResponse {
  results: SubjectMatch[];
  trace: TraversalTrace;
  treeNodeCount: number;
  totalTimeMs: number;
}

export interface PlaceSubjectParams {
  subjectIdHash: SHA256IdHash<any>;
  candidateCount?: number;
}

export interface PlaceSubjectResponse {
  parentSubjectIdHash: SHA256IdHash<any> | null;
  parentTitle: string | null;
  treePath: string[];
  confidence: number;
  assemblyStepId: string;
}

export interface GetTreeParams {
  maxDepth?: number;
  includeSummaries?: boolean;
}

export interface GetTreeResponse {
  roots: GetTreeNode[];
  nodeCount: number;
  maxDepth: number;
  cachedAt: number;
}

export interface GetTreeNode {
  subjectIdHash: SHA256IdHash<any>;
  title: string;
  description: string;
  summary?: string;
  parentContext: string;
  childCount: number;
  children: GetTreeNode[];
}

export interface RefreshTreeResponse {
  nodeCount: number;
  maxDepth: number;
  buildTimeMs: number;
}
