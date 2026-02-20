/**
 * SessionMemoryPlan - MCP tools for session memory
 *
 * Thin wrapper over existing Subject/Story infrastructure.
 * Provides claude-mem-style token-efficient retrieval.
 *
 * Key insight: Observations ARE Subjects. No new recipes needed.
 * - Subject recipe with keywords as identity
 * - TopicAnalysisModel for summary generation
 * - Stories for timeline/provenance
 * - Existing keyword + embedding search
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { StoryFactory, Plan } from '@refinio/api/plan-system';
import type {
  ObserveParams, ObserveResult,
  SearchParams, SearchResult,
  GetParams, GetResult,
  TimelineParams, TimelineEntry,
  StatusResult, SessionEventType
} from '../types/session-memory-types.js';

/**
 * TopicAnalysisModel interface (subset of lama.core's TopicAnalysisModel)
 */
export interface TopicAnalysisModelInterface {
  /** Create a subject with keywords and description */
  createSubject(
    topicId: string,
    keywordTerms: string[],
    keywordCombination: string,
    description: string,
    confidence: number
  ): Promise<{ idHash: string; hash: string; summary?: string; description?: string }>;

  /** Get subjects for a topic */
  getSubjects(topicId: string): Promise<Array<{
    idHash?: string;
    keywords?: string[];
    description?: string;
    summary?: string;
    topics?: string[];
    embedding?: number[];
  }>>;

  /** Get all topics */
  getAllTopics(): Promise<string[]>;

  /** Get all subjects across all topics */
  getAllSubjects(): Promise<Array<{
    idHash?: string;
    keywords?: string[];
    description?: string;
    summary?: string;
    topics?: string[];
    topicId?: string;
    embedding?: number[];
  }>>;
}

/**
 * SemanticDimension interface for embedding search
 */
export interface SemanticDimensionInterface {
  /** Check if embedding provider is available */
  hasEmbeddingProvider(): boolean;
  /** Query by text using semantic similarity */
  queryByText(text: string, k: number, threshold?: number): Promise<Array<{
    objectHash: string;
    similarity: number;
  }>>;
}

/**
 * SubjectMetadataService interface for Story-based timeline
 */
export interface SubjectMetadataServiceInterface {
  getMetadata(subjectIdHash: string): Promise<{
    createdAt: number;
    lastSeenAt: number;
    messageCount: number;
  }>;
  getStoriesForSubject?(subjectIdHash: string): Promise<Array<{
    timestamp: number;
    topicId?: string;
  }>>;
}

export interface SessionMemoryPlanDependencies {
  /** TopicAnalysisModel for keyword extraction and subject creation */
  topicAnalysisModel: TopicAnalysisModelInterface;

  /** SubjectMetadataService for Story-based timeline (optional) */
  subjectMetadataService?: SubjectMetadataServiceInterface;

  /** SemanticDimension for semantic search (optional) */
  semanticDimension?: SemanticDimensionInterface;

  /** ONE.core getObjectByIdHash for fetching subjects */
  getObjectByIdHash?: (idHash: string) => Promise<{ obj: any } | undefined>;
}

export class SessionMemoryPlan {
  static readonly PLAN_ID = 'SessionMemoryPlan';
  static readonly PLAN_NAME = 'Session Memory Plan';
  static readonly PLAN_DESCRIPTION = 'Token-efficient session memory via Subject infrastructure';
  static readonly PLAN_DOMAIN = 'memory';

  private storyFactory: StoryFactory | null = null;
  private planIdHash: SHA256IdHash<Plan> | null = null;

  constructor(private deps: SessionMemoryPlanDependencies) {}

  async setStoryFactory(factory: StoryFactory): Promise<void> {
    this.storyFactory = factory;
    this.planIdHash = await factory.registerPlan({
      id: SessionMemoryPlan.PLAN_ID,
      name: SessionMemoryPlan.PLAN_NAME,
      description: SessionMemoryPlan.PLAN_DESCRIPTION,
      domain: SessionMemoryPlan.PLAN_DOMAIN,
      demandPatterns: [
        { keywords: ['session', 'memory', 'observation'] },
        { keywords: ['tool', 'call', 'message'] }
      ],
      supplyPatterns: [
        { keywords: ['memory', 'stored', 'indexed'] }
      ]
    });
  }

