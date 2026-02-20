// packages/one.knowledge/src/extractors/Extractor.test.ts
import { describe, it, expect } from 'vitest';
import type { Extractor } from './Extractor.js';
import type { Artifact, ArtifactType } from '../types/artifact.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';
import { DEFAULT_EXTRACTION_CONFIG } from './types.js';

describe('Extractor interface', () => {
    // Create a mock implementation to test the interface
    class MockTextExtractor implements Extractor {
        readonly supportedTypes: readonly ArtifactType[] = ['text', 'document'];

        async extract(
            artifact: Artifact,
            content: Blob | string,
            config?: Partial<ExtractionConfig>
        ): Promise<ExtractionResult> {
            const mergedConfig = { ...DEFAULT_EXTRACTION_CONFIG, ...config };
            const startTime = Date.now();

            // Simulate extraction
            const textContent = typeof content === 'string'
                ? content
                : await content.text();

            const keywords = textContent.split(/\s+/)
                .slice(0, mergedConfig.maxKeywords)
                .map(word => ({
                    normalizedForm: word.toLowerCase(),
                    displayForm: word,
                    type: 'concept' as const,
                    language: 'en'
                }));

            return {
                keywords,
                subjects: [{
                    keywords: keywords.slice(0, 3).map(k => k.normalizedForm),
                    description: 'Extracted subject'
                }],
                summary: mergedConfig.generateSummary ? {
                    title: 'Summary',
                    content: textContent.slice(0, 100),
                    keyPoints: ['Key point 1']
                } : undefined,
                embedding: mergedConfig.generateEmbedding ? [0.1, 0.2, 0.3] : [],
                metadata: {
                    extractor: 'MockTextExtractor',
                    durationMs: Date.now() - startTime,
                    model: mergedConfig.llmModel
                }
            };
        }
    }

    it('should define supportedTypes as readonly array', () => {
        const extractor = new MockTextExtractor();
        expect(extractor.supportedTypes).toContain('text');
        expect(extractor.supportedTypes).toContain('document');
        // TypeScript should prevent: extractor.supportedTypes.push('image')
    });

    it('should extract from string content', async () => {
        const extractor = new MockTextExtractor();
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'text',
            mimeType: 'text/plain'
        };

        const result = await extractor.extract(artifact, 'Hello world test content');

        expect(result.keywords.length).toBeGreaterThan(0);
        expect(result.subjects.length).toBeGreaterThan(0);
        expect(result.metadata.extractor).toBe('MockTextExtractor');
    });

    it('should extract from Blob content', async () => {
        const extractor = new MockTextExtractor();
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'document',
            mimeType: 'text/plain'
        };
        const blob = new Blob(['Blob content here'], { type: 'text/plain' });

        const result = await extractor.extract(artifact, blob);

        expect(result.keywords.length).toBeGreaterThan(0);
    });

    it('should respect config options', async () => {
        const extractor = new MockTextExtractor();
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'text',
            mimeType: 'text/plain'
        };

        const result = await extractor.extract(artifact, 'word1 word2 word3 word4 word5', {
            maxKeywords: 2,
            generateSummary: false,
            generateEmbedding: false
        });

        expect(result.keywords.length).toBeLessThanOrEqual(2);
        expect(result.summary).toBeUndefined();
        expect(result.embedding).toHaveLength(0);
    });

    it('should include duration in metadata', async () => {
        const extractor = new MockTextExtractor();
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'text',
            mimeType: 'text/plain'
        };

        const result = await extractor.extract(artifact, 'test');

        expect(result.metadata.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should pass llmModel to metadata when configured', async () => {
        const extractor = new MockTextExtractor();
        const artifact: Artifact = {
            contentHash: 'abc123' as any,
            type: 'text',
            mimeType: 'text/plain'
        };

        const result = await extractor.extract(artifact, 'test', {
            llmModel: 'gpt-4-turbo'
        });

        expect(result.metadata.model).toBe('gpt-4-turbo');
    });
});
