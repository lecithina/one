import type { ChannelManager } from '@refinio/one.models-exp/lib/models/index.js';
/**
 * TopicAnalysisModel - ONE.core Model for topic analysis functionality
 * Following one.leute patterns for proper Model integration
 */

import { Model } from '@refinio/one.models-exp/lib/models/Model.js';
import { OEvent } from '@refinio/one.models-exp/lib/misc/OEvent.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core-exp/lib/reverse-map-query.js';
import { getInstanceOwnerIdHash } from '@refinio/one.core-exp/lib/instance.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Topic } from '@refinio/one.models-exp/lib/recipes/ChatRecipes.js';
import type { OneObjectTypes } from '@refinio/one.core-exp/lib/recipes.js';
import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import TopicAnalysisRoom from './TopicAnalysisRoom.js';
import type { Subject } from '../types/Subject.js';
import type { Keyword } from '../types/Keyword.js';
import type { TopicKeywordDimension } from '../../dimensions/TopicKeywordDimension.js';
import { createOrUpdateSubject } from './Subject.js';
import type { StoryFactory, Plan } from '@refinio/api/plan-system';
import type { MemoryPlan as CoreMemoryPlan } from '@refinio/memory.core';

const MessageBus = createMessageBus('TopicAnalysisModel');

export default class TopicAnalysisModel extends Model {
  public channelManager: any;
  public topicModel: any;
  public disconnect: any;

    // Override base class event
    override onUpdated = new OEvent();

    // Cache for expensive queries (5-second TTL)
    private keywordsCache = new Map<string, { data: any[]; timestamp: number }>();
    private subjectsCache = new Map<string, { data: any[]; timestamp: number }>();
    private readonly CACHE_TTL = 5000; // 5 seconds

    // Topic → subject idHashes (populated by createSubject, session-scoped)
    private topicSubjects = new Map<string, Set<string>>();

    // TopicKeywordDimension for O(1) keyword lookups (injected by AnalysisModule)
    private topicKeywordDimension: TopicKeywordDimension | null = null;

    // StoryFactory for Journal visibility (optional - injected by AnalysisModule)
    private storyFactory: StoryFactory | null = null;
    private subjectPlanIdHash: SHA256IdHash<Plan> | null = null;

    // CoreMemoryPlan for Memory visibility (optional - injected by AnalysisModule)
    private coreMemoryPlan: CoreMemoryPlan | null = null;

    constructor(channelManager: any, topicModel: any) {
        super();
        this.channelManager = channelManager;
        this.topicModel = topicModel;
    }

    /**
     * Set the TopicKeywordDimension for O(1) keyword indexing
     * Called by AnalysisModule during initialization
     */
    setTopicKeywordDimension(dimension: TopicKeywordDimension): void {
        this.topicKeywordDimension = dimension;
        MessageBus.send('debug', '[TopicAnalysisModel] TopicKeywordDimension set for O(1) keyword lookups');
    }

    /**
     * Get the TopicKeywordDimension (for external access if needed)
     */
    getTopicKeywordDimension(): TopicKeywordDimension | null {
        return this.topicKeywordDimension;
    }

    /**
     * Set the StoryFactory for Journal visibility
     * Called by AnalysisModule during initialization
     */
    async setStoryFactory(factory: StoryFactory): Promise<void> {
        this.storyFactory = factory;
        this.subjectPlanIdHash = await factory.registerPlan({
            id: 'SubjectsPlan',
            name: 'Subjects Plan',
            description: 'Creates and manages Subject objects from topic analysis',
            domain: 'analysis',
            demandPatterns: [{ keywords: ['subject', 'topic', 'analysis', 'keyword'] }],
            supplyPatterns: [{ keywords: ['subject', 'created', 'extracted', 'topic'] }]
        });
        MessageBus.send('debug', '[TopicAnalysisModel] StoryFactory set for Journal visibility');
    }

    /**
     * Set the CoreMemoryPlan for Memory visibility
     * Called by AnalysisModule during initialization
     */
    setMemoryPlan(plan: CoreMemoryPlan): void {
        this.coreMemoryPlan = plan;
        MessageBus.send('debug', '[TopicAnalysisModel] CoreMemoryPlan set for Memory visibility');
    }

    /**
     * Get instance owner for Story creation
     */
    private async getInstanceOwner(): Promise<SHA256IdHash<any>> {
        return getInstanceOwnerIdHash();
    }

    /**
     * Extract pure SHA256 hash from topicId (which may have ":name" suffix)
     * e.g., "abc123...def:LAMA" -> "abc123...def"
     */
    private extractTopicHash(topicId: string): string {
        if (typeof topicId === 'string' && topicId.includes(':')) {
            return topicId.split(':')[0];
        }
        return topicId;
    }

