/**
 * Memory Plan
 * Platform-agnostic plan for memory storage operations
 */

import type { SHA256IdHash } from '../types/one-core-types.js';
import type { Subject, SubjectSource, Keyword } from '../types/subject-types.js';
import { SubjectIndex, createIndexEntry, type SubjectMatch } from '../services/SubjectIndex.js';
import {
  generateGlobalSubjectId,
  isChatScopedSubjectId,
  parseChatScopedId,
  convertToGlobalSubject
} from '../migration/subject-migration.js';
import { keywordsToHashes } from '../utils/keyword-utils.js';

// ONE.core storage operations - imported dynamically to remain platform-agnostic
// These will be loaded on first use
let _storeVersionedObject: any = null;
let _getObjectByIdHash: any = null;
let _getAllIdObjectEntries: any = null;

async function getStorageFunctions() {
  if (!_storeVersionedObject) {
    const storage = await import('@refinio/one.core-exp/lib/storage-versioned-objects.js');
    _storeVersionedObject = storage.storeVersionedObject;
    _getObjectByIdHash = storage.getObjectByIdHash;
  }
  if (!_getAllIdObjectEntries) {
    const reverseMap = await import('@refinio/one.core-exp/lib/reverse-map-query.js');
    _getAllIdObjectEntries = reverseMap.getAllIdObjectEntries;
  }
  return {
    storeVersionedObject: _storeVersionedObject,
    getObjectByIdHash: _getObjectByIdHash,
    getAllIdObjectEntries: _getAllIdObjectEntries
  };
}

// Re-export SubjectSource for migration code
export type { SubjectSource };

/**
 * Tool definition for MCP/PlanRegistry
 */
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string; default?: any }>;
    required?: string[];
  };
}

/**
 * Result types for tool methods
 */
export interface MemoryContextResult {
  keywords: string[];
  subjects: Array<{
    name: string;
    description: string;
    keywords: string[];
    matchingKeywords: string[];
    relevanceScore: number;
  }>;
}

export interface MemoryStoreResult {
  success: boolean;
  memoryHash?: string;
  keywords?: string[];
  subjects?: string[];
  error?: string;
}

export interface MemorySearchResult {
  matches: Array<{ text: string; timestamp: string; role: string }>;
}

export interface MemoryRecentResult {
  messages: Array<{ text: string; timestamp: string; role: string }>;
}

export interface MemorySubjectsResult {
  subjects: Array<{ name: string; keywords: string[]; description: string }>;
}

export interface SubjectMessagesResult {
  subject: string;
  messages: Array<{ text: string; timestamp: string; role: string }>;
}

export interface SubjectSearchResult {
  subject: string;
  query: string;
  messages: Array<{ text: string; timestamp: string; role: string }>;
}

export interface CreateSubjectParams {
  id: string;
  description: string;              // Use description instead of name (matches Subject schema)
  keywords?: string[];              // Will be converted to SHA256IdHash<Keyword>[]
  sources?: SubjectSource[];        // Source tracking
  sign?: boolean;
  theme?: 'light' | 'dark' | 'auto';
}

export interface UpdateSubjectParams {
  description?: string;             // Use description instead of name
  keywords?: string[];              // Will be converted to SHA256IdHash<Keyword>[]
  sign?: boolean;
  theme?: 'light' | 'dark' | 'auto';
}

export interface StoreAssemblyResult {
  hash: string;
  idHash: string;
  filePath: string;
}

// SubjectSource moved to @refinio/lama.core/one-ai/types/Subject.ts
// Subject is now the canonical type - no more SubjectAssembly duplication!

/**
 * Optional dependencies for extended memory operations
 * These enable message retrieval tools when provided
 */
