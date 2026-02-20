/**
 * SemanticDimension - HNSW-backed semantic similarity dimension
 *
 * Provides semantic similarity queries using HNSW approximate nearest neighbor search.
 * This is a dimension like time (when), space (where), or identity (who) -
 * "meaning" (semantic similarity) is another dimension for multidimensional queries.
 *
 * Separation of concerns:
 * - Meaning (meaning.core): Generates embeddings
 * - SemanticDimension (cube.core): HNSW indexing and similarity search
 *
 * Implements DimensionInstance and SerializableDimension interfaces for
 * integration with cube.core's dimensional query system.
 */

import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {storeUnversionedObject, getObject} from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import {getAllEntries} from '@refinio/one.core-exp/lib/reverse-map-query.js';

import type {
    MeaningNode,
    MeaningDimensionValue,
    MeaningCriterion,
    MeaningQueryResult,
    DistanceMetric,
    HNSWConfig
} from '@refinio/meaning.core';
import {
    EMBEDDING_DIMENSIONS,
    EMBEDDING_MODEL,
    validateEmbedding,
    DEFAULT_HNSW_CONFIG
} from '@refinio/meaning.core';
import type {Meaning} from '@refinio/meaning.core';

import type {Dimension, SerializableDimension} from '../types/CubeTypes.js';
import {HNSWIndex} from '../vector-index/index.js';

/**
 * Configuration for SemanticDimension
 */
export interface SemanticDimensionConfig {
    /** Optional Meaning instance for text-based operations */
    meaning?: Meaning;
    /** Distance metric for similarity */
    metric?: DistanceMetric;
    /** HNSW index configuration */
    hnswConfig?: Partial<HNSWConfig>;
}

/**
 * SemanticDimension - Semantic similarity dimension implementation
 *
 * Implements DimensionInstance interface for cube.core integration.
 * Uses HNSW for approximate nearest neighbor search.
 */
export class SemanticDimension implements SerializableDimension {
    readonly dimensionName = 'meaning';

    private dimensionHash?: SHA256Hash<Dimension>;
    private initialized = false;
    private hnswIndex: HNSWIndex;
    private readonly metric: DistanceMetric;
    private meaning?: Meaning;

    constructor(config: SemanticDimensionConfig = {}) {
        this.metric = config.metric ?? 'cosine';
        this.meaning = config.meaning;

        // Initialize HNSW index with standard dimensions (768)
        this.hnswIndex = new HNSWIndex(
            EMBEDDING_DIMENSIONS,
            this.metric,
            config.hnswConfig ?? DEFAULT_HNSW_CONFIG
        );
    }

    /**
     * Set the Meaning instance for text-based operations
     */
    setMeaning(meaning: Meaning): void {
        this.meaning = meaning;
    }

    /**
     * Initialize the dimension (register recipes, rebuild index)
     */
    async init(): Promise<void> {
        if (this.initialized) return;

        // Create the "meaning" Dimension object
        const dimension = {
            $type$: 'Dimension',
            name: 'meaning',
            dataType: 'object' as const,
            standard: true,
            shared: true,
            packageName: 'cube.core'
        };

        const result = await storeUnversionedObject(dimension);
        this.dimensionHash = result.hash as SHA256Hash<Dimension>;

        // Rebuild index from stored MeaningNodes
        await this.rebuildIndex();

        this.initialized = true;
    }

    /**
     * Get the dimension hash
     */
    async getDimensionHash(): Promise<SHA256Hash<Dimension>> {
        if (!this.initialized) {
            throw new Error('SemanticDimension not initialized. Call init() first.');
        }
        return this.dimensionHash!;
    }

    // ========================================================================
    // Semantic indexing and query methods
    // ========================================================================

    /**
     * Index an object with an embedding
     *
     * @param objectHash - Hash of the object to index
     * @param embedding - The embedding vector (must be 768 dimensions)
     * @param sourceText - Optional source text
     */
    async indexEmbedding(
        objectHash: SHA256Hash,
        embedding: number[],
        sourceText?: string
    ): Promise<SHA256Hash<MeaningDimensionValue>> {
        if (!this.initialized) {
            throw new Error('SemanticDimension not initialized. Call init() first.');
        }

        // Validate embedding (must be 768 dimensions)
        validateEmbedding(embedding, EMBEDDING_DIMENSIONS);

        // Create MeaningNode
        const meaningNode: MeaningNode = {
            $type$: 'MeaningNode',
            embedding,
            model: EMBEDDING_MODEL,
            dimensions: EMBEDDING_DIMENSIONS,
            sourceText,
            contentType: 'text'
        };

        const nodeResult = await storeUnversionedObject(meaningNode);
        const meaningNodeHash = nodeResult.hash as SHA256Hash<MeaningNode>;

        // Create MeaningDimensionValue
        const dimValue: MeaningDimensionValue = {
            $type$: 'MeaningDimensionValue',
            dimensionHash: this.dimensionHash!,
            meaningNodeHash,
            created: Date.now()
        };

        const dimValueResult = await storeUnversionedObject(dimValue);

        // Add to in-memory index
        this.hnswIndex.add(objectHash, meaningNodeHash, embedding);

        return dimValueResult.hash as SHA256Hash<MeaningDimensionValue>;
    }

