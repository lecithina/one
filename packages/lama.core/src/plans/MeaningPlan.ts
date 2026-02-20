/**
 * MeaningPlan - Platform-agnostic plan for semantic similarity operations
 *
 * Wraps cube.core's SemanticDimension to provide a clean interface for
 * semantic search, indexing, and similarity queries via MCP.
 *
 * This is a dimension plan - meaning is a dimension like time or space.
 * Closeness in meaning space = semantic similarity.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { OneVersionedObjectTypes } from '@refinio/one.core-exp/lib/recipes.js';
import { getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { EMBEDDING_MODEL, EMBEDDING_DIMENSIONS } from '@refinio/meaning.core';

// Types will be resolved at runtime
export type SemanticDimension = any;
export type EmbeddingProvider = any;
export type MeaningQueryResult = any;

// ============================================================================
// Request/Response Types
// ============================================================================

export interface IndexTextRequest {
    /** Hash of the object to index */
    objectHash: string;
    /** Text content to embed and index */
    text: string;
}

export interface IndexTextResponse {
    success: boolean;
    /** Hash of the created MeaningDimensionValue */
    dimensionValueHash?: string;
    error?: string;
}

export interface IndexEmbeddingRequest {
    /** Hash of the object to index */
    objectHash: string;
    /** Pre-computed embedding vector */
    embedding: number[];
    /** Optional source text for re-embedding */
    sourceText?: string;
}

export interface IndexEmbeddingResponse {
    success: boolean;
    dimensionValueHash?: string;
    error?: string;
}

export interface QueryByTextRequest {
    /** Text to find similar content for */
    text: string;
    /** Number of results to return */
    k?: number;
    /** Minimum similarity threshold (0-1) */
    threshold?: number;
}

export interface QueryByTextResponse {
    success: boolean;
    results?: Array<{
        objectHash: string;
        similarity: number;
    }>;
    error?: string;
}

export interface QueryByEmbeddingRequest {
    /** Embedding vector to search with */
    embedding: number[];
    /** Number of results to return */
    k?: number;
    /** Minimum similarity threshold (0-1) */
    threshold?: number;
}

export interface QueryByEmbeddingResponse {
    success: boolean;
    results?: Array<{
        objectHash: string;
        meaningNodeHash: string;
        similarity: number;
    }>;
    error?: string;
}

export interface GetSimilarRequest {
    /** Hash of object to find similar items for */
    objectHash: string;
    /** Number of results to return */
    k?: number;
    /** Minimum similarity threshold (0-1) */
    threshold?: number;
}

export interface GetSimilarResponse {
    success: boolean;
    results?: Array<{
        objectHash: string;
        similarity: number;
    }>;
    error?: string;
}

export interface GetStatusRequest {
    // No parameters
}

export interface GetStatusResponse {
    success: boolean;
    data?: {
        initialized: boolean;
        model: string;
        dimensions: number;
        indexSize: number;
        hasProvider: boolean;
    };
    error?: string;
}

export interface EmbedTextRequest {
    /** Text to embed (returns embedding without indexing) */
    text: string;
}

export interface EmbedTextResponse {
    success: boolean;
    embedding?: number[];
    error?: string;
}

// ============================================================================
// MeaningPlan Implementation
// ============================================================================

/**
 * MeaningPlan - Semantic similarity operations for MCP
 *
 * Provides:
 * - indexText: Index object by text content
 * - indexEmbedding: Index object with pre-computed embedding
 * - queryByText: Find similar objects by text
 * - queryByEmbedding: Find similar objects by embedding
 * - getSimilar: Find objects similar to a given object
 * - embedText: Get embedding for text (without indexing)
 * - getStatus: Get dimension status and statistics
 */
export class MeaningPlan {
    static get name(): string {
        return 'meaning';
    }
    static get description(): string {
        return 'Semantic similarity search - find content by meaning, not just keywords';
    }
    static get version(): string {
        return '1.0.0';
    }

    private semanticDimension: SemanticDimension | null = null;
    private embeddingProvider: EmbeddingProvider | null = null;

