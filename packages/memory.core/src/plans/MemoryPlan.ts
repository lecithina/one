/**
 * MemoryPlan - CRUD operations for Memory objects
 *
 * Handles creation, retrieval, and updates of Memory documents.
 * After creating a Memory, updates source subjects to reference it.
 * Integrates with StoryFactory for journal/audit trail visibility.
 */

import type { Memory, Fact, Entity, Relationship } from '../types/Memory.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { OneObjectTypes } from '@refinio/one.core-exp/lib/recipes.js';
import type { StoryFactory, ExecutionMetadata, OperationResult, Plan } from '@refinio/api/plan-system';

/**
 * Auto-export interface (from MemoryAutoExportPlan)
 */
export interface AutoExportPlan {
    autoExport(
        memoryHash: string,
        memoryIdHash: string,
        options?: { sign?: boolean }
    ): Promise<{
        memoryHash: string;
        memoryIdHash: string;
        filename: string;
        exports: Array<{ directory: string; success: boolean; filePath?: string; error?: string }>;
        totalSuccess: number;
        totalFailed: number;
    }>;
}

export interface MemoryPlanDependencies {
    storeVersionedObject: (obj: any) => Promise<{ idHash: string; hash: string }>;
    getObjectByIdHash: (idHash: string) => Promise<{ obj: any } | undefined>;
    getInstanceOwner: () => Promise<string>;  // Returns Person IdHash
    subjectsPlan: {
        addMemoryToSubject: (subjectIdHash: string, memoryIdHash: string) => Promise<void>;
    };
    /** Optional: list all Memory IdHashes (platform-specific implementation) */
    listMemoryIdHashes?: () => Promise<string[]>;
    /** Optional: Auto-export plan for exporting memories to safe locations */
    autoExportPlan?: AutoExportPlan;
    /** Optional: Check if auto-export is enabled for a specific topic (respects per-topic overrides) */
    isAutoExportEnabled?: (topicId?: string) => Promise<boolean>;
}

/**
 * Optional dependencies for embedding generation
 */
export interface MemoryEmbeddingDependencies {
    /** MeaningDimension for semantic embedding generation and indexing */
    meaningDimension?: {
        /** Generate embedding vector for text */
        generateEmbedding(text: string): Promise<number[]>;
        /** Index embedding in HNSW for fast search */
        indexEmbedding(objectHash: string, embedding: number[], text: string): Promise<void>;
        /** Check if embedding provider is available */
        hasEmbeddingProvider(): boolean;
    };
    /** Embedding model name for tracking */
    embeddingModel?: string;
}

export class MemoryPlan {
    static readonly PLAN_ID = 'MemoryPlan';
    static readonly PLAN_NAME = 'Memory Plan';
    static readonly PLAN_DESCRIPTION = 'Creates and manages Memory objects with journal tracking';
    static readonly PLAN_DOMAIN = 'memory';

    private storyFactory: StoryFactory | null = null;
    private planIdHash: SHA256IdHash<Plan> | null = null;
    private embeddingDeps: MemoryEmbeddingDependencies = {};

    constructor(private deps: MemoryPlanDependencies) {}

    /**
     * Set embedding dependencies for automatic embedding generation
     */
    setEmbeddingDependencies(deps: MemoryEmbeddingDependencies): void {
        this.embeddingDeps = { ...this.embeddingDeps, ...deps };
    }

    /**
     * Generate embedding text from title and summary
     * Uses title + summary for concise semantic representation (prose is often too long)
     */
    private buildEmbeddingText(title: string, summary?: string): string {
        return summary ? `${title} ${summary}` : title;
    }

    /**
     * Index embedding in HNSW for fast semantic search
     */
    private async indexEmbedding(idHash: string, embedding: number[], title: string, summary?: string): Promise<void> {
        const meaningDimension = this.embeddingDeps.meaningDimension;
        if (!embedding || !meaningDimension?.indexEmbedding) return;

        const embeddingText = this.buildEmbeddingText(title, summary);
        try {
            await meaningDimension.indexEmbedding(idHash, embedding, embeddingText);
            console.log('[MemoryPlan] Indexed embedding for:', idHash.substring(0, 16));
        } catch (error) {
            console.warn('[MemoryPlan] Failed to index embedding:', error);
        }
    }

