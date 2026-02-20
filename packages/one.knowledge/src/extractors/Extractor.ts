// packages/one.knowledge/src/extractors/Extractor.ts
/**
 * Extractor interface
 *
 * Base interface for all knowledge extractors that process
 * artifacts and extract structured knowledge elements.
 */

import type { Artifact, ArtifactType } from '../types/artifact.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';

/**
 * Interface for knowledge extractors
 *
 * Extractors transform raw artifact content into structured knowledge:
 * - Keywords with semantic types
 * - Subjects (coherent topics)
 * - Summaries
 * - Embeddings
 *
 * Each extractor specializes in specific artifact types (text, image, audio, etc.)
 */
export interface Extractor {
    /**
     * Artifact types this extractor can process
     *
     * Readonly to prevent runtime modification
     */
    readonly supportedTypes: readonly ArtifactType[];

    /**
     * Extract knowledge from artifact content
     *
     * @param artifact - The artifact metadata
     * @param content - The raw content (Blob for binary, string for text)
     * @param config - Optional configuration overrides
     * @returns Extracted keywords, subjects, summary, and embedding
     */
    extract(
        artifact: Artifact,
        content: Blob | string,
        config?: Partial<ExtractionConfig>
    ): Promise<ExtractionResult>;
}
