// packages/one.knowledge/src/extractors/TextExtractor.test.ts
/**
 * Tests for TextExtractor
 *
 * Uses mocked LLM and embedding providers to test extraction logic.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TextExtractor } from './TextExtractor.js';
import type { LLMProvider, EmbeddingProvider } from './TextExtractor.js';
import type { Artifact } from '../types/artifact.js';
import type { ExtractionConfig } from './types.js';
import { DEFAULT_EXTRACTION_CONFIG } from './types.js';

// Mock LLM provider for testing
function createMockLLMProvider(responses: Record<string, string> = {}): LLMProvider {
    return {
        complete: vi.fn(async (prompt: string) => {
            // Return predefined responses based on prompt content
            if (prompt.includes('Extract keywords')) {
                return responses.keywords || JSON.stringify([
                    { normalizedForm: 'machine learning', displayForm: 'Machine Learning', type: 'concept', language: 'en' },
                    { normalizedForm: 'neural network', displayForm: 'Neural Network', type: 'concept', language: 'en' },
                    { normalizedForm: 'train', displayForm: 'train', type: 'action', language: 'en' }
                ]);
            }
            if (prompt.includes('Identify subjects')) {
                return responses.subjects || JSON.stringify([
                    { keywords: ['machine learning', 'neural network'], description: 'Discussion about ML techniques' },
                    { keywords: ['train'], description: 'Training process' }
                ]);
            }
            if (prompt.includes('Generate a summary')) {
                return responses.summary || JSON.stringify({
                    title: 'Overview of Machine Learning',
                    content: 'This text discusses machine learning and neural networks.',
                    keyPoints: ['Machine learning basics', 'Neural network training']
                });
            }
            return '[]';
        })
    };
}

// Mock embedding provider for testing
function createMockEmbeddingProvider(embedding: number[] = [0.1, 0.2, 0.3, 0.4, 0.5]): EmbeddingProvider {
    return {
        embed: vi.fn(async (_text: string) => embedding)
    };
}

// Helper to create test artifact
function createTestArtifact(type: 'text' | 'document' = 'text'): Artifact {
    return {
        contentHash: 'test-hash-123' as any,
        type,
        mimeType: type === 'text' ? 'text/plain' : 'application/pdf'
    };
}

describe('TextExtractor', () => {
    let llmProvider: LLMProvider;
    let embeddingProvider: EmbeddingProvider;
    let extractor: TextExtractor;

    beforeEach(() => {
        llmProvider = createMockLLMProvider();
        embeddingProvider = createMockEmbeddingProvider();
        extractor = new TextExtractor(llmProvider, embeddingProvider);
    });

    describe('constructor', () => {
        it('should create extractor with providers', () => {
            expect(extractor).toBeInstanceOf(TextExtractor);
        });

        it('should have supportedTypes as readonly array with text', () => {
            expect(extractor.supportedTypes).toContain('text');
            expect(extractor.supportedTypes).toEqual(['text']);
        });
    });

    describe('extract()', () => {
        describe('keyword extraction', () => {
            it('should extract keywords from text content', async () => {
                const artifact = createTestArtifact();
                const content = 'Machine learning and neural networks are transforming AI.';

                const result = await extractor.extract(artifact, content);

                expect(result.keywords).toHaveLength(3);
                expect(result.keywords[0]).toMatchObject({
                    normalizedForm: 'machine learning',
                    displayForm: 'Machine Learning',
                    type: 'concept',
                    language: 'en'
                });
            });

            it('should respect maxKeywords config', async () => {
                llmProvider = createMockLLMProvider({
                    keywords: JSON.stringify([
                        { normalizedForm: 'k1', displayForm: 'K1', type: 'concept', language: 'en' },
                        { normalizedForm: 'k2', displayForm: 'K2', type: 'concept', language: 'en' },
                        { normalizedForm: 'k3', displayForm: 'K3', type: 'concept', language: 'en' },
                        { normalizedForm: 'k4', displayForm: 'K4', type: 'concept', language: 'en' },
                        { normalizedForm: 'k5', displayForm: 'K5', type: 'concept', language: 'en' }
                    ])
                });
                extractor = new TextExtractor(llmProvider, embeddingProvider);

                const result = await extractor.extract(createTestArtifact(), 'test text', {
                    maxKeywords: 3
                });

                expect(result.keywords.length).toBeLessThanOrEqual(3);
            });

            it('should call LLM with proper prompt for keywords', async () => {
                await extractor.extract(createTestArtifact(), 'Some text content');

                expect(llmProvider.complete).toHaveBeenCalledWith(
                    expect.stringContaining('Extract keywords')
                );
                expect(llmProvider.complete).toHaveBeenCalledWith(
                    expect.stringContaining('Some text content')
                );
            });

            it('should handle malformed LLM response gracefully', async () => {
                llmProvider = createMockLLMProvider({
                    keywords: 'not valid json'
                });
                extractor = new TextExtractor(llmProvider, embeddingProvider);

                const result = await extractor.extract(createTestArtifact(), 'test');

                expect(result.keywords).toEqual([]);
                expect(result.metadata.notes).toContain('Failed to parse keywords from LLM response');
            });
        });

        describe('subject identification', () => {
            it('should identify subjects from extracted keywords', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test content');

                expect(result.subjects).toHaveLength(2);
                expect(result.subjects[0]).toMatchObject({
                    keywords: ['machine learning', 'neural network'],
                    description: 'Discussion about ML techniques'
                });
            });

            it('should respect maxSubjects config', async () => {
                llmProvider = createMockLLMProvider({
                    subjects: JSON.stringify([
                        { keywords: ['a'], description: 'Subject A' },
                        { keywords: ['b'], description: 'Subject B' },
                        { keywords: ['c'], description: 'Subject C' },
                        { keywords: ['d'], description: 'Subject D' }
                    ])
                });
                extractor = new TextExtractor(llmProvider, embeddingProvider);

                const result = await extractor.extract(createTestArtifact(), 'test', {
                    maxSubjects: 2
                });

                expect(result.subjects.length).toBeLessThanOrEqual(2);
            });

            it('should pass keywords to subject identification prompt', async () => {
                await extractor.extract(createTestArtifact(), 'test content');

                // The subject identification call should include the extracted keywords
                const calls = (llmProvider.complete as any).mock.calls;
                const subjectCall = calls.find((c: string[]) => c[0].includes('Identify subjects'));
                expect(subjectCall).toBeDefined();
                expect(subjectCall[0]).toContain('machine learning');
            });
        });

        describe('summary generation', () => {
            it('should generate summary when config.generateSummary is true', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test content', {
                    generateSummary: true
                });

                expect(result.summary).toBeDefined();
                expect(result.summary?.title).toBe('Overview of Machine Learning');
                expect(result.summary?.content).toBeDefined();
                expect(result.summary?.keyPoints).toHaveLength(2);
            });

            it('should skip summary when config.generateSummary is false', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test content', {
                    generateSummary: false
                });

                expect(result.summary).toBeUndefined();
            });

            it('should include summaryLength in prompt', async () => {
                await extractor.extract(createTestArtifact(), 'test content', {
                    generateSummary: true,
                    summaryLength: 'detailed'
                });

                expect(llmProvider.complete).toHaveBeenCalledWith(
                    expect.stringContaining('detailed')
                );
            });
        });

        describe('embedding generation', () => {
            it('should generate embedding when config.generateEmbedding is true', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test content', {
                    generateEmbedding: true
                });

                expect(result.embedding).toEqual([0.1, 0.2, 0.3, 0.4, 0.5]);
                expect(embeddingProvider.embed).toHaveBeenCalledWith('test content');
            });

            it('should return empty array when config.generateEmbedding is false', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test content', {
                    generateEmbedding: false
                });

                expect(result.embedding).toEqual([]);
                expect(embeddingProvider.embed).not.toHaveBeenCalled();
            });
        });

        describe('content handling', () => {
            it('should handle string content directly', async () => {
                const result = await extractor.extract(createTestArtifact(), 'Direct string content');

                expect(result.keywords).toHaveLength(3);
            });

            it('should convert Blob content to text', async () => {
                const blob = new Blob(['Blob text content'], { type: 'text/plain' });

                const result = await extractor.extract(createTestArtifact(), blob);

                expect(llmProvider.complete).toHaveBeenCalledWith(
                    expect.stringContaining('Blob text content')
                );
            });
        });

        describe('metadata', () => {
            it('should include extractor name in metadata', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test');

                expect(result.metadata.extractor).toBe('TextExtractor');
            });

            it('should track duration in metadata', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test');

                expect(result.metadata.durationMs).toBeGreaterThanOrEqual(0);
            });

            it('should include model name when provided', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test', {
                    llmModel: 'claude-3-sonnet'
                });

                expect(result.metadata.model).toBe('claude-3-sonnet');
            });

            it('should accumulate notes for issues during extraction', async () => {
                llmProvider = createMockLLMProvider({
                    keywords: 'invalid json',
                    subjects: 'also invalid',
                    summary: 'nope'
                });
                extractor = new TextExtractor(llmProvider, embeddingProvider);

                const result = await extractor.extract(createTestArtifact(), 'test', {
                    generateSummary: true
                });

                expect(result.metadata.notes).toBeDefined();
                expect(result.metadata.notes!.length).toBeGreaterThan(0);
            });
        });

        describe('config merging', () => {
            it('should use default config when none provided', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test');

                // Default generateSummary is true
                expect(result.summary).toBeDefined();
                // Default generateEmbedding is true
                expect(result.embedding.length).toBeGreaterThan(0);
            });

            it('should merge partial config with defaults', async () => {
                const result = await extractor.extract(createTestArtifact(), 'test', {
                    generateSummary: false
                    // generateEmbedding defaults to true
                });

                expect(result.summary).toBeUndefined();
                expect(result.embedding.length).toBeGreaterThan(0);
            });
        });
    });

    describe('error handling', () => {
        it('should throw on LLM provider error', async () => {
            llmProvider = {
                complete: vi.fn(async () => {
                    throw new Error('LLM service unavailable');
                })
            };
            extractor = new TextExtractor(llmProvider, embeddingProvider);

            await expect(
                extractor.extract(createTestArtifact(), 'test')
            ).rejects.toThrow('LLM service unavailable');
        });

        it('should throw on embedding provider error when embedding requested', async () => {
            embeddingProvider = {
                embed: vi.fn(async () => {
                    throw new Error('Embedding service unavailable');
                })
            };
            extractor = new TextExtractor(llmProvider, embeddingProvider);

            await expect(
                extractor.extract(createTestArtifact(), 'test', { generateEmbedding: true })
            ).rejects.toThrow('Embedding service unavailable');
        });

        it('should not throw on embedding error when embedding not requested', async () => {
            embeddingProvider = {
                embed: vi.fn(async () => {
                    throw new Error('Embedding service unavailable');
                })
            };
            extractor = new TextExtractor(llmProvider, embeddingProvider);

            const result = await extractor.extract(createTestArtifact(), 'test', {
                generateEmbedding: false
            });

            expect(result.embedding).toEqual([]);
        });
    });

    describe('JSON prompt format', () => {
        it('should use JSON format in keyword extraction prompt', async () => {
            await extractor.extract(createTestArtifact(), 'test content');

            expect(llmProvider.complete).toHaveBeenCalledWith(
                expect.stringContaining('JSON')
            );
        });

        it('should request structured keyword output', async () => {
            await extractor.extract(createTestArtifact(), 'test content');

            const calls = (llmProvider.complete as any).mock.calls;
            const keywordCall = calls.find((c: string[]) => c[0].includes('Extract keywords'));
            expect(keywordCall[0]).toContain('normalizedForm');
            expect(keywordCall[0]).toContain('displayForm');
            expect(keywordCall[0]).toContain('type');
            expect(keywordCall[0]).toContain('language');
        });
    });
});