    /**
     * Set the StoryFactory and register the Plan ONE object.
     */
    async setStoryFactory(factory: StoryFactory): Promise<void> {
        this.storyFactory = factory;
        this.planIdHash = await factory.registerPlan({
            id: MemoryPlan.PLAN_ID,
            name: MemoryPlan.PLAN_NAME,
            description: MemoryPlan.PLAN_DESCRIPTION,
            domain: MemoryPlan.PLAN_DOMAIN,
            demandPatterns: [
                { keywords: ['memory', 'knowledge', 'extraction'] },
                { keywords: ['subject', 'fact', 'entity'] }
            ],
            supplyPatterns: [
                { keywords: ['memory', 'created', 'stored'] },
                { keywords: ['knowledge', 'facts', 'entities'] }
            ]
        });
        console.log(`[MemoryPlan] Registered Plan with hash: ${this.planIdHash.substring(0, 8)}...`);
    }

    /**
     * Get the Plan's real SHA256IdHash (must be initialized first)
     */
    getPlanIdHash(): SHA256IdHash<Plan> {
        if (!this.planIdHash) {
            throw new Error('[MemoryPlan] Plan not registered - call setStoryFactory first');
        }
        return this.planIdHash;
    }

    /**
     * Create a new Memory from subjects
     */
    async createMemory(params: {
        title: string;
        sourceSubjects: string[];
        facts: Fact[];
        entities: Entity[];
        relationships: Relationship[];
        prose: string;
        summary?: string;
        relatedSubjects?: string[];
        embedding?: number[];
        /** Optional topic ID for per-topic auto-export settings */
        topicId?: string;
    }): Promise<{ idHash: string; memory: Memory }> {
        const author = await this.deps.getInstanceOwner();

        // Generate embedding if not provided and meaningDimension is available
        let embedding = params.embedding;
        let embeddingModel: string | undefined;
        const meaningDimension = this.embeddingDeps.meaningDimension;

        if (!embedding && meaningDimension?.hasEmbeddingProvider?.()) {
            const embeddingText = this.buildEmbeddingText(params.title, params.summary);
            try {
                embedding = await meaningDimension.generateEmbedding(embeddingText);
                embeddingModel = this.embeddingDeps.embeddingModel || 'nomic-embed-text-v1.5';
                console.log('[MemoryPlan] Generated embedding for:', params.title.slice(0, 50));
            } catch (error) {
                console.warn('[MemoryPlan] Failed to generate embedding:', error);
                // Continue without embedding - not fatal
            }
        }

        const memory: any = {
            $type$: 'Memory',
            title: params.title,
            author,
            facts: params.facts,
            entities: params.entities,
            relationships: params.relationships,
            prose: params.prose,
            sourceSubjects: params.sourceSubjects,
            summary: params.summary,
            relatedSubjects: params.relatedSubjects,
            embedding
        };

        // Add embeddingModel if embedding was generated
        if (embedding && embeddingModel) {
            memory.embeddingModel = embeddingModel;
        }

        // If StoryFactory is set, wrap with wrapExecution for journal entry
        if (this.storyFactory) {
            const titlePreview = params.title.length > 40
                ? params.title.substring(0, 40) + '...'
                : params.title;
            const metadata: ExecutionMetadata = {
                title: `Memory created: "${titlePreview}"`,
                planId: this.getPlanIdHash(),
                planTypeName: MemoryPlan.PLAN_ID,
                owner: author as SHA256IdHash<any>,
                instanceVersion: `instance-${Date.now()}`
            };

            const execResult = await this.storyFactory.wrapExecution(
                metadata,
                async (): Promise<OperationResult<{ idHash: string; memory: Memory }>> => {
                    const storeResult = await this.deps.storeVersionedObject(memory);

                    // Index embedding in HNSW for fast semantic search
                    if (embedding) {
                        await this.indexEmbedding(storeResult.idHash, embedding, params.title, params.summary);
                    }

                    // Update all source subjects to reference this memory
                    for (const subjectIdHash of params.sourceSubjects) {
                        await this.deps.subjectsPlan.addMemoryToSubject(subjectIdHash, storeResult.idHash);
                    }

                    return {
                        result: { idHash: storeResult.idHash, memory },
                        productHash: storeResult.hash as unknown as SHA256Hash<OneObjectTypes>
                    };
                }
            );

            console.log(`[MemoryPlan] Created memory with Story: ${execResult.storyId?.toString().substring(0, 8)}...`);

            // Auto-export to safe locations (fire and forget - don't block on export)
            if (this.deps.autoExportPlan) {
                this.autoExportMemory(execResult.result.idHash, execResult.result.memory, params.topicId);
            }

            return execResult.result;
        }

        // Fallback: no StoryFactory, no journal entry
        const result = await this.deps.storeVersionedObject(memory);

        // Index embedding in HNSW for fast semantic search
        if (embedding) {
            await this.indexEmbedding(result.idHash, embedding, params.title, params.summary);
        }

        // Update all source subjects to reference this memory
        for (const subjectIdHash of params.sourceSubjects) {
            await this.deps.subjectsPlan.addMemoryToSubject(subjectIdHash, result.idHash);
        }

        // Auto-export to safe locations (fire and forget - don't block on export)
        if (this.deps.autoExportPlan) {
            this.autoExportMemory(result.idHash, memory, params.topicId);
        }

        return { idHash: result.idHash, memory };
    }

