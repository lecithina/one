/**
 * Session memory types - thin wrappers for MCP tool parameters
 * Underlying storage uses Subject and Story objects
 */

export type SessionEventType =
  | 'tool_call'
  | 'tool_response'
  | 'user_message'
  | 'assistant_message'
  | 'file_edit'
  | 'system_event';

// memory_observe input
export interface ObserveParams {
  type: SessionEventType;
  content: string;
  topicId: string;         // Required - session observations belong to a chat topic
  toolName?: string;       // For tool_call/tool_response
  filePath?: string;       // For file_edit
  keywords?: string[];     // Optional explicit keywords (extracted if omitted)
}

// memory_observe output
export interface ObserveResult {
  subjectIdHash: string;
  keywords: string[];
  summary: string;
  indexed: boolean;        // Whether embedding was created
}

// memory_search input
export interface SearchParams {
  query: string;           // Natural language or keywords
  type?: SessionEventType; // Filter by event type
  topicId?: string;        // Scope to topic
  limit?: number;          // Default 10
}

// memory_search output (compact ~50-100 tokens per result)
export interface SearchResult {
  subjectIdHash: string;
  summary: string;
  keywords: string[];
  relevanceScore: number;
  timestamp: number;       // From Story
}

// memory_get input
export interface GetParams {
  ids: string[];           // Subject idHashes
}

// memory_get output (full details ~500-1000 tokens)
export interface GetResult {
  subjectIdHash: string;
  keywords: string[];
  description: string;     // Full content
  summary: string;
  embedding?: number[];
  stories: Array<{         // Provenance from Stories
    timestamp: number;
    topicId?: string;
  }>;
}

// memory_timeline input
export interface TimelineParams {
  timestamp?: number;      // Center on this time
  subjectIdHash?: string;  // Or center on this subject's earliest Story
  before?: number;         // Entries before (default 5)
  after?: number;          // Entries after (default 5)
  topicId?: string;        // Scope to topic
}

// memory_timeline output
export interface TimelineEntry {
  subjectIdHash: string;
  summary: string;
  timestamp: number;
  type?: SessionEventType;
}

// memory_status output
export interface StatusResult {
  subjectCount: number;
  storyCount: number;
  embeddingEnabled: boolean;
  oldestTimestamp?: number;
  newestTimestamp?: number;
}