    /**
     * Get the participants hash for a topicId
     * postToChannel expects participants (SHA256Hash<HashGroup>), not channel (SHA256IdHash<ChannelInfo>)
     */
    private async getParticipantsForTopic(topicId: string): Promise<string | null> {
        try {
            const topic = await this.topicModel.findTopic(topicId);
            return topic?.participants || null;
        } catch (error) {
            MessageBus.send('alert', '[TopicAnalysisModel] Failed to get participants for topic:', topicId, error);
            return null;
        }
    }

    async init(): Promise<any> {
        this.state.assertCurrentState('Uninitialised');
        // No need to create a separate channel - we'll use existing conversation channels
        this.disconnect = this.channelManager.onUpdated(this.handleOnUpdated.bind(this));
        this.state.triggerEvent('init');
    }

    async shutdown(): Promise<any> {
        this.state.assertCurrentState('Initialised');
        if (this.disconnect) {
            this.disconnect();
        }
        this.state.triggerEvent('shutdown');
    }

    /**
     * Create a Subject object with embeddings
     * Delegates to createOrUpdateSubject() for consolidated logic including:
     * - Keyword creation
     * - Embedding generation and storage
     * - MeaningDimension HNSW indexing
     *
     * @param topicId - Topic ID hash
     * @param keywordTerms - Array of keyword terms (strings)
     * @param keywordCombination - Combination string for subject ID (legacy, unused)
     * @param description - Subject description
     * @param confidence - Confidence score (legacy, unused)
     */
    async createSubject(topicId: any, keywordTerms: string[], keywordCombination: any, description: any, confidence: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        // Extract the hash portion from topicId (format: "hash:name" or just "hash")
        const topicIdHash = this.extractTopicHash(topicId);

        MessageBus.send('debug', `[TopicAnalysisModel] createSubject: topicId=${topicId}, extracted hash=${topicIdHash}, keywords=${keywordTerms.join(', ')}`);

        // Delegate to consolidated Subject creation (handles keywords, embeddings, indexing)
        const result = await createOrUpdateSubject(
            topicIdHash,
            description || '',
            keywordTerms
        );

        // Track subject for this topic (in-session lookup)
        if (!this.topicSubjects.has(topicIdHash)) {
            this.topicSubjects.set(topicIdHash, new Set());
        }
        this.topicSubjects.get(topicIdHash)!.add(result.idHash);

        MessageBus.send('debug', `[TopicAnalysisModel] ✅ Created subject with embedding: ${result.idHash.substring(0, 16)}`);

        // Create Story for Journal visibility
        if (this.storyFactory && this.subjectPlanIdHash) {
            try {
                const owner = await this.getInstanceOwner();
                const titlePreview = (description || keywordTerms.join(', ')).slice(0, 50);
                const metadata = {
                    title: `Subject: ${titlePreview}`,
                    planId: this.subjectPlanIdHash,
                    planTypeName: 'SubjectsPlan',
                    owner,
                    instanceVersion: `instance-${Date.now()}`
                };
                await this.storyFactory.wrapExecution(metadata, async () => ({
                    result: result,
                    productHash: result.hash as unknown as SHA256Hash<OneObjectTypes>
                }));
                MessageBus.send('debug', `[TopicAnalysisModel] ✅ Story created for Journal visibility`);
            } catch (error) {
                MessageBus.send('error', '[TopicAnalysisModel] Failed to create Story:', error);
                // Non-fatal - subject was still created successfully
            }
        }

        // Create Memory for Memory visibility
        if (this.coreMemoryPlan) {
            try {
                await this.coreMemoryPlan.createMemory({
                    title: `Subject: ${keywordTerms.join(', ')}`,
                    sourceSubjects: [result.idHash],
                    facts: [{ statement: description || '', confidence: 1.0 }],
                    entities: keywordTerms.map(k => ({ name: k, type: 'concept' as const })),
                    relationships: [],
                    prose: description || '',
                    summary: (description || '').slice(0, 200),
                    topicId: topicIdHash  // For per-topic auto-export settings
                });
                MessageBus.send('debug', `[TopicAnalysisModel] ✅ Memory created for Memory visibility`);
            } catch (error) {
                MessageBus.send('error', '[TopicAnalysisModel] Failed to create Memory:', error);
                // Non-fatal - subject was still created successfully
            }
        }

        return { ...result.subject, idHash: result.idHash, hash: result.hash };
    }

