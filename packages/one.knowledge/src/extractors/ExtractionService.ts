// packages/one.knowledge/src/extractors/ExtractionService.ts
/**
 * ExtractionService - Orchestrator for the extraction pipeline
 *
 * Routes extraction requests to the appropriate extractor based on artifact type.
 * Provides a factory function for creating a fully-wired service with all extractors.
 */

import type { Artifact, ArtifactType } from '../types/artifact.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';
import type { Extractor } from './Extractor.js';
import type { LLMProvider, EmbeddingProvider } from './TextExtractor.js';
import type { VisionProvider } from './ImageExtractor.js';
import type { TranscriptionProvider } from './AudioExtractor.js';
import { TextExtractor } from './TextExtractor.js';
import { ImageExtractor } from './ImageExtractor.js';
import { AudioExtractor } from './AudioExtractor.js';

/**
 * Dependencies for ExtractionService
 */
export interface ExtractionServiceDependencies {
    /** Map of artifact types to their extractors */
    extractors: Map<ArtifactType, Extractor>;
}

/**
 * ExtractionService - Orchestrates the extraction pipeline
 *
 * Selects the appropriate extractor based on artifact type and delegates
 * extraction to it. Extractors can be registered dynamically.
 */
export class ExtractionService {
    private readonly extractors: Map<ArtifactType, Extractor>;

    constructor(deps: ExtractionServiceDependencies) {
        this.extractors = new Map(deps.extractors);
    }

    /**
     * Register an extractor for all its supported types
     *
     * If an extractor is already registered for a type, it will be replaced.
     *
     * @param extractor - The extractor to register
     */
    registerExtractor(extractor: Extractor): void {
        for (const type of extractor.supportedTypes) {
            this.extractors.set(type, extractor);
        }
    }

    /**
     * Extract knowledge from an artifact
     *
     * Routes to the appropriate extractor based on artifact type.
     *
     * @param artifact - The artifact metadata
     * @param content - The raw content (Blob for binary, string for text)
     * @param config - Optional configuration overrides
     * @returns Extracted keywords, subjects, summary, and embedding
     * @throws Error if no extractor is registered for the artifact type
     */
    async extract(
        artifact: Artifact,
        content: Blob | string,
        config?: Partial<ExtractionConfig>
    ): Promise<ExtractionResult> {
        const extractor = this.extractors.get(artifact.type);

        if (!extractor) {
            throw new Error(`No extractor registered for artifact type: ${artifact.type}`);
        }

        return extractor.extract(artifact, content, config);
    }
}

/**
 * Factory function to create a fully-wired ExtractionService
 *
 * Creates all extractors with their dependencies and registers them
 * with the service.
 *
 * @param deps - Provider dependencies for all extractors
 * @returns Fully-wired ExtractionService
 */
export function createExtractionService(deps: {
    llmProvider: LLMProvider;
    embeddingProvider: EmbeddingProvider;
    visionProvider: VisionProvider;
    transcriptionProvider: TranscriptionProvider;
}): ExtractionService {
    // Create the base text extractor
    const textExtractor = new TextExtractor(
        deps.llmProvider,
        deps.embeddingProvider
    );

    // Create image extractor (delegates to text extractor)
    const imageExtractor = new ImageExtractor(
        deps.visionProvider,
        textExtractor
    );

    // Create audio extractor (delegates to text extractor)
    const audioExtractor = new AudioExtractor(
        deps.transcriptionProvider,
        textExtractor
    );

    // Build the extractors map
    // TextExtractor handles: text, document
    // ImageExtractor handles: image
    // AudioExtractor handles: audio, video (for audio track transcription)
    const extractors = new Map<ArtifactType, Extractor>([
        ['text', textExtractor],
        ['document', textExtractor],
        ['image', imageExtractor],
        ['audio', audioExtractor],
        ['video', audioExtractor]
    ]);

    return new ExtractionService({ extractors });
}
