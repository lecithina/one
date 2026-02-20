// packages/one.knowledge/src/extractors/ImageExtractor.ts
/**
 * ImageExtractor - Extracts knowledge from image content
 *
 * Uses a vision-capable LLM to describe the image, then delegates
 * to TextExtractor for keyword/subject/summary extraction.
 *
 * Pattern: Image -> VisionLLM description -> TextExtractor pipeline
 */

import type { Artifact, ArtifactType } from '../types/artifact.js';
import type {
    ExtractionResult,
    ExtractionConfig
} from './types.js';
import type { Extractor } from './Extractor.js';
import type { TextExtractor } from './TextExtractor.js';

/**
 * Vision provider interface for multimodal LLM image description
 */
export interface VisionProvider {
    /**
     * Generate a text description of an image
     * @param image - The image blob to describe
     * @returns Text description of the image content
     */
    describeImage(image: Blob): Promise<string>;
}

/**
 * ImageExtractor - Implements Extractor interface for image content
 *
 * Extracts knowledge from images by:
 * 1. Using vision provider to generate text description
 * 2. Delegating to TextExtractor for keyword/subject/summary extraction
 */
export class ImageExtractor implements Extractor {
    readonly supportedTypes: readonly ArtifactType[] = ['image'] as const;

    constructor(
        private readonly visionProvider: VisionProvider,
        private readonly textExtractor: TextExtractor
    ) {}

    /**
     * Extract knowledge from image content
     */
    async extract(
        artifact: Artifact,
        content: Blob | string,
        config?: Partial<ExtractionConfig>
    ): Promise<ExtractionResult> {
        const startTime = Date.now();

        // Convert content to Blob if needed
        const imageBlob = typeof content === 'string'
            ? new Blob([content], { type: artifact.mimeType })
            : content;

        // Get vision description of the image
        const description = await this.visionProvider.describeImage(imageBlob);

        // Create synthetic text artifact for the text extractor
        const syntheticArtifact: Artifact = {
            contentHash: artifact.contentHash,
            type: 'text',
            mimeType: 'text/plain'
        };

        // Delegate to text extractor for knowledge extraction
        const textResult = await this.textExtractor.extract(
            syntheticArtifact,
            description,
            config
        );

        // Build combined metadata
        const totalDuration = Date.now() - startTime;
        const notes: string[] = [`Vision description: ${description}`];

        // Preserve notes from text extractor
        if (textResult.metadata.notes) {
            notes.push(...textResult.metadata.notes);
        }

        return {
            keywords: textResult.keywords,
            subjects: textResult.subjects,
            summary: textResult.summary,
            embedding: textResult.embedding,
            metadata: {
                extractor: 'ImageExtractor',
                durationMs: totalDuration,
                model: textResult.metadata.model,
                notes
            }
        };
    }
}