export interface ExtendedMemoryDependencies {
  /** TopicModel for entering rooms and retrieving messages */
  topicModel?: {
    enterTopicRoom(topicId: string): Promise<{
      retrieveAllMessages(): Promise<any[]>;
    }>;
  };
  /** MemoryStorageHandler for storing memory assemblies */
  memoryStorageHandler?: {
    storeMemory(params: {
      content: string;
      memoryType: string;
      category?: string;
      topicRef: string;
    }): Promise<{
      success: boolean;
      error?: string;
      memoryHash?: string;
      assemblyHash?: string;
      filename?: string;
      keywords?: string[];
      subjects?: string[];
    }>;
  };
  /** AIAssistantModel for checking if sender is AI */
  aiAssistantModel?: {
    isAIPerson(personId: any): boolean;
  };
  /** MeaningDimension for semantic embedding search and storage */
  meaningDimension?: {
    queryByText(text: string, k: number, threshold?: number): Promise<Array<{
      objectHash: string;
      similarity: number;
    }>>;
    /** Generate embedding vector for text */
    generateEmbedding?(text: string): Promise<number[]>;
    /** Index embedding in HNSW for fast search */
    indexEmbedding?(objectHash: string, embedding: number[], text: string): Promise<void>;
    /** Check if embedding provider is available */
    hasEmbeddingProvider?(): boolean;
  };
  /** Embedding model name for tracking which model generated embeddings */
  embeddingModel?: string;
  /** Worker-based embedding pipeline for fire-and-forget embedding generation */
  embeddingPipeline?: { submit(text: string, objectHash: string): void; available: boolean };
}

/**
 * Subject Memory Plan
 *
 * Global memory storage and retrieval (chat-agnostic)
 * Provides platform-agnostic interface for MCP tools
 *
 * Phase 2 Enhancements:
 * - SubjectIndex for fast keyword lookups
 * - Global subject IDs (no topicId prefix)
 * - Source tracking for multi-chat subjects
 * - Backward compatible with chat-scoped IDs
 *
 * Phase 3 Enhancements (Tool Integration):
 * - getToolDefinitions() for MCP/PlanRegistry discovery
 * - Public methods matching tool names (memory_context, memory_store, etc.)
 * - PlanRegistry calls instance[toolName](params) directly
 *
 * NOTE: This manages Subject objects. For Memory document operations, see MemoryPlan.
 */
export class SubjectMemoryPlan {
  private index: SubjectIndex;
  private indexInitialized: boolean = false;
  private subjectCache: Map<string, Subject> = new Map(); // idHash -> subject
  private extendedDeps: ExtendedMemoryDependencies = {};

  constructor(
    private subjectPlan: any,
    private topicAnalysisModel?: any,
    private channelManager?: any
  ) {
    this.index = new SubjectIndex();
    // Index will be built lazily on first search or explicitly via buildIndex()
  }

  /**
   * Set extended dependencies for message retrieval operations
   * Call this after construction to enable full tool support
   */
  setExtendedDependencies(deps: ExtendedMemoryDependencies): void {
    this.extendedDeps = { ...this.extendedDeps, ...deps };
  }

