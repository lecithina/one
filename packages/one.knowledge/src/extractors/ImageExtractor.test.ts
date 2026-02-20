// packages/one.knowledge/src/extractors/ImageExtractor.test.ts
/**
 * Tests for ImageExtractor
 *
 * Uses mocked vision provider and text extractor to test image extraction logic.
 * Pattern: Image -> VisionLLM description -> TextExtractor pipeline
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ImageExtractor } from './ImageExtractor.js';
import type { VisionProvider } from './ImageExtractor.js';
import type { TextExtractor } from './TextExtractor.js';
import type { Artifact } from '../types/artifact.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';

// Mock vision provider for testing
function createMockVisionProvider(description: string = 'A photo of a sunset over the ocean with golden clouds.'): VisionProvider {
    return {
        describeImage: vi.fn(async (_image: Blob) => description)
    };
}

// Mock text extractor for testing
function createMockTextExtractor(result?: Partial<ExtractionResult>): TextExtractor {
    const defaultResult: ExtractionResult = {
        keywords: [
            { normalizedForm: 'sunset', displayForm: 'Sunset', type: 'entity', language: 'en' },
            { normalizedForm: 'ocean', displayForm: 'Ocean', type: 'entity', language: 'en' },
            { normalizedForm: 'golden', displayForm: 'Golden', type: 'attribute', language: 'en' }
        ],
        subjects: [
            { keywords: ['sunset', 'ocean'], description: 'Scenic ocean sunset' }
        ],
        summary: {
            title: 'Ocean Sunset',
            content: 'A beautiful sunset over the ocean.',
            keyPoints: ['Golden clouds', 'Ocean view']
        },
        embedding: [0.1, 0.2, 0.3],
        metadata: {
            extractor: 'TextExtractor',
            durationMs: 50,
            model: 'test-model'
        }
    };

    return {
        supportedTypes: ['text'] as const,
        extract: vi.fn(async () => ({ ...defaultResult, ...result }))
    } as unknown as TextExtractor;
}

// Helper to create test image artifact
function createTestImageArtifact(): Artifact {
    return {
        contentHash: 'image-hash-123' as any,
        type: 'image',
        mimeType: 'image/jpeg'
    };
}

// Helper to create test image blob
function createTestImageBlob(): Blob {
    return new Blob(['fake image data'], { type: 'image/jpeg' });
}

describe('ImageExtractor', () => {
    let visionProvider: VisionProvider;
    let textExtractor: TextExtractor;
    let extractor: ImageExtractor;

    beforeEach(() => {
        visionProvider = createMockVisionProvider();
        textExtractor = createMockTextExtractor();
        extractor = new ImageExtractor(visionProvider, textExtractor);
    });

    describe('constructor', () => {
        it('should create extractor with providers', () => {
            expect(extractor).toBeInstanceOf(ImageExtractor);
        });

        it('should have supportedTypes as readonly array with image', () => {
            expect(extractor.supportedTypes).toContain('image');
            expect(extractor.supportedTypes).toEqual(['image']);
        });
    });

    describe('extract()', () => {
        describe('vision description', () => {
            it('should call vision provider with image blob', async () => {
                const artifact = createTestImageArtifact();
                const imageBlob = createTestImageBlob();

                await extractor.extract(artifact, imageBlob);

                expect(visionProvider.describeImage).toHaveBeenCalledWith(imageBlob);
            });

            it('should convert string content to blob for vision provider', async () => {
                const artifact = createTestImageArtifact();
                const base64Image = 'iVBORw0KGgoAAAANSUhEUg=='; // fake base64

                await extractor.extract(artifact, base64Image);

                expect(visionProvider.describeImage).toHaveBeenCalled();
                const calledBlob = (visionProvider.describeImage as any).mock.calls[0][0];
                expect(calledBlob).toBeInstanceOf(Blob);
            });
        });

        describe('text extraction delegation', () => {
            it('should delegate to text extractor with vision description', async () => {
                const description = 'A beautiful landscape with mountains.';
                visionProvider = createMockVisionProvider(description);
                extractor = new ImageExtractor(visionProvider, textExtractor);

                await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(textExtractor.extract).toHaveBeenCalled();
                const extractCall = (textExtractor.extract as any).mock.calls[0];
                expect(extractCall[0]).toMatchObject({ type: 'text' });
                expect(extractCall[1]).toBe(description);
            });

            it('should pass config to text extractor', async () => {
                const config: Partial<ExtractionConfig> = {
                    maxKeywords: 5,
                    generateSummary: true
                };

                await extractor.extract(createTestImageArtifact(), createTestImageBlob(), config);

                expect(textExtractor.extract).toHaveBeenCalledWith(
                    expect.any(Object),
                    expect.any(String),
                    config
                );
            });

            it('should return keywords from text extractor', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.keywords).toHaveLength(3);
                expect(result.keywords[0].normalizedForm).toBe('sunset');
            });

            it('should return subjects from text extractor', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.subjects).toHaveLength(1);
                expect(result.subjects[0].description).toBe('Scenic ocean sunset');
            });

            it('should return summary from text extractor', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.summary).toBeDefined();
                expect(result.summary?.title).toBe('Ocean Sunset');
            });

            it('should return embedding from text extractor', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.embedding).toEqual([0.1, 0.2, 0.3]);
            });
        });

        describe('metadata', () => {
            it('should set extractor name to ImageExtractor in metadata', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.metadata.extractor).toBe('ImageExtractor');
            });

            it('should track total duration including vision and text extraction', async () => {
                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.metadata.durationMs).toBeGreaterThanOrEqual(0);
            });

            it('should include vision description in notes', async () => {
                const description = 'A sunset photo';
                visionProvider = createMockVisionProvider(description);
                extractor = new ImageExtractor(visionProvider, textExtractor);

                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.metadata.notes).toBeDefined();
                expect(result.metadata.notes).toContain(`Vision description: ${description}`);
            });

            it('should preserve model info from text extractor', async () => {
                textExtractor = createMockTextExtractor({
                    metadata: {
                        extractor: 'TextExtractor',
                        durationMs: 100,
                        model: 'claude-3-sonnet'
                    }
                });
                extractor = new ImageExtractor(visionProvider, textExtractor);

                const result = await extractor.extract(createTestImageArtifact(), createTestImageBlob());

                expect(result.metadata.model).toBe('claude-3-sonnet');
            });
        });
    });

    describe('error handling', () => {
        it('should throw on vision provider error', async () => {
            visionProvider = {
                describeImage: vi.fn(async () => {
                    throw new Error('Vision service unavailable');
                })
            };
            extractor = new ImageExtractor(visionProvider, textExtractor);

            await expect(
                extractor.extract(createTestImageArtifact(), createTestImageBlob())
            ).rejects.toThrow('Vision service unavailable');
        });

        it('should throw on text extractor error', async () => {
            textExtractor = {
                supportedTypes: ['text'] as const,
                extract: vi.fn(async () => {
                    throw new Error('Text extraction failed');
                })
            } as unknown as TextExtractor;
            extractor = new ImageExtractor(visionProvider, textExtractor);

            await expect(
                extractor.extract(createTestImageArtifact(), createTestImageBlob())
            ).rejects.toThrow('Text extraction failed');
        });

        it('should handle empty vision description', async () => {
            visionProvider = createMockVisionProvider('');
            extractor = new ImageExtractor(visionProvider, textExtractor);

            await extractor.extract(createTestImageArtifact(), createTestImageBlob());

            // Should still work, just with empty description
            expect(textExtractor.extract).toHaveBeenCalled();
            const extractCall = (textExtractor.extract as any).mock.calls[0];
            expect(extractCall[1]).toBe('');
        });
    });

    describe('artifact handling', () => {
        it('should create synthetic text artifact for text extractor', async () => {
            await extractor.extract(createTestImageArtifact(), createTestImageBlob());

            const extractCall = (textExtractor.extract as any).mock.calls[0];
            const syntheticArtifact = extractCall[0];

            expect(syntheticArtifact.type).toBe('text');
            expect(syntheticArtifact.mimeType).toBe('text/plain');
        });

        it('should preserve original content hash in synthetic artifact', async () => {
            const artifact = createTestImageArtifact();

            await extractor.extract(artifact, createTestImageBlob());

            const extractCall = (textExtractor.extract as any).mock.calls[0];
            const syntheticArtifact = extractCall[0];

            expect(syntheticArtifact.contentHash).toBe(artifact.contentHash);
        });
    });
});