    /**
     * Auto-export memory to safe locations (non-blocking).
     * Logs errors but doesn't throw - export failure shouldn't break memory creation.
     * Respects per-topic auto-export settings if topicId is provided.
     */
    private autoExportMemory(idHash: string, memory: Memory, topicId?: string): void {
        if (!this.deps.autoExportPlan) return;

        // Check if auto-export is enabled (respects per-topic overrides)
        const checkAndExport = async () => {
            // If isAutoExportEnabled callback is provided, check it
            if (this.deps.isAutoExportEnabled) {
                const enabled = await this.deps.isAutoExportEnabled(topicId);
                if (!enabled) {
                    console.log(`[MemoryPlan] Auto-export disabled for topic ${topicId?.substring(0, 8) || 'global'}`);
                    return;
                }
            }

            // Get hash from idHash (they're the same for initial creation)
            // Note: For proper hash, we'd need to get it from the store result
            const result = await this.deps.autoExportPlan!.autoExport(idHash, idHash);
            if (result.totalSuccess > 0) {
                console.log(`[MemoryPlan] Auto-exported "${memory.title}" to ${result.totalSuccess} location(s)`);
            }
            if (result.totalFailed > 0) {
                console.warn(`[MemoryPlan] Auto-export failed for ${result.totalFailed} location(s)`);
            }
        };

        checkAndExport().catch(error => {
            console.error('[MemoryPlan] Auto-export error:', error);
        });
    }

    /**
     * Get a Memory by IdHash
     */
    async getMemory(idHash: string): Promise<Memory | undefined> {
        const result = await this.deps.getObjectByIdHash(idHash);
        return result?.obj as Memory | undefined;
    }

    /**
     * Update a Memory with new fields
     */
    async updateMemory(params: {
        idHash: string;
        updates: {
            summary?: string;
            relatedSubjects?: string[];
            embedding?: number[];
        };
    }): Promise<{ idHash: string; memory: Memory }> {
        const existing = await this.getMemory(params.idHash);
        if (!existing) {
            throw new Error(`Memory not found: ${params.idHash}`);
        }

        const updated: Memory = {
            ...existing,
            summary: params.updates.summary ?? existing.summary,
            relatedSubjects: params.updates.relatedSubjects ?? existing.relatedSubjects,
            embedding: params.updates.embedding ?? existing.embedding
        };

        const result = await this.deps.storeVersionedObject(updated);

        // Auto-export to safe locations on update
        if (this.deps.autoExportPlan) {
            this.autoExportMemory(result.idHash, updated);
        }

        return { idHash: result.idHash, memory: updated };
    }

    /**
     * List all memories with summary data for UI display
     */
    async listMemories(params?: { limit?: number }): Promise<{
        memories: Array<{
            idHash: string;
            title: string;
            summary?: string;
            factsCount: number;
            entitiesCount: number;
            sourceSubjects: string[];
            createdAt?: number;
        }>;
        total: number;
    }> {
        // Use platform-specific implementation if available
        if (this.deps.listMemoryIdHashes) {
            const idHashes = await this.deps.listMemoryIdHashes();
            const memories: Array<{
                idHash: string;
                title: string;
                summary?: string;
                factsCount: number;
                entitiesCount: number;
                sourceSubjects: string[];
                createdAt?: number;
            }> = [];

            for (const idHash of idHashes) {
                const memory = await this.getMemory(idHash);
                if (memory) {
                    memories.push({
                        idHash,
                        title: memory.title,
                        summary: memory.summary,
                        factsCount: memory.facts?.length || 0,
                        entitiesCount: memory.entities?.length || 0,
                        sourceSubjects: memory.sourceSubjects || [],
                        createdAt: undefined // Memory objects don't have createdAt, would need version map
                    });
                }
            }

            // Apply limit if specified
            const limited = params?.limit ? memories.slice(0, params.limit) : memories;

            return {
                memories: limited,
                total: memories.length
            };
        }

        // Fallback: no listing capability
        return { memories: [], total: 0 };
    }
}