  // === MCP Tool: memory_observe ===
  async observe(params: ObserveParams): Promise<ObserveResult> {
    const { type, content, topicId, toolName, filePath, keywords: explicitKeywords } = params;

    // 1. Extract keywords (or use explicit)
    const keywords = explicitKeywords?.length
      ? explicitKeywords
      : this.extractKeywordsFromContent(content, type);

    // 2. Build description with metadata prefix
    const metadataPrefix = this.buildMetadataPrefix(type, toolName, filePath);
    const description = metadataPrefix + content;

    // 3. Generate keyword combination string for subject identity
    const keywordCombination = keywords.sort().join('+');

    // 4. Topic ID is required - session memory is tied to a chat
    if (!topicId) {
      throw new Error('topicId is required - session memory observations belong to a chat topic');
    }

    // 5. Create Subject via TopicAnalysisModel (handles hashing, embedding, Story)
    const result = await this.deps.topicAnalysisModel.createSubject(
      topicId,
      keywords,
      keywordCombination,
      description,
      0.9 // confidence
    );

    // 6. Generate summary from description
    const summary = this.generateSummary(description, type);

    return {
      subjectIdHash: result.idHash,
      keywords,
      summary,
      indexed: this.deps.semanticDimension?.hasEmbeddingProvider() ?? false
    };
  }

  // === MCP Tool: memory_search (compact) ===
  async search(params: SearchParams): Promise<{ results: SearchResult[]; totalFound: number }> {
    const { query, type, topicId, limit = 10 } = params;

    const results: SearchResult[] = [];
    const seenIds = new Set<string>();

    // 1. Semantic search via SemanticDimension (if available)
    if (this.deps.semanticDimension?.hasEmbeddingProvider()) {
      try {
        const semanticResults = await this.deps.semanticDimension.queryByText(query, limit * 2, 0.3);
        for (const hit of semanticResults) {
          if (seenIds.has(hit.objectHash)) continue;
          seenIds.add(hit.objectHash);

          // Fetch subject details
          const subject = await this.getSubjectById(hit.objectHash);
          if (!subject) continue;

          // Filter by type if specified
          if (type && !this.matchesEventType(subject.description || '', type)) {
            continue;
          }

          // Filter by topicId if specified
          if (topicId && !subject.topics?.includes(topicId)) {
            continue;
          }

          // Get timestamp from metadata service or use current time
          const metadata = await this.deps.subjectMetadataService?.getMetadata(hit.objectHash);
          const timestamp = metadata?.createdAt ?? Date.now();

          results.push({
            subjectIdHash: hit.objectHash,
            summary: this.generateSummary(subject.description || '', this.extractTypeFromDescription(subject.description || '')),
            keywords: this.extractKeywordStrings(subject.keywords),
            relevanceScore: hit.similarity * 10,
            timestamp
          });
        }
      } catch (e) {
        console.warn('[SessionMemoryPlan] Semantic search failed:', e);
      }
    }

    // 2. Keyword-based search as fallback/complement
    if (results.length < limit) {
      const allSubjects = await this.deps.topicAnalysisModel.getAllSubjects();
      const queryLower = query.toLowerCase();
      const queryTerms = queryLower.split(/\s+/).filter(t => t.length > 2);

      for (const subject of allSubjects) {
        const id = subject.idHash || '';
        if (seenIds.has(id)) continue;

        // Check if query matches keywords or description
        const keywordStrings = this.extractKeywordStrings(subject.keywords);
        const descLower = (subject.description || '').toLowerCase();

        const keywordMatch = queryTerms.some(term =>
          keywordStrings.some(kw => kw.toLowerCase().includes(term))
        );
        const descMatch = queryTerms.some(term => descLower.includes(term));

        if (!keywordMatch && !descMatch) continue;

        // Filter by type if specified
        if (type && !this.matchesEventType(subject.description || '', type)) {
          continue;
        }

        // Filter by topicId if specified
        if (topicId && !subject.topics?.includes(topicId) && subject.topicId !== topicId) {
          continue;
        }

        seenIds.add(id);

        // Get timestamp
        const metadata = await this.deps.subjectMetadataService?.getMetadata(id);
        const timestamp = metadata?.createdAt ?? Date.now();

        // Calculate simple relevance score
        const matchCount = queryTerms.filter(term =>
          keywordStrings.some(kw => kw.toLowerCase().includes(term)) || descLower.includes(term)
        ).length;

        results.push({
          subjectIdHash: id,
          summary: this.generateSummary(subject.description || '', this.extractTypeFromDescription(subject.description || '')),
          keywords: keywordStrings,
          relevanceScore: matchCount,
          timestamp
        });

        if (results.length >= limit * 2) break;
      }
    }

    // Sort by relevance and limit
    results.sort((a, b) => b.relevanceScore - a.relevanceScore);
    const limited = results.slice(0, limit);

    return { results: limited, totalFound: results.length };
  }