    /**
     * Create a Keyword object in the topic's channel
     */
    async createKeyword(topicId: any, term: any, category: any, frequency: any, score: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const topicIdHash = this.extractTopicHash(topicId);
        const now = Date.now();
        const keywordObj = {
            $type$: 'Keyword' as const,
            term: term.toLowerCase().trim(),
            frequency: frequency || 1,
            subjects: [],
            score: score || undefined,
            createdAt: now,
            lastSeen: now
        };

        // CRITICAL: Store as versioned object FIRST - creates vheads file for ID hash lookups
        const result = await storeVersionedObject(keywordObj);
        MessageBus.send('debug', '[TopicAnalysisModel] ✅ Stored Keyword with idHash:', result.idHash, 'term:', keywordObj.term);

        // Index in TopicKeywordDimension for O(1) lookups
        if (this.topicKeywordDimension) {
            this.topicKeywordDimension.indexKeyword(topicIdHash, keywordObj as Keyword, result.idHash as SHA256IdHash<Keyword>);
        }

        // Post to the conversation's channel for sync
        const participants = await this.getParticipantsForTopic(topicId);
        if (participants) {
            await this.channelManager.postToChannel(participants, keywordObj);
        }

        return { ...keywordObj, idHash: result.idHash, hash: result.hash };
    }

    /**
     * Create a Keyword with subject references
     */
    async createKeywordWithSubjects(topicId: any, term: any, subjectIds: SHA256IdHash<Subject>[], frequency: any, score: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const topicIdHash = this.extractTopicHash(topicId);
        const now = Date.now();
        const keywordObj = {
            $type$: 'Keyword' as const,
            term: term.toLowerCase().trim(),
            frequency: frequency || 1,
            subjects: subjectIds || [] as SHA256IdHash<Subject>[],
            score: score || undefined,
            createdAt: now,
            lastSeen: now
        };

        // CRITICAL: Store as versioned object FIRST - creates vheads file for ID hash lookups
        const result = await storeVersionedObject(keywordObj);
        MessageBus.send('debug', '[TopicAnalysisModel] ✅ Stored Keyword with subjects, idHash:', result.idHash, 'term:', keywordObj.term);

        // Index in TopicKeywordDimension for O(1) lookups
        if (this.topicKeywordDimension) {
            this.topicKeywordDimension.indexKeyword(topicIdHash, keywordObj as Keyword, result.idHash as SHA256IdHash<Keyword>);
        }

        // Post to the conversation's channel for sync
        const participantsForSubjects = await this.getParticipantsForTopic(topicId);
        if (participantsForSubjects) {
            await this.channelManager.postToChannel(participantsForSubjects, keywordObj);
        }

        return { ...keywordObj, idHash: result.idHash, hash: result.hash };
    }

    /**
     * Add or update a keyword for a topic
     */
    async addKeyword(topicId: any, term: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const topicIdHash = this.extractTopicHash(topicId);
        const normalizedTerm = term.toLowerCase().trim();

        // Fetch existing keyword directly by ID hash (term is the ID)
        const keywordIdHash = await calculateIdHashOfObj({ $type$: 'Keyword', term: normalizedTerm } as any);

        let existing;
        try {
            const result = await getObjectByIdHash(keywordIdHash);
            existing = result.obj;  // Extract .obj from result
        } catch (error) {
            // Keyword doesn't exist yet
            existing = null;
        }

        if (existing) {
            // Update frequency
            const now = Date.now();
            const updatedKeyword = {
                ...existing,
                $type$: 'Keyword' as const,
                frequency: (existing.frequency || 0) + 1,
                lastSeen: now,
                // Ensure timestamps are integers (fix migration issues)
                createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now
            };

            // Store updated version FIRST
            await storeVersionedObject(updatedKeyword);

            // Index in TopicKeywordDimension for O(1) lookups
            if (this.topicKeywordDimension) {
                this.topicKeywordDimension.indexKeyword(topicIdHash, updatedKeyword as Keyword, keywordIdHash as SHA256IdHash<Keyword>);
            }

            // Post to actual channel
            const participants = await this.getParticipantsForTopic(topicId);
            if (participants) {
                await this.channelManager.postToChannel(participants, updatedKeyword);
            }
            return updatedKeyword;
        }

        // Create new keyword (createKeyword handles dimension indexing)
        return await this.createKeyword(topicId, term, 'general', 1, 1.0);
    }