    constructor(semanticDimension?: SemanticDimension, embeddingProvider?: EmbeddingProvider) {
        this.semanticDimension = semanticDimension || null;
        this.embeddingProvider = embeddingProvider || null;
    }

    /**
     * Set the SemanticDimension after initialization
     */
    setDimension(semanticDimension: SemanticDimension, embeddingProvider?: EmbeddingProvider): void {
        this.semanticDimension = semanticDimension;
        if (embeddingProvider) {
            this.embeddingProvider = embeddingProvider;
        }
    }

    /**
     * Index an object by its text content
     *
     * Embeds the text and stores the embedding with the object.
     * Requires embeddingProvider to be configured.
     */
    async indexText(request: IndexTextRequest): Promise<IndexTextResponse> {
        try {
            if (!this.semanticDimension) {
                throw new Error('MeaningDimension not initialized');
            }

            const hash = await this.semanticDimension.indexText(
                request.objectHash as SHA256Hash,
                request.text
            );

            return {
                success: true,
                dimensionValueHash: hash
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Index an object with a pre-computed embedding
     *
     * Use this when you already have the embedding vector.
     */
    async indexEmbedding(request: IndexEmbeddingRequest): Promise<IndexEmbeddingResponse> {
        try {
            if (!this.semanticDimension) {
                throw new Error('MeaningDimension not initialized');
            }

            const hash = await this.semanticDimension.indexEmbedding(
                request.objectHash as SHA256Hash,
                request.embedding,
                request.sourceText
            );

            return {
                success: true,
                dimensionValueHash: hash
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Find objects semantically similar to query text
     *
     * Embeds the query and finds nearest neighbors.
     * Requires embeddingProvider to be configured.
     */
    async queryByText(request: QueryByTextRequest): Promise<QueryByTextResponse> {
        try {
            if (!this.semanticDimension) {
                throw new Error('MeaningDimension not initialized');
            }

            const results = await this.semanticDimension.queryByText(
                request.text,
                request.k ?? 10,
                request.threshold
            );

            return {
                success: true,
                results: results.map((r: MeaningQueryResult) => ({
                    objectHash: r.objectHash,
                    similarity: r.similarity
                }))
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Find objects similar to a query embedding
     *
     * Use this when you already have the query embedding.
     */
    async queryByEmbedding(request: QueryByEmbeddingRequest): Promise<QueryByEmbeddingResponse> {
        try {
            if (!this.semanticDimension) {
                throw new Error('MeaningDimension not initialized');
            }

            const results = await this.semanticDimension.queryWithScores({
                embedding: request.embedding,
                k: request.k ?? 10,
                threshold: request.threshold
            });

            return {
                success: true,
                results: results.map((r: MeaningQueryResult) => ({
                    objectHash: r.objectHash,
                    meaningNodeHash: r.meaningNodeHash,
                    similarity: r.similarity
                }))
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Find objects similar to a given indexed object
     *
     * Looks up the object's embedding and finds nearest neighbors.
     */
    async getSimilar(request: GetSimilarRequest): Promise<GetSimilarResponse> {
        try {
            if (!this.semanticDimension) {
                throw new Error('MeaningDimension not initialized');
            }

            // Check if object is indexed
            if (!this.semanticDimension.isIndexed(request.objectHash as SHA256Hash)) {
                return {
                    success: false,
                    error: `Object ${request.objectHash} is not indexed in meaning dimension`
                };
            }

            // Get the object's embedding from the index
            // This requires accessing the internal index - may need to add a method
            // For now, return error indicating this needs the embedding
            return {
                success: false,
                error: 'getSimilar requires the object embedding. Use queryByEmbedding with the object\'s embedding instead.'
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Get embedding for text without indexing
     *
     * Useful for getting query embeddings or checking embeddings.
     * Requires embeddingProvider to be configured.
     */
    async embedText(request: EmbedTextRequest): Promise<EmbedTextResponse> {
        try {
            if (!this.embeddingProvider) {
                throw new Error('EmbeddingProvider not configured. Cannot embed text.');
            }

            const embedding = await this.embeddingProvider.embed(request.text);

            return {
                success: true,
                embedding
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Search memories using semantic similarity.
     * Returns subjects with their keywords and descriptions, ranked by similarity.
     * Used by AI to deliberately retrieve past context.
     */
    async search_memories(params: {
        query: string;
        limit?: number;
    }): Promise<{
        success: boolean;
        results?: Array<{ keywords: string[]; description: string; similarity: number }>;
        error?: string;
    }> {
        try {
            if (!this.semanticDimension) {
                throw new Error('SemanticDimension not initialized');
            }

            const queryResult = await this.semanticDimension.queryByText(
                params.query,
                params.limit ?? 5,
                0.5 // Lower threshold for tool calls — AI asked explicitly
            );

            if (!queryResult || queryResult.length === 0) {
                return { success: true, results: [] };
            }

            const results = await Promise.all(
                queryResult.map(async (r: MeaningQueryResult) => {
                    try {
                        const subjectResult = await getObjectByIdHash(
                            r.objectHash as SHA256IdHash<OneVersionedObjectTypes>
                        );
                        const subject = subjectResult?.obj as any;
                        if (!subject) return null;

                        // Resolve keywords in parallel
                        const keywords: string[] = [];
                        if (subject.keywords?.length) {
                            const kwResults = await Promise.all(
                                (subject.keywords as SHA256IdHash<OneVersionedObjectTypes>[]).map(
                                    async (kwId) => {
                                        try {
                                            const kwResult =
                                                await getObjectByIdHash(kwId);
                                            return (kwResult?.obj as any)
                                                ?.term as string | undefined;
                                        } catch {
                                            return undefined;
                                        }
                                    }
                                )
                            );
                            for (const term of kwResults) {
                                if (term) keywords.push(term);
                            }
                        }

                        return {
                            keywords,
                            description:
                                subject.description || subject.summary || '',
                            similarity: r.similarity
                        };
                    } catch {
                        return null;
                    }
                })
            );

            return {
                success: true,
                results: results.filter(
                    (r): r is NonNullable<typeof r> => r !== null
                )
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Get tool definitions for plan registry.
     * These are discovered by PlanRegistry and exposed to LLMs via
     * getOpenAITools() (native function calling) and
     * getToolDescriptionsForLLM() (text prompt injection).
     */
    getToolDefinitions(): Array<{
        name: string;
        description: string;
        inputSchema: {
            type: string;
            properties: Record<
                string,
                { type: string; description: string; default?: unknown }
            >;
            required: string[];
        };
    }> {
        return [
            {
                name: 'search_memories',
                description:
                    'Search your memory for past conversations, documents, and knowledge by meaning. ' +
                    'Use when the user asks about past topics, references something discussed before, ' +
                    'or when you need more context.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        query: {
                            type: 'string',
                            description:
                                'Natural language description of what to find'
                        },
                        limit: {
                            type: 'number',
                            description:
                                'Maximum results to return (default: 5)'
                        }
                    },
                    required: ['query']
                }
            }
        ];
    }

    /**
     * Get dimension status and statistics
     */
    async getStatus(_request: GetStatusRequest): Promise<GetStatusResponse> {
        try {
            if (!this.semanticDimension) {
                return {
                    success: true,
                    data: {
                        initialized: false,
                        model: 'none',
                        dimensions: 0,
                        indexSize: 0,
                        hasProvider: false
                    }
                };
            }

            return {
                success: true,
                data: {
                    initialized: true,
                    model: EMBEDDING_MODEL,  // Standard model (nomic-embed-text-v1.5)
                    dimensions: this.semanticDimension.getDimensions?.() ?? EMBEDDING_DIMENSIONS,
                    indexSize: this.semanticDimension.getIndexSize?.() ?? 0,
                    hasProvider: this.semanticDimension.hasEmbeddingProvider?.() ?? false
                }
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : String(error)
            };
        }
    }
}