    /**
     * Index an object with text (requires Meaning instance)
     *
     * @param objectHash - Hash of the object to index
     * @param text - Text to embed
     */
    async indexText(
        objectHash: SHA256Hash,
        text: string
    ): Promise<SHA256Hash<MeaningDimensionValue>> {
        if (!this.meaning) {
            throw new Error(
                'No Meaning instance configured. Use indexEmbedding() with pre-computed embedding, ' +
                'or provide a Meaning instance in constructor or via setMeaning().'
            );
        }

        const embedding = await this.meaning.generateEmbedding(text);
        return this.indexEmbedding(objectHash, embedding, text);
    }

    /**
     * Query by text (requires Meaning instance)
     */
    async queryByText(
        text: string,
        k: number,
        threshold?: number
    ): Promise<MeaningQueryResult[]> {
        if (!this.meaning) {
            throw new Error(
                'No Meaning instance configured. Use queryWithScores() with pre-computed embedding, ' +
                'or provide a Meaning instance in constructor or via setMeaning().'
            );
        }

        const embedding = await this.meaning.generateEmbedding(text);
        return this.queryWithScores({embedding, k, threshold});
    }

    /**
     * Query with full results including similarity scores
     */
    async queryWithScores(criterion: MeaningCriterion): Promise<MeaningQueryResult[]> {
        if (!this.initialized) {
            throw new Error('SemanticDimension not initialized. Call init() first.');
        }

        validateEmbedding(criterion.embedding, EMBEDDING_DIMENSIONS);

        return this.hnswIndex.search(
            criterion.embedding,
            criterion.k,
            criterion.threshold
        );
    }

    /**
     * Generate embedding for text without indexing (requires Meaning instance)
     * Returns the raw embedding vector for external storage.
     *
     * @param text - Text to embed
     * @returns 768-dimensional embedding vector
     * @throws Error if no Meaning instance configured
     */
    async generateEmbedding(text: string): Promise<number[]> {
        if (!this.meaning) {
            throw new Error(
                'No Meaning instance configured. Cannot generate embeddings.'
            );
        }
        return this.meaning.generateEmbedding(text);
    }

    /**
     * Check if embedding generation is available
     */
    hasEmbeddingProvider(): boolean {
        return !!this.meaning?.hasProvider();
    }

    /**
     * Check if an object is already indexed
     */
    isIndexed(objectHash: SHA256Hash): boolean {
        return this.hnswIndex.has(objectHash);
    }

    /**
     * Get index size
     */
    getIndexSize(): number {
        return this.hnswIndex.size();
    }

    /**
     * Get embedding dimensions (always 768 for nomic-embed-text-v1.5)
     */
    getDimensions(): number {
        return EMBEDDING_DIMENSIONS;
    }

    // ========================================================================
    // SerializableDimension interface methods
    // ========================================================================

    /**
     * Serialize index state for persistence
     */
    serialize(): string {
        return this.hnswIndex.serialize();
    }

    /**
     * Restore index from serialized state
     */
    deserialize(json: string): void {
        this.hnswIndex = HNSWIndex.deserialize(json);
    }

    /**
     * Get current entry count (for SerializableDimension)
     */
    getEntryCount(): number {
        return this.hnswIndex.size();
    }

    // ========================================================================
    // Private methods
    // ========================================================================

    /**
     * Rebuild index from stored MeaningNodes
     */
    private async rebuildIndex(): Promise<void> {
        try {
            // Get all MeaningDimensionValues for this dimension
            const dimValues = await getAllEntries(
                this.dimensionHash!,
                'MeaningDimensionValue'
            );

            for (const dimValueHash of dimValues) {
                try {
                    const dimValue = await getObject(dimValueHash) as MeaningDimensionValue;
                    if (!dimValue) continue;

                    const meaningNode = await getObject(dimValue.meaningNodeHash) as MeaningNode;
                    if (!meaningNode) continue;

                    // Validate embedding dimensions
                    if (meaningNode.embedding.length !== EMBEDDING_DIMENSIONS) {
                        console.warn(
                            `Skipping MeaningNode with invalid dimensions: ${meaningNode.embedding.length} (expected ${EMBEDDING_DIMENSIONS})`
                        );
                        continue;
                    }

                    // Get CubeObjects that reference this dimension value via reverse map
                    const cubeObjects = await getAllEntries(dimValueHash, 'CubeObject');

                    for (const cubeObjectHash of cubeObjects) {
                        this.hnswIndex.add(
                            cubeObjectHash,
                            dimValue.meaningNodeHash,
                            meaningNode.embedding
                        );
                    }
                } catch (err) {
                    // Skip entries that can't be loaded
                    continue;
                }
            }
        } catch (err) {
            // No entries yet, empty index is fine
        }
    }
}