    /**
     * Add or update a keyword linked to a specific subject
     * This enforces the rule: all keywords must belong to a subject
     * @param topicId - Topic ID
     * @param term - Keyword term
     * @param subjectIdHash - SHA256IdHash of the Subject this keyword belongs to
     */
    async addKeywordToSubject(topicId: any, term: any, subjectIdHash: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const topicIdHash = this.extractTopicHash(topicId);
        MessageBus.send('debug', '[TopicAnalysisModel] 🔍 addKeywordToSubject called:', { topicId, term, subjectIdHash });

        if (!subjectIdHash) {
            throw new Error('Subject ID hash is required - keywords must be linked to subjects');
        }

        const normalizedTerm = term.toLowerCase().trim();

        // Fetch existing keyword directly by ID hash (term is the ID)
        const keywordIdHash = await calculateIdHashOfObj({ $type$: 'Keyword', term: normalizedTerm } as any);

        let existing;
        try {
            const result = await getObjectByIdHash(keywordIdHash);
            existing = result.obj;  // Extract .obj from result
        } catch (error) {
            // Keyword doesn't exist yet
            existing = null;
        }

        if (existing) {
            // Update frequency and link to subject if not already linked
            // CRITICAL: Preserve $type$ when updating (can be lost during retrieval)
            const now = Date.now();
            const updatedKeyword = {
                ...existing,
                $type$: 'Keyword' as const,
                frequency: (existing.frequency || 0) + 1,
                lastSeen: now,
                subjects: existing.subjects || [],
                // Ensure timestamps are integers (fix migration issues)
                createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now
            };
            if (!updatedKeyword.subjects.includes(subjectIdHash)) {
                updatedKeyword.subjects.push(subjectIdHash);
                MessageBus.send('debug', '[TopicAnalysisModel] ✅ Added subject ID hash to existing keyword:', { term: normalizedTerm, subjectIdHash, subjects: updatedKeyword.subjects });
            } else {
                MessageBus.send('debug', '[TopicAnalysisModel] ℹ️  Subject ID hash already in keyword:', { term: normalizedTerm, subjectIdHash });
            }

            // Store updated version FIRST
            await storeVersionedObject(updatedKeyword);

            // Index in TopicKeywordDimension for O(1) lookups
            if (this.topicKeywordDimension) {
                this.topicKeywordDimension.indexKeyword(topicIdHash, updatedKeyword as Keyword, keywordIdHash as SHA256IdHash<Keyword>);
            }

            // Post to actual channel
            const participants1 = await this.getParticipantsForTopic(topicId);
            if (participants1) {
                await this.channelManager.postToChannel(participants1, updatedKeyword);
            }
            return updatedKeyword;
        }

        // Create new keyword linked to subject
        // IMPORTANT: subjects field is a bag of SHA256IdHash references
        const now = Date.now();
        const keywordObj = {
            $type$: 'Keyword' as const,
            term: normalizedTerm,
            frequency: 1,
            subjects: [subjectIdHash], // Bag of Subject ID hashes
            score: 1.0,
            createdAt: now,
            lastSeen: now
        };

        // Store FIRST before posting to channel
        const result = await storeVersionedObject(keywordObj);

        MessageBus.send('debug', '[TopicAnalysisModel] ✅ Created new keyword with subject:', { term: normalizedTerm, topicId, subjectIdHash, subjects: keywordObj.subjects, idHash: result.idHash });

        // Index in TopicKeywordDimension for O(1) lookups
        if (this.topicKeywordDimension) {
            this.topicKeywordDimension.indexKeyword(topicIdHash, keywordObj as Keyword, result.idHash as SHA256IdHash<Keyword>);
        }

        // Post to actual channel
        const participants2 = await this.getParticipantsForTopic(topicId);
        if (participants2) {
            await this.channelManager.postToChannel(participants2, keywordObj);
        }
        return { ...keywordObj, idHash: result.idHash, hash: result.hash };
    }

    /**
     * Unarchive a subject
     * Note: Subject no longer has archived/lastSeen metadata (moved to Story/Assembly)
     * This method is deprecated and will be removed
     */
    async unarchiveSubject(topicId: any, subjectId: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        // Subject no longer has metadata fields like archived/lastSeen
        // This functionality should be handled at Story/Assembly level
        throw new Error('unarchiveSubject is deprecated - metadata is in Story/Assembly, not Subject');
    }

    /**
     * Create a Summary for a Subject, optionally within a Topic.
     * Summary identity is subject only.
     *
     * @param subjectIdHash - The Subject being summarized
     * @param topicId - The Topic scope (optional - undefined for document ingestion)
     * @param prose - The LLM-generated summary prose
     * @returns Stored Summary with idHash
     */
    async createSummary(subjectIdHash: string, topicId: string | undefined, prose: string): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const topicIdHash = topicId ? this.extractTopicHash(topicId) : undefined;

        const summaryObj: any = {
            $type$: 'Summary' as const,
            subject: subjectIdHash,
            prose
        };
        if (topicIdHash) {
            summaryObj.topic = topicIdHash;
        }

        // Store as versioned object - same identity = replacement
        const result = await storeVersionedObject(summaryObj);
        MessageBus.send('debug', '[TopicAnalysisModel] ✅ Stored Summary for subject:', subjectIdHash, 'idHash:', result.idHash);