  /**
   * Get tool definitions for MCP/PlanRegistry discovery
   * These are the same tools exposed via MCPManager but can also be called locally
   */
  getToolDefinitions(): ToolDefinition[] {
    return [
      {
        name: 'memory_context',
        description: 'PROACTIVE TOOL: Call BEFORE responding to get relevant memories based on keywords in the user\'s message. Automatically extracts keywords and finds matching subjects.',
        inputSchema: {
          type: 'object',
          properties: {
            message: { type: 'string', description: 'The user\'s message to extract keywords from' },
            limit: { type: 'number', description: 'Maximum memory items to return', default: 5 }
          },
          required: ['message']
        }
      },
      {
        name: 'memory_store',
        description: 'Store a new memory (insight, learning, or important information) to long-term memory.',
        inputSchema: {
          type: 'object',
          properties: {
            content: { type: 'string', description: 'The memory content to store' },
            category: { type: 'string', description: 'Optional category for organizing memories' }
          },
          required: ['content']
        }
      },
      {
        name: 'memory_search',
        description: 'Search conversation history for relevant past discussions.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search query - keywords or concepts' },
            limit: { type: 'number', description: 'Maximum messages to return', default: 10 }
          },
          required: ['query']
        }
      },
      {
        name: 'memory_recent',
        description: 'Get most recent memories from the LAMA topic.',
        inputSchema: {
          type: 'object',
          properties: {
            count: { type: 'number', description: 'Number of recent messages', default: 20 }
          }
        }
      },
      {
        name: 'memory_subjects',
        description: 'Get subjects and themes learned across all conversations.',
        inputSchema: {
          type: 'object',
          properties: {
            topicId: { type: 'string', description: 'Optional: Get subjects for specific topic' }
          }
        }
      },
      {
        name: 'subject_messages',
        description: 'Get full message history for a specific subject.',
        inputSchema: {
          type: 'object',
          properties: {
            subject: { type: 'string', description: 'The subject name' },
            limit: { type: 'number', description: 'Maximum messages to return', default: 50 }
          },
          required: ['subject']
        }
      },
      {
        name: 'subject_search',
        description: 'Search within a specific subject for relevant messages.',
        inputSchema: {
          type: 'object',
          properties: {
            subject: { type: 'string', description: 'The subject to search within' },
            query: { type: 'string', description: 'Keywords to search for' },
            limit: { type: 'number', description: 'Maximum messages to return', default: 20 }
          },
          required: ['subject', 'query']
        }
      }
    ];
  }

  /**
   * Build/rebuild the subject index from all stored subjects
   * Should be called during initialization for best performance
   */
  async buildIndex(): Promise<void> {
    if (!this.topicAnalysisModel) {
      console.warn('[SubjectMemoryPlan] Cannot build index: topicAnalysisModel not initialized');
      return;
    }

    try {
      const subjectIds = await this.listSubjects();
      const subjects: Subject[] = [];

      for (const idHash of subjectIds) {
        const subject = await this.getSubject(idHash);
        if (subject) {
          subjects.push(subject);
        }
      }

      // Build index from all subjects
      const entries = subjects.map(s => createIndexEntry({
        idHash: s.id as SHA256IdHash<any>,
        name: s.description || s.id || '',  // Use description as name for indexing
        keywords: s.keywords,
        metadata: undefined           // metadata is now stored as Supply objects
      }));

      this.index.buildFromSubjects(entries);
      this.indexInitialized = true;

      console.log(`[SubjectMemoryPlan] Index built with ${subjects.length} subjects`);
    } catch (error) {
      console.error('[SubjectMemoryPlan] Error building index:', error);
      throw error;
    }
  }

  /**
   * Ensure index is built (lazy initialization)
   */
  private async ensureIndex(): Promise<void> {
    if (!this.indexInitialized) {
      await this.buildIndex();
    }
  }

  /**
   * Create a new subject assembly
   *
   * Phase 2: Enhanced with global ID support and source tracking
   *
   * Behavior:
   * - If params.id is chat-scoped (old format), converts to global ID
   * - If subject already exists with global ID, adds source instead of creating duplicate
   * - Updates SubjectIndex automatically
   */
  async createSubject(params: CreateSubjectParams): Promise<StoreAssemblyResult> {
    // Convert chat-scoped ID to global ID if needed
    let globalId = params.id;
    let sources = params.sources || [];

    if (isChatScopedSubjectId(params.id)) {
      const parsed = parseChatScopedId(params.id);
      if (parsed) {
        globalId = generateGlobalSubjectId(parsed.name);

        // Extract source from chat-scoped ID
        if (sources.length === 0) {
          sources = [{
            type: 'chat',
            id: parsed.topicId,
            extractedAt: Date.now()
          }];
        }
      }
    }

    // Check if subject with global ID already exists
    try {
      const existingSubjects = await this.listSubjects();
      for (const existingId of existingSubjects) {
        const existing = await this.getSubject(existingId);
        if (existing && existing.id === globalId) {
          // Subject exists - merge sources instead of creating duplicate
          console.log(`[SubjectMemoryPlan] Subject "${globalId}" already exists, merging sources`);

          const mergedSources = [...(existing.sources || [])];

          // Add new sources that don't already exist
          for (const newSource of sources) {
            const exists = mergedSources.some(
              s => s.type === newSource.type && s.id === newSource.id
            );
            if (!exists) {
              mergedSources.push(newSource);
            }
          }

          // Merge keywords (keeping SHA256IdHash<Keyword>[] type)
          const existingKeywordSet = new Set<SHA256IdHash<Keyword>>(existing.keywords || []);
          const newKeywordHashes = params.keywords
            ? await this.convertKeywordsToHashes(params.keywords)
            : [];
          for (const kw of newKeywordHashes) {
            existingKeywordSet.add(kw);
          }

          // Update existing subject using our own updateSubject method
          const updateResult = await this.updateSubject(existingId, {
            description: params.description,
            keywords: Array.from(existingKeywordSet) as any,
          } as any);

          // Update index
          const updated = await this.getSubject(existingId);
          if (updated && this.indexInitialized) {
            this.index.updateSubject(createIndexEntry({
              idHash: updated.id as SHA256IdHash<any>,
              name: updated.description || updated.id || '',  // Use description as name
              keywords: updated.keywords,
              metadata: undefined                        // metadata is now Supply objects
            }));
          }

          return updateResult;
        }
      }
    } catch (error) {
      // Continue with creation if check fails
      console.warn('[SubjectMemoryPlan] Error checking for existing subject:', error);
    }

    // Convert keyword strings to SHA256IdHash<Keyword>[]
    const keywordHashes = params.keywords
      ? await this.convertKeywordsToHashes(params.keywords)
      : [];

    // Generate embedding - use worker pipeline if available, else blocking fallback
    let embedding: number[] | undefined;
    const meaningDimension = this.extendedDeps.meaningDimension;
    const pipeline = this.extendedDeps.embeddingPipeline;
    const useWorkerPipeline = pipeline?.available === true;
    const embeddingText = `${params.description} ${(params.keywords || []).join(' ')}`;

    if (!useWorkerPipeline && meaningDimension?.generateEmbedding && meaningDimension?.hasEmbeddingProvider?.()) {
      try {
        embedding = await meaningDimension.generateEmbedding(embeddingText);
        console.log('[SubjectMemoryPlan] Generated embedding for:', params.description.slice(0, 50));
      } catch (error) {
        console.warn('[SubjectMemoryPlan] Failed to generate embedding:', error);
        // Continue without embedding - not fatal
      }
    }

    // Create new subject with global ID using ONE.core directly
    const { storeVersionedObject } = await getStorageFunctions();
    const now = Date.now();
    const newSubject: any = {
      $type$: 'Subject' as const,
      keywords: keywordHashes,
      description: params.description,
      timeRanges: [{ start: now, end: now }],
      createdAt: now,
      lastSeenAt: now,
      messageCount: 1,
      topics: sources.filter(s => s.type === 'chat').map(s => s.id),
      memories: [],
      feedbackRefs: []
    };

    // Add embedding if generated (blocking path only)
    if (embedding) {
      newSubject.embedding = embedding;
      newSubject.embeddingModel = this.extendedDeps.embeddingModel || 'unknown';
    }

    const result = await storeVersionedObject(newSubject);

    if (useWorkerPipeline) {
      // Fire-and-forget: worker generates embedding + indexes in HNSW
      pipeline!.submit(embeddingText, result.idHash);
      console.log('[SubjectMemoryPlan] Submitted embedding job for:', result.idHash.substring(0, 16));
    } else if (embedding && meaningDimension?.indexEmbedding) {
      // Blocking: index embedding in HNSW
      try {
        await meaningDimension.indexEmbedding(result.idHash, embedding, embeddingText);
        console.log('[SubjectMemoryPlan] Indexed embedding for:', result.idHash.substring(0, 16));
      } catch (error) {
        console.warn('[SubjectMemoryPlan] Failed to index embedding:', error);
      }
    }

    // Cache the created subject immediately (no need to query it back!)
    // Use canonical Subject type with proper keyword SHA256IdHash references
    const created = {
      $type$: 'Subject' as const,
      id: globalId,
      topic: sources[0]?.id || '', // Use first source as topic for backward compat
      keywords: keywordHashes,     // SHA256IdHash<Keyword>[] from helper
      timeRanges: [{ start: Date.now(), end: Date.now() }],
      messageCount: 1,
      createdAt: Date.now(),
      lastSeenAt: Date.now(),
      description: params.description,
      sources, // Multi-topic support
      archived: false
    } as Subject;
    this.subjectCache.set(String(result.idHash), created);

    // Update index
    if (this.indexInitialized) {
      this.index.addSubject(createIndexEntry({
        idHash: created.id as SHA256IdHash<any>,
        name: created.description || created.id || '',  // Use description as name
        keywords: created.keywords,
        metadata: undefined                        // metadata is now Supply objects
      }));
    }

    return result;
  }

  /**
   * Get a subject by its idHash
   */
  async getSubject(
    idHash: SHA256IdHash<any>,
    options: { verifySignature?: boolean } = {}
  ): Promise<Subject | null> {
    // Check cache first
    const cached = this.subjectCache.get(String(idHash));
    if (cached) {
      return cached;
    }

    // Query ONE.core directly
    try {
      const { getObjectByIdHash } = await getStorageFunctions();
      const result = await getObjectByIdHash(idHash);
      if (result?.obj) {
        const subject = { ...result.obj, idHash } as Subject;
        this.subjectCache.set(String(idHash), subject);
        return subject;
      }
    } catch (error) {
      // Subject doesn't exist
      console.debug('[SubjectMemoryPlan] Subject not found:', idHash);
    }
    return null;
  }

  /**
   * Update a subject
   */
  async updateSubject(
    idHash: SHA256IdHash<any>,
    updates: UpdateSubjectParams
  ): Promise<StoreAssemblyResult> {
    const { storeVersionedObject, getObjectByIdHash } = await getStorageFunctions();

    // Get existing subject
    const existingResult = await getObjectByIdHash(idHash);
    if (!existingResult?.obj) {
      throw new Error(`Subject not found: ${idHash}`);
    }

    // Merge updates
    const updatedSubject = {
      ...existingResult.obj,
      ...updates,
      $type$: 'Subject' as const
    };

    // Store updated version
    const result = await storeVersionedObject(updatedSubject);

    // Clear cache
    this.subjectCache.delete(String(idHash));

    // Update index
    if (this.indexInitialized) {
      const updated = await this.getSubject(result.idHash);
      if (updated) {
        this.index.updateSubject(createIndexEntry({
          idHash: updated.id as SHA256IdHash<any>,
          name: updated.description || updated.id || '',  // Use description as name
          keywords: updated.keywords,
          metadata: undefined                        // metadata is now Supply objects
        }));
      }
    }

    return {
      hash: result.hash,
      idHash: result.idHash,
      filePath: '' // Not applicable for ONE.core storage
    };
  }

  /**
   * Delete a subject (marks as archived - versioned objects can't be truly deleted)
   */
  async deleteSubject(idHash: SHA256IdHash<any>): Promise<boolean> {
    // ONE.core versioned objects can't be deleted, only archived
    // For now, just remove from index and cache
    this.subjectCache.delete(String(idHash));

    if (this.indexInitialized) {
      this.index.removeSubject(idHash);
    }

    console.warn('[SubjectMemoryPlan] Subject deletion not fully supported in ONE.core (versioned objects persist)');
    return true;
  }

  /**
   * List all subjects across all topics
   * Uses reverse maps to find subjects that reference topics
   */
  async listSubjects(): Promise<SHA256IdHash<any>[]> {
    // If topicAnalysisModel is available, use it to get subjects per topic
    if (this.topicAnalysisModel) {
      try {
        // Get all topics from channelManager
        const topics = this.channelManager?.topics || [];
        const allSubjectIds = new Set<string>();

        for (const topicId of topics) {
          const subjects = await this.topicAnalysisModel.getSubjects(topicId);
          for (const subject of subjects) {
            if (subject.idHash) {
              allSubjectIds.add(subject.idHash);
            }
          }
        }

        return Array.from(allSubjectIds) as SHA256IdHash<any>[];
      } catch (error) {
        console.warn('[SubjectMemoryPlan] Failed to list subjects via topicAnalysisModel:', error);
      }
    }

    // Fallback: return empty array (no way to list all without topics)
    console.warn('[SubjectMemoryPlan] Cannot list subjects: topicAnalysisModel not available');
    return [];
  }

  /**
   * Get raw HTML for a subject
   * Note: HTML storage is not supported in ONE.core - returns null
   */
  async getSubjectHtml(idHash: SHA256IdHash<any>): Promise<string | null> {
    console.warn('[SubjectMemoryPlan] HTML storage not supported in ONE.core');
    return null;
  }

  /**
   * Search subjects by keywords (Phase 2: New global search)
   *
   * Uses SubjectIndex for fast O(1) keyword lookups with Jaccard similarity
   *
   * @param keywords Array of keywords to search for
   * @param limit Maximum number of results (default: 10)
   * @returns Array of matching subjects with relevance scores
   */
  async searchByKeywords(keywords: string[], limit: number = 10): Promise<SubjectMatch[]> {
    await this.ensureIndex();
    return this.index.findSimilar(keywords, limit);
  }

  /**
   * Find similar subjects to a given subject (Phase 2: New global search)
   *
   * @param idHash Subject ID to find similar subjects for
   * @param limit Maximum number of results (default: 10)
   * @returns Array of similar subjects with relevance scores
   */
  async findSimilar(idHash: SHA256IdHash<any>, limit: number = 10): Promise<SubjectMatch[]> {
    const subject = await this.getSubject(idHash);
    if (!subject || !subject.keywords) {
      return [];
    }

    await this.ensureIndex();
    const matches = this.index.findSimilar(subject.keywords, limit + 1); // +1 to account for self

    // Filter out the subject itself
    return matches.filter(m => String(m.idHash) !== String(idHash)).slice(0, limit);
  }

  /**
   * Get all subjects that were extracted from a specific chat (Phase 2: New filter)
   *
   * @param topicId Chat topic ID
   * @returns Array of subjects mentioned in this chat
   */
  async getSubjectsForChat(topicId: string): Promise<Subject[]> {
    const allSubjectIds = await this.listSubjects();
    const chatSubjects: Subject[] = [];

    for (const idHash of allSubjectIds) {
      const subject = await this.getSubject(idHash);
      if (!subject) continue;

      // Check if this chat is in the sources
      const hasChat = subject.sources?.some(s => s.type === 'chat' && s.id === topicId);
      if (hasChat) {
        chatSubjects.push(subject);
      }
    }

    return chatSubjects;
  }

  /**
   * Get all chats that mention a specific subject (Phase 2: New reverse lookup)
   *
   * @param idHash Subject ID
   * @returns Array of topic IDs that mention this subject
   */
  async getChatsForSubject(idHash: SHA256IdHash<any>): Promise<string[]> {
    const subject = await this.getSubject(idHash);
    if (!subject || !subject.sources) {
      return [];
    }

    return subject.sources
      .filter(s => s.type === 'chat')
      .map(s => s.id);
  }

  /**
   * Get index statistics (Phase 2: New diagnostic method)
   */
  getIndexStats(): { initialized: boolean; stats?: any } {
    if (!this.indexInitialized) {
      return { initialized: false };
    }

    return {
      initialized: true,
      stats: this.index.getStats()
    };
  }

  /**
   * Get relevant context for a message by searching subjects with matching keywords
   * Keywords are extracted by Phase 2 analytics during chat - this just searches
   * Platform-agnostic business logic for memory_context MCP tool
   *
   * TODO (Phase 4): Move this to ChatMemoryPlan - it iterates chats which violates
   * the separation between general memory (MemoryPlan) and chat-specific (ChatMemoryPlan)
   */
  async getContextForMessage(message: string, limit: number = 5): Promise<{
    keywords: string[];
    subjects: Array<{
      subject: any;
      topicId: string;
      matchingKeywords: string[];
      relevanceScore: number;
    }>;
  }> {
    if (!this.topicAnalysisModel) {
      throw new Error('Topic analysis not available - MemoryPlan not fully initialized');
    }

    if (!this.channelManager) {
      throw new Error('Channel manager not available - MemoryPlan not fully initialized');
    }

    // Two-pronged search: semantic embeddings + keyword matching
    const messageLower = message.toLowerCase();
    const relevantSubjects = [];
    const matchedKeywords: string[] = [];
    const seenSubjectIds = new Set<string>();

    // 1. Semantic search via MeaningDimension (if available)
    if (this.extendedDeps.meaningDimension) {
      try {
        const semanticResults = await this.extendedDeps.meaningDimension.queryByText(message, limit, 0.5);
        for (const result of semanticResults) {
          const subjectId = result.objectHash;
          if (seenSubjectIds.has(subjectId)) continue;
          seenSubjectIds.add(subjectId);

          const subject = await this.getSubject(subjectId);
          if (!subject) continue;

          const chatSource = subject.sources?.find(s => s.type === 'chat');
          const topicId = chatSource?.id || 'unknown';

          relevantSubjects.push({
            subject,
            topicId,
            matchingKeywords: ['[semantic]'],
            relevanceScore: result.similarity * 10 // Scale similarity to comparable range
          });
        }
      } catch (e) {
        console.warn('[SubjectMemoryPlan] Semantic search failed, falling back to keywords:', e);
      }
    }

    // 2. Keyword matching (complements semantic search)
    const allSubjectIds = await this.listSubjects();
    for (const subjectId of allSubjectIds) {
      if (seenSubjectIds.has(subjectId)) continue;

      try {
        const subject = await this.getSubject(subjectId);
        if (!subject) continue;

        const subjectKeywords = subject.keywords || [];
        const matchingKeywords = subjectKeywords.filter((sk: string) =>
          messageLower.includes(sk.toLowerCase())
        );

        if (matchingKeywords.length > 0) {
          seenSubjectIds.add(subjectId);

          for (const kw of matchingKeywords) {
            if (!matchedKeywords.includes(kw)) matchedKeywords.push(kw);
          }

          const chatSource = subject.sources?.find(s => s.type === 'chat');
          const topicId = chatSource?.id || 'unknown';

          relevantSubjects.push({
            subject,
            topicId,
            matchingKeywords,
            relevanceScore: matchingKeywords.length
          });
        }
      } catch (e) {
        // Skip invalid subjects
      }
    }

    // Sort by relevance and limit
    relevantSubjects.sort((a, b) => b.relevanceScore - a.relevanceScore);
    const topResults = relevantSubjects.slice(0, limit);

    return {
      keywords: matchedKeywords,
      subjects: topResults
    };
  }

  /**
   * Convert keyword strings to SHA256IdHash<Keyword>[]
   * Helper method that creates Keyword objects and returns their hashes
   */
  private async convertKeywordsToHashes(keywords: string[]): Promise<any[]> {
    return await keywordsToHashes(keywords);
  }

  // ============================================================================
  // Public Tool Methods (callable by name via PlanRegistry)
  // ============================================================================

  /**
   * Get relevant context for a message by extracting keywords and finding matching subjects
   */
  async memory_context(params: { message: string; limit?: number }): Promise<MemoryContextResult> {
    const result = await this.getContextForMessage(params.message, params.limit || 5);

    return {
      keywords: result.keywords,
      subjects: result.subjects.map(({ subject, matchingKeywords, relevanceScore }) => ({
        name: subject.keywordCombination || subject.name || subject.description || subject.id,
        description: subject.description || '',
        keywords: subject.keywords || [],
        matchingKeywords,
        relevanceScore
      }))
    };
  }

  /**
   * Store a new memory via MemoryStorageHandler
   */
  async memory_store(params: { content: string; category?: string }): Promise<MemoryStoreResult> {
    if (!this.extendedDeps.memoryStorageHandler) {
      throw new Error('Memory storage not available - extended dependencies not set');
    }

    const result = await this.extendedDeps.memoryStorageHandler.storeMemory({
      content: params.content,
      memoryType: params.category || 'note',
      category: params.category,
      topicRef: 'lama'
    });

    if (!result.success) {
      return { success: false, error: result.error || 'Failed to store memory' };
    }

    return {
      success: true,
      memoryHash: result.memoryHash,
      keywords: result.keywords,
      subjects: result.subjects
    };
  }

  /**
   * Search LAMA topic for relevant messages
   */
  async memory_search(params: { query: string; limit?: number }): Promise<MemorySearchResult> {
    if (!this.extendedDeps.topicModel) {
      throw new Error('Topic model not available - extended dependencies not set');
    }

    const topicRoom = await this.extendedDeps.topicModel.enterTopicRoom('lama');
    const allMessages = await topicRoom.retrieveAllMessages();
    const limit = params.limit || 10;

    const queryLower = params.query.toLowerCase();
    const matches = allMessages
      .filter((msg: any) => {
        const text = msg.data?.text || msg.text || '';
        return text.toLowerCase().includes(queryLower);
      })
      .slice(-limit);

    return {
      matches: matches.map((msg: any) => ({
        text: msg.data?.text || msg.text || '',
        timestamp: msg.data?.timestamp || msg.timestamp || 'unknown',
        role: this.extendedDeps.aiAssistantModel?.isAIPerson(msg.data?.sender || msg.author) ? 'assistant' : 'user'
      }))
    };
  }

  /**
   * Get recent messages from LAMA topic
   */
  async memory_recent(params: { count?: number }): Promise<MemoryRecentResult> {
    if (!this.extendedDeps.topicModel) {
      throw new Error('Topic model not available - extended dependencies not set');
    }

    const topicRoom = await this.extendedDeps.topicModel.enterTopicRoom('lama');
    const allMessages = await topicRoom.retrieveAllMessages();
    const recent = allMessages.slice(-(params.count || 20));

    return {
      messages: recent.map((msg: any) => ({
        text: msg.data?.text || msg.text || '',
        timestamp: msg.data?.timestamp || msg.timestamp || 'unknown',
        role: this.extendedDeps.aiAssistantModel?.isAIPerson(msg.data?.sender || msg.author) ? 'assistant' : 'user'
      }))
    };
  }

  /**
   * Get subjects across conversations
   */
  async memory_subjects(params: { topicId?: string }): Promise<MemorySubjectsResult> {
    if (!this.topicAnalysisModel) {
      throw new Error('Topic analysis not available - cannot retrieve subjects');
    }

    let subjects: Subject[];
    if (params.topicId) {
      subjects = await this.topicAnalysisModel.getSubjects(params.topicId);
    } else {
      const allChannels = this.channelManager
        ? await this.channelManager.getMatchingChannelInfos()
        : [];
      subjects = [];

      for (const channel of allChannels) {
        try {
          const topicSubjects = await this.topicAnalysisModel.getSubjects(channel.id);
          subjects.push(...topicSubjects);
        } catch (e) {
          // Skip topics without subjects
        }
      }
    }

    const activeSubjects = (subjects || []).filter((s: any) => !s.archived);
    return {
      subjects: activeSubjects.map((subject: any) => ({
        name: subject.keywordCombination || subject.name || subject.id,
        keywords: subject.keywords || [],
        description: subject.description || ''
      }))
    };
  }

  /**
   * Get messages for a specific subject
   */
  async subject_messages(params: { subject: string; limit?: number }): Promise<SubjectMessagesResult> {
    if (!this.topicAnalysisModel || !this.extendedDeps.topicModel) {
      throw new Error('Required dependencies not available');
    }

    const { targetSubject, targetTopicId } = await this.findSubjectByName(params.subject);
    if (!targetSubject || !targetTopicId) {
      return { subject: params.subject, messages: [] };
    }

    const topicRoom = await this.extendedDeps.topicModel.enterTopicRoom(targetTopicId);
    const allMessages = await topicRoom.retrieveAllMessages();
    const limit = params.limit || 50;

    const keywords = (targetSubject as any).keywords || [];
    const relevantMessages = allMessages
      .filter((msg: any) => {
        const text = (msg.data?.text || msg.text || '').toLowerCase();
        return keywords.some((kw: string) => text.includes(kw.toLowerCase()));
      })
      .slice(-limit);

    return {
      subject: params.subject,
      messages: relevantMessages.map((msg: any) => ({
        text: msg.data?.text || msg.text || '',
        timestamp: msg.data?.timestamp || msg.timestamp || 'unknown',
        role: this.extendedDeps.aiAssistantModel?.isAIPerson(msg.data?.sender || msg.author) ? 'assistant' : 'user'
      }))
    };
  }

  /**
   * Search within a specific subject
   */
  async subject_search(params: { subject: string; query: string; limit?: number }): Promise<SubjectSearchResult> {
    if (!this.topicAnalysisModel || !this.extendedDeps.topicModel) {
      throw new Error('Required dependencies not available');
    }

    const { targetSubject, targetTopicId } = await this.findSubjectByName(params.subject);
    if (!targetSubject || !targetTopicId) {
      return { subject: params.subject, query: params.query, messages: [] };
    }

    const topicRoom = await this.extendedDeps.topicModel.enterTopicRoom(targetTopicId);
    const allMessages = await topicRoom.retrieveAllMessages();
    const limit = params.limit || 20;

    const keywords = (targetSubject as any).keywords || [];
    const queryLower = params.query.toLowerCase();

    const relevantMessages = allMessages
      .filter((msg: any) => {
        const text = (msg.data?.text || msg.text || '').toLowerCase();
        const matchesSubject = keywords.some((kw: string) => text.includes(kw.toLowerCase()));
        const matchesQuery = text.includes(queryLower);
        return matchesSubject && matchesQuery;
      })
      .slice(-limit);

    return {
      subject: params.subject,
      query: params.query,
      messages: relevantMessages.map((msg: any) => ({
        text: msg.data?.text || msg.text || '',
        timestamp: msg.data?.timestamp || msg.timestamp || 'unknown',
        role: this.extendedDeps.aiAssistantModel?.isAIPerson(msg.data?.sender || msg.author) ? 'assistant' : 'user'
      }))
    };
  }

  /**
   * Find a subject by name across all channels
   */
  private async findSubjectByName(subjectName: string): Promise<{ targetSubject: Subject | null; targetTopicId: string | null }> {
    const allChannels = this.channelManager
      ? await this.channelManager.getMatchingChannelInfos()
      : [];

    for (const channel of allChannels) {
      try {
        const subjects = await this.topicAnalysisModel.getSubjects(channel.id);
        const found = subjects.find((s: any) =>
          (s.name === subjectName || s.keywordCombination === subjectName) && !s.archived
        );
        if (found) {
          return { targetSubject: found, targetTopicId: channel.id };
        }
      } catch (e) {
        // Skip
      }
    }

    return { targetSubject: null, targetTopicId: null };
  }
}