  // === MCP Tool: memory_get (full details) ===
  async get(params: GetParams): Promise<{ observations: GetResult[] }> {
    const observations: GetResult[] = [];

    for (const idHash of params.ids) {
      const subject = await this.getSubjectById(idHash);
      if (!subject) continue;

      // Get stories from metadata service
      const stories = await this.deps.subjectMetadataService?.getStoriesForSubject?.(idHash) ?? [];

      observations.push({
        subjectIdHash: idHash,
        keywords: this.extractKeywordStrings(subject.keywords),
        description: subject.description || '',
        summary: subject.summary ?? this.generateSummary(subject.description || '', undefined),
        embedding: subject.embedding,
        stories
      });
    }

    return { observations };
  }

  // === MCP Tool: memory_timeline ===
  async timeline(params: TimelineParams): Promise<{ entries: TimelineEntry[] }> {
    const { timestamp, subjectIdHash, before = 5, after = 5, topicId } = params;

    // Determine center timestamp
    let centerTime = timestamp ?? Date.now();
    if (subjectIdHash && !timestamp) {
      const metadata = await this.deps.subjectMetadataService?.getMetadata(subjectIdHash);
      centerTime = metadata?.createdAt ?? Date.now();
    }

    // Get all subjects with timestamps
    const allSubjects = await this.deps.topicAnalysisModel.getAllSubjects();
    const withTimestamps: Array<{
      subject: typeof allSubjects[0];
      timestamp: number;
    }> = [];

    for (const subject of allSubjects) {
      const id = subject.idHash || '';
      if (!id) continue;

      // Filter by topicId if specified
      if (topicId && !subject.topics?.includes(topicId) && subject.topicId !== topicId) {
        continue;
      }

      const metadata = await this.deps.subjectMetadataService?.getMetadata(id);
      const ts = metadata?.createdAt ?? Date.now();
      withTimestamps.push({ subject, timestamp: ts });
    }

    // Sort by timestamp
    withTimestamps.sort((a, b) => a.timestamp - b.timestamp);

    // Find center index
    let centerIndex = withTimestamps.findIndex(item =>
      subjectIdHash ? item.subject.idHash === subjectIdHash : item.timestamp >= centerTime
    );
    if (centerIndex < 0) centerIndex = withTimestamps.length - 1;

    // Get entries before and after
    const startIndex = Math.max(0, centerIndex - before);
    const endIndex = Math.min(withTimestamps.length, centerIndex + after + 1);
    const slice = withTimestamps.slice(startIndex, endIndex);

    const entries: TimelineEntry[] = slice.map(item => ({
      subjectIdHash: item.subject.idHash || '',
      summary: this.generateSummary(item.subject.description || '', this.extractTypeFromDescription(item.subject.description || '')),
      timestamp: item.timestamp,
      type: this.extractTypeFromDescription(item.subject.description || '')
    }));

    return { entries };
  }