        // Post to the conversation's channel for sync (only for chat contexts)
        if (topicId) {
            const participants = await this.getParticipantsForTopic(topicId);
            if (participants) {
                await this.channelManager.postToChannel(participants, summaryObj);
            }
        }

        return { ...summaryObj, idHash: result.idHash, hash: result.hash };
    }

    /**
     * Manually populate the subjects cache (bypasses channel query)
     * Used after creating subjects to avoid race condition with channel propagation
     */
    setCachedSubjects(topicId: any, subjects: Subject[]): void {
        MessageBus.send('debug', `[TopicAnalysisModel] Priming subjects cache for topic ${topicId} with ${subjects.length} subjects`);
        this.subjectsCache.set(topicId, {
            data: subjects,
            timestamp: Date.now()
        });
    }

    /**
     * Manually populate the keywords cache (bypasses channel query)
     * Used after creating keywords to avoid race condition with channel propagation
     */
    setCachedKeywords(topicId: any, keywords: Keyword[]): void {
        MessageBus.send('debug', `[TopicAnalysisModel] Priming keywords cache for topic ${topicId} with ${keywords.length} keywords`);
        this.keywordsCache.set(topicId, {
            data: keywords,
            timestamp: Date.now()
        });
    }

    /**
     * Get all subjects for a topic (via reverse map query)
     */
    async getSubjects(topicId: any, queryOptions = {}): Promise<Subject[]> {
        this.state.assertCurrentState('Initialised');

        const cached = this.subjectsCache.get(topicId);
        if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
            return cached.data;
        }

        const topicIdHash = this.extractTopicHash(topicId);

        // Query subjects via object reverse map (not ID reverse map, since topics is not an ID property)
        let subjectIdHashes: string[];
        try {
            const entries = await getOnlyLatestReferencingObjsHashAndId(topicIdHash as any, 'Subject');
            subjectIdHashes = entries.map(e => e.idHash as string);
        } catch {
            // Reverse map query fails for non-hash topic IDs (e.g. "lama") — fall back to in-session map
            const inSession = this.topicSubjects.get(topicIdHash);
            subjectIdHashes = inSession ? [...inSession] : [];
        }
        MessageBus.send('debug', `[TopicAnalysisModel] getSubjects: found ${subjectIdHashes.length} subjects for topic ${topicIdHash.substring(0, 16)}`);

        const subjectResults = await Promise.all(
            subjectIdHashes.map(async (idHash) => {
                try {
                    const result = await getObjectByIdHash(idHash as any);
                    if (result?.obj) {
                        return { ...result.obj as any, idHash };
                    }
                } catch {
                    // Subject may not exist or be corrupted - skip
                }
                return null;
            })
        );
        const subjects: Subject[] = subjectResults.filter((s): s is Subject => s !== null);

        // Populate in-memory map for createSubject deduplication
        if (!this.topicSubjects.has(topicIdHash)) {
            this.topicSubjects.set(topicIdHash, new Set());
        }
        for (const subject of subjects) {
            const subjectWithHash = subject as Subject & { idHash?: string };
            if (subjectWithHash.idHash) {
                this.topicSubjects.get(topicIdHash)!.add(subjectWithHash.idHash);
            }
        }

        this.subjectsCache.set(topicId, { data: subjects, timestamp: Date.now() });
        return subjects;
    }

    /**
     * Get all keywords for a topic
     */
    async getKeywords(topicId: any, queryOptions = {}): Promise<Keyword[]> {
        this.state.assertCurrentState('Initialised');

        MessageBus.send('debug', `[TopicAnalysisModel] getKeywords called for topic: ${topicId}`);

        // Check cache
        const cached = this.keywordsCache.get(topicId);
        if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
            MessageBus.send('debug', `[TopicAnalysisModel] Returning ${cached.data.length} cached keywords`);
            return cached.data;
        }

        // WORKAROUND: Extract keywords from subjects instead of direct channel query
        // retrieveAllKeywords() hangs on multiChannelObjectIterator - likely malformed Keyword object
        const analysisRoom = new TopicAnalysisRoom(topicId, this.channelManager, this.topicModel);
        const subjects = await analysisRoom.retrieveAllSubjects();
        MessageBus.send('debug', `[TopicAnalysisModel] Found ${subjects.length} subjects for topic: ${topicId}`);

        // Collect unique keyword ID hashes from all subjects
        const keywordIdSet = new Set<string>();
        for (const subject of subjects) {
            if (subject.keywords && Array.isArray(subject.keywords)) {
                for (const keywordId of subject.keywords) {
                    keywordIdSet.add(keywordId);
                }
            }
        }

        // Fetch actual keyword objects by ID hash in parallel
        let missingKeywordCount = 0;
        const keywordResults = await Promise.all(
            [...keywordIdSet].map(async (keywordId) => {
                try {
                    const result = await getObjectByIdHash(keywordId as any);
                    const obj = result?.obj as any;
                    if (obj && obj.$type$ === 'Keyword') {
                        return { ...obj, idHash: keywordId } as Keyword & { idHash: string };
                    }
                } catch (error: any) {
                    if (error?.code === 'SB-READ2' && error?.type === 'vheads') {
                        missingKeywordCount++;
                        MessageBus.send('debug', `[TopicAnalysisModel] Skipping missing keyword ${keywordId.substring(0, 8)}...`);
                    } else {
                        MessageBus.send('error', `[TopicAnalysisModel] Failed to fetch keyword ${keywordId}:`, error);
                    }
                }
                return null;
            })
        );
        const keywords = keywordResults.filter((k): k is Keyword & { idHash: string } => k !== null);

        if (missingKeywordCount > 0) {
            MessageBus.send('debug', `[TopicAnalysisModel] ⚠️  Skipped ${missingKeywordCount} missing keywords (likely from old subjects)`);
        }

        // Cache the result
        this.keywordsCache.set(topicId, {
            data: keywords,
            timestamp: Date.now()
        });

        return keywords;
    }

    /**
     * Get all topic IDs
     * Used for cross-topic analysis and proposal generation
     */
    async getAllTopics(): Promise<string[]> {
        this.state.assertCurrentState('Initialised');

        MessageBus.send('debug', '[TopicAnalysisModel] getAllTopics called');

        // Get all topics from TopicModel
        const allTopics = await this.topicModel.topics.all();

        MessageBus.send('debug', '[TopicAnalysisModel] Found topics:', {
            topicCount: allTopics?.length || 0
        });

        // Return topic ID hashes (computed from Topic objects in parallel)
        const topicIds = await Promise.all(
            (allTopics || []).map((topic: any) => calculateIdHashOfObj(topic as Topic))
        );
        return topicIds;
    }

    /**
     * Get all subjects across all topics
     * Used for global keyword aggregation and cross-topic analysis
     */
    async getAllSubjects(): Promise<any[]> {
        this.state.assertCurrentState('Initialised');

        MessageBus.send('debug', '[TopicAnalysisModel] getAllSubjects called');

        // Get all topics from TopicModel
        const allTopics = await this.topicModel.topics.all();

        MessageBus.send('debug', '[TopicAnalysisModel] Found topics:', {
            topicCount: allTopics?.length || 0
        });

        // Aggregate subjects from all topics
        const allSubjects: any[] = [];

        for (const topic of allTopics || []) {
            try {
                const topicIdHash = await calculateIdHashOfObj(topic as Topic);
                const topicDisplayName = (topic as any).displayName ?? (topic as any).originalName ?? topicIdHash.substring(0, 16);
                const topicSubjects: any = await this.getSubjects(topicIdHash);
                if (Array.isArray(topicSubjects)) {
                    // Add topic context to each subject for reference
                    const subjectsWithTopic = topicSubjects.map(s => ({
                        ...s,
                        topicId: topicIdHash,
                        topicName: topicDisplayName
                    }));
                    allSubjects.push(...subjectsWithTopic);
                }
            } catch (err) {
                const topicIdHash = await calculateIdHashOfObj(topic as Topic);
                const topicDisplayName = (topic as any).displayName ?? (topic as any).originalName ?? topicIdHash.substring(0, 16);
                MessageBus.send('error', '[TopicAnalysisModel] Error getting subjects for topic:', topicDisplayName, err);
            }
        }

        MessageBus.send('debug', '[TopicAnalysisModel] Retrieved all subjects:', {
            topicCount: allTopics?.length || 0,
            totalSubjects: allSubjects.length
        });

        return allSubjects;
    }

    /**
     * Get all keywords across all topics
     * Used for global keyword aggregation and statistics
     */
    async getAllKeywords(): Promise<any[]> {
        this.state.assertCurrentState('Initialised');

        MessageBus.send('debug', '[TopicAnalysisModel] getAllKeywords called');

        // Get all topics from TopicModel
        const allTopics = await this.topicModel.topics.all();

        MessageBus.send('debug', '[TopicAnalysisModel] Found topics:', {
            topicCount: allTopics?.length || 0
        });

        // Aggregate keywords from all topics
        const allKeywords: any[] = [];

        for (const topic of allTopics || []) {
            try {
                const topicIdHash = await calculateIdHashOfObj(topic as Topic);
                const topicDisplayName = (topic as any).displayName ?? (topic as any).originalName ?? topicIdHash.substring(0, 16);
                const topicKeywords: any = await this.getKeywords(topicIdHash);
                if (Array.isArray(topicKeywords)) {
                    // Add topic context to each keyword for reference
                    const keywordsWithTopic = topicKeywords.map(k => ({
                        ...k,
                        topicId: topicIdHash,
                        topicName: topicDisplayName
                    }));
                    allKeywords.push(...keywordsWithTopic);
                }
            } catch (err) {
                const topicIdHash = await calculateIdHashOfObj(topic as Topic);
                const topicDisplayName = (topic as any).displayName ?? (topic as any).originalName ?? topicIdHash.substring(0, 16);
                MessageBus.send('error', '[TopicAnalysisModel] Error getting keywords for topic:', topicDisplayName, err);
            }
        }

        MessageBus.send('debug', '[TopicAnalysisModel] Retrieved all keywords:', {
            topicCount: allTopics?.length || 0,
            totalKeywords: allKeywords.length
        });

        return allKeywords;
    }

    /**
     * Get a single keyword by term
     * Uses proper ONE.core channel retrieval instead of direct storage access
     */
    async getKeywordByTerm(topicId: any, term: string): Promise<any | null> {
        this.state.assertCurrentState('Initialised');

        const normalizedTerm = term.toLowerCase().trim();

        // Use ONE.core's channel-based retrieval - same path as storage
        const room = new TopicAnalysisRoom(topicId, this.channelManager, this.topicModel);
        const allKeywords: any = await (room as any).retrieveAllKeywords();

        // Find the keyword by term
        const keyword = allKeywords.find((k: any) => k.term === normalizedTerm);

        MessageBus.send('debug', '[TopicAnalysisModel] Keyword lookup via channel:', {
            term: normalizedTerm,
            totalKeywords: allKeywords.length,
            sampleKeywords: allKeywords.slice(0, 3).map((k: any) => k.term),
            found: !!keyword
        });

        return keyword || null;
    }

    /**
     * Find subjects that contain a specific keyword
     * This enables subject lookup from keywords
     */
    async findSubjectsByKeyword(topicId: any, keyword: any): Promise<any[]> {
        this.state.assertCurrentState('Initialised');

        const normalizedKeyword = keyword.toLowerCase().trim();
        const subjects: any = await this.getSubjects(topicId);

        // Find all subjects that have this keyword
        const matchingSubjects = subjects.filter((subject: any) =>
            subject.keywords?.some((k: any) => k.toLowerCase() === normalizedKeyword)
        );

        MessageBus.send('debug', '[TopicAnalysisModel] Found subjects by keyword:', {
            topicId,
            keyword: normalizedKeyword,
            matchCount: matchingSubjects.length
        });

        return matchingSubjects;
    }

    /**
     * Get the keyword object and its associated subjects
     */
    async getKeywordWithSubjects(topicId: any, term: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        const normalizedTerm = term.toLowerCase().trim();
        const keywords: any = await this.getKeywords(topicId);
        const keyword = keywords.find((k: any) => k.term === normalizedTerm);

        if (!keyword) {
            return null;
        }

        // Get subjects associated with this keyword
        const subjectKeywordCombinations = keyword.subjects || [];
        const allSubjects: any = await this.getSubjects(topicId);
        const associatedSubjects = allSubjects.filter((s: any) =>
            subjectKeywordCombinations.includes(s.keywordCombination)
        );

        return {
            ...keyword,
            associatedSubjects
        };
    }

    /**
     * Get summaries for a topic
     */
    async getSummaries(topicId: any, queryOptions = {}): Promise<unknown> {
        this.state.assertCurrentState('Initialised');

        // Use TopicAnalysisRoom to retrieve summaries
        const analysisRoom = new TopicAnalysisRoom(topicId, this.channelManager, this.topicModel);
        const summaries: any = await (analysisRoom as any).retrieveAllSummaries();

        MessageBus.send('debug', '[TopicAnalysisModel] Retrieved summaries:', {
            topicId,
            summaryCount: summaries.length,
            latestVersion: summaries.length > 0 ? summaries[0].version : null
        });

        return summaries;
    }

    /**
     * Get current summary for a topic (highest version)
     */
    async getCurrentSummary(topicId: any): Promise<any> {
        this.state.assertCurrentState('Initialised');

        // Use TopicAnalysisRoom to retrieve the latest summary directly
        const analysisRoom = new TopicAnalysisRoom(topicId, this.channelManager, this.topicModel);
        const summary: any = await (analysisRoom as any).retrieveLatestSummary();

        MessageBus.send('debug', '[TopicAnalysisModel] Retrieved current summary:', {
            topicId,
            found: !!summary,
            version: summary?.version,
            contentLength: summary?.content?.length
        });

        return summary;
    }

    /**
     * Iterator for subjects
     */
    async *subjectsIterator(topicId: any, queryOptions = {}) {
        this.state.assertCurrentState('Initialised');

        const subjects: any = await this.getSubjects(topicId, queryOptions);
        for (const subject of subjects) {
            yield subject;
        }
    }

    /**
     * Iterator for keywords
     */
    async *keywordsIterator(topicId: any, queryOptions = {}) {
        this.state.assertCurrentState('Initialised');

        const keywords: any = await this.getKeywords(topicId, queryOptions);
        for (const keyword of keywords) {
            yield keyword;
        }
    }

    /**
     * Find keyword by term in a topic
     */
    async findKeywordByTerm(topicId: any, term: any): Promise<any> {
        this.state.assertCurrentState('Initialised');
        const normalizedTerm = term.toLowerCase().trim();

        for await (const keyword of this.keywordsIterator(topicId)) {
            if (keyword.term === normalizedTerm) {
                return keyword;
            }
        }

        return null;
    }

    /**
     * Get or create keyword
     */
    async getOrCreateKeyword(topicId: any, term: any, category = null, frequency = 1, score = 0): Promise<unknown> {
        const existingKeyword: any = await this.findKeywordByTerm(topicId, term);

        if (existingKeyword) {
            return existingKeyword;
        }

        return await this.createKeyword(topicId, term, category, frequency, score);
    }

    /**
     * Handle channel updates
     */
    async handleOnUpdated(_channelInfoIdHash: any, channelId: any, _channelOwner: any, timeOfEarliestChange: any): Promise<any> {
        // Emit update for any channel that might contain our analysis objects
        this.onUpdated.emit(timeOfEarliestChange);
    }

    /**
     * Get SubjectDescription for a subject within a topic.
     * SubjectDescription groups Story objects (provenance) per subject per topic.
     *
     * @param topicId - Topic ID (may include ":name" suffix), or undefined for document ingestion
     * @param subjectIdHash - SHA256IdHash of the Subject
     * @returns SubjectDescription object with stories array, or null if not found
     */
    async getSubjectDescription(topicId: string | undefined, subjectIdHash: string): Promise<any | null> {
        const topicIdHash = topicId ? this.extractTopicHash(topicId) : undefined;

        const descIdObj: any = {
            $type$: 'SubjectDescription' as const,
            subject: subjectIdHash
        };
        if (topicIdHash) {
            descIdObj.topic = topicIdHash;
        }
        const descIdHash = await calculateIdHashOfObj(descIdObj as any);

        try {
            const result = await getObjectByIdHash(descIdHash);
            return { ...result.obj as any, idHash: descIdHash };
        } catch {
            return null;
        }
    }

    /**
     * Append Story idHashes to a SubjectDescription.
     * Creates SubjectDescription if it doesn't exist yet.
     *
     * @param topicId - Topic ID (may include ":name" suffix), or undefined for document ingestion
     * @param subjectIdHash - SHA256IdHash of the Subject
     * @param storyIdHashes - Array of Story SHA256IdHash strings to append
     */
    async updateSubjectDescription(topicId: string | undefined, subjectIdHash: string, storyIdHashes: string[]): Promise<any> {
        const topicIdHash = topicId ? this.extractTopicHash(topicId) : undefined;

        // Try to load existing SubjectDescription
        const existing = await this.getSubjectDescription(topicId, subjectIdHash);

        const existingStories: string[] = existing?.stories || [];
        const mergedStories = [...existingStories, ...storyIdHashes];

        const descObj: any = {
            $type$: 'SubjectDescription',
            subject: subjectIdHash,
            stories: mergedStories
        };
        if (topicIdHash) {
            descObj.topic = topicIdHash;
        }

        const result = await storeVersionedObject(descObj);
        MessageBus.send('debug', `[TopicAnalysisModel] Updated SubjectDescription: subject=${subjectIdHash.substring(0, 8)}, topic=${topicIdHash?.substring(0, 8) || 'none'}, stories=${mergedStories.length}`);
        return { ...descObj, idHash: result.idHash, hash: result.hash };
    }

    /**
     * @deprecated Summary is now per-subject, not per-topic.
     * Use createSummary(subjectIdHash, topicId, prose) instead.
     * This method is kept for API compatibility but throws an error.
     */
    async updateSummary(_topicId: any, _updateContent: any, _confidence = 0.8): Promise<unknown> {
        throw new Error('updateSummary is deprecated - Summary is now per-subject. Use createSummary(subjectIdHash, topicId, prose)');
    }
}