  // === MCP Tool: memory_status ===
  async status(): Promise<StatusResult> {
    const allSubjects = await this.deps.topicAnalysisModel.getAllSubjects();
    const subjectCount = allSubjects.length;

    // Get timestamp range
    let oldestTimestamp: number | undefined;
    let newestTimestamp: number | undefined;

    for (const subject of allSubjects) {
      const id = subject.idHash || '';
      if (!id) continue;

      const metadata = await this.deps.subjectMetadataService?.getMetadata(id);
      if (metadata?.createdAt) {
        if (!oldestTimestamp || metadata.createdAt < oldestTimestamp) {
          oldestTimestamp = metadata.createdAt;
        }
        if (!newestTimestamp || metadata.createdAt > newestTimestamp) {
          newestTimestamp = metadata.createdAt;
        }
      }
    }

    return {
      subjectCount,
      storyCount: 0, // Would need StoryFactory.countStories() method
      embeddingEnabled: this.deps.semanticDimension?.hasEmbeddingProvider() ?? false,
      oldestTimestamp,
      newestTimestamp
    };
  }

  // === Helpers ===

  private buildMetadataPrefix(type: SessionEventType, toolName?: string, filePath?: string): string {
    let prefix = `[${type}]`;
    if (toolName) prefix += ` tool:${toolName}`;
    if (filePath) prefix += ` file:${filePath}`;
    return prefix + '\n';
  }

  private extractTypeFromDescription(description: string): SessionEventType | undefined {
    const match = description.match(/^\[(\w+)\]/);
    return match?.[1] as SessionEventType | undefined;
  }

  private matchesEventType(description: string, type: SessionEventType): boolean {
    const extracted = this.extractTypeFromDescription(description);
    return extracted === type;
  }

  private generateSummary(description: string, type?: SessionEventType): string {
    // Remove metadata prefix for summary
    let text = description;
    const prefixMatch = text.match(/^\[\w+\]( tool:\w+)?( file:[^\n]+)?\n/);
    if (prefixMatch) {
      text = text.slice(prefixMatch[0].length);
    }

    // Truncate to ~100-200 chars for compact summary
    const maxLength = 200;
    if (text.length <= maxLength) return text;

    // Find good break point (end of sentence or word)
    let breakPoint = text.lastIndexOf('. ', maxLength);
    if (breakPoint < 50) breakPoint = text.lastIndexOf(' ', maxLength);
    if (breakPoint < 50) breakPoint = maxLength;

    return text.slice(0, breakPoint) + '...';
  }

  private extractKeywordsFromContent(content: string, type: SessionEventType): string[] {
    // Simple keyword extraction - extract significant words
    const words = content.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 3);

    // Remove common stop words
    const stopWords = new Set(['this', 'that', 'with', 'from', 'have', 'been', 'were', 'what', 'when', 'where', 'which', 'their', 'would', 'could', 'should', 'about', 'there', 'these', 'those']);
    const filtered = words.filter(w => !stopWords.has(w));

    // Get most frequent words (top 5)
    const freq = new Map<string, number>();
    for (const w of filtered) {
      freq.set(w, (freq.get(w) || 0) + 1);
    }

    const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]);
    const keywords = sorted.slice(0, 5).map(([w]) => w);

    // Add type-specific keyword
    if (type === 'tool_call' || type === 'tool_response') {
      keywords.unshift('tool');
    } else if (type === 'file_edit') {
      keywords.unshift('edit');
    }

    return [...new Set(keywords)].slice(0, 5);
  }

  private extractKeywordStrings(keywords: any[] | undefined): string[] {
    if (!keywords) return [];

    // Keywords might be strings or SHA256IdHash<Keyword> references
    return keywords.map(k => {
      if (typeof k === 'string') {
        // Might be a hash - for now just return it
        // In production, would resolve to Keyword.term
        return k;
      }
      if (k && typeof k === 'object' && k.term) {
        return k.term;
      }
      return String(k);
    });
  }

  private async getSubjectById(idHash: string): Promise<{
    keywords?: any[];
    description?: string;
    summary?: string;
    topics?: string[];
    embedding?: number[];
  } | null> {
    // Try deps.getObjectByIdHash first
    if (this.deps.getObjectByIdHash) {
      try {
        const result = await this.deps.getObjectByIdHash(idHash);
        if (result?.obj) {
          return result.obj as any;
        }
      } catch {
        // Not found via direct lookup
      }
    }

    // Fallback: search through all subjects
    const allSubjects = await this.deps.topicAnalysisModel.getAllSubjects();
    return allSubjects.find(s => s.idHash === idHash) || null;
  }
}
