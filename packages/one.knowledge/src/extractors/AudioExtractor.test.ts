// packages/one.knowledge/src/extractors/AudioExtractor.test.ts
/**
 * Tests for AudioExtractor
 *
 * Uses mocked transcription provider and text extractor to test audio extraction logic.
 * Pattern: Audio -> Whisper transcription -> TextExtractor pipeline
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AudioExtractor } from './AudioExtractor.js';
import type { TranscriptionProvider, TranscriptionResult } from './AudioExtractor.js';
import type { TextExtractor } from './TextExtractor.js';
import type { Artifact } from '../types/artifact.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';

// Mock transcription provider for testing
function createMockTranscriptionProvider(result?: Partial<TranscriptionResult>): TranscriptionProvider {
    const defaultResult: TranscriptionResult = {
        text: 'Hello, this is a test transcription about machine learning and neural networks.',
        language: 'en',
        confidence: 0.95,
        segments: [
            { start: 0, end: 2.5, text: 'Hello, this is a test transcription' },
            { start: 2.5, end: 5.0, text: 'about machine learning and neural networks.', speaker: 'Speaker 1' }
        ]
    };

    return {
        transcribe: vi.fn(async (_audio: Blob) => ({ ...defaultResult, ...result }))
    };
}

// Mock text extractor for testing
function createMockTextExtractor(result?: Partial<ExtractionResult>): TextExtractor {
    const defaultResult: ExtractionResult = {
        keywords: [
            { normalizedForm: 'machine learning', displayForm: 'Machine Learning', type: 'concept', language: 'en' },
            { normalizedForm: 'neural network', displayForm: 'Neural Network', type: 'concept', language: 'en' }
        ],
        subjects: [
            { keywords: ['machine learning', 'neural network'], description: 'Discussion about ML techniques' }
        ],
        summary: {
            title: 'ML Discussion',
            content: 'A conversation about machine learning and neural networks.',
            keyPoints: ['Machine learning basics', 'Neural network overview']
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

// Helper to create test audio artifact
function createTestAudioArtifact(): Artifact {
    return {
        contentHash: 'audio-hash-123' as any,
        type: 'audio',
        mimeType: 'audio/mpeg'
    };
}

// Helper to create test audio blob
function createTestAudioBlob(): Blob {
    return new Blob(['fake audio data'], { type: 'audio/mpeg' });
}

describe('AudioExtractor', () => {
    let transcriptionProvider: TranscriptionProvider;
    let textExtractor: TextExtractor;
    let extractor: AudioExtractor;

    beforeEach(() => {
        transcriptionProvider = createMockTranscriptionProvider();
        textExtractor = createMockTextExtractor();
        extractor = new AudioExtractor(transcriptionProvider, textExtractor);
    });

    describe('constructor', () => {
        it('should create extractor with providers', () => {
            expect(extractor).toBeInstanceOf(AudioExtractor);
        });

        it('should have supportedTypes as readonly array with audio', () => {
            expect(extractor.supportedTypes).toContain('audio');
            expect(extractor.supportedTypes).toEqual(['audio']);
        });
    });

    describe('extract()', () => {
        describe('transcription', () => {
            it('should call transcription provider with audio blob', async () => {
                const artifact = createTestAudioArtifact();
                const audioBlob = createTestAudioBlob();

                await extractor.extract(artifact, audioBlob);

                expect(transcriptionProvider.transcribe).toHaveBeenCalledWith(audioBlob);
            });

            it('should convert string content to blob for transcription provider', async () => {
                const artifact = createTestAudioArtifact();
                const base64Audio = 'SGVsbG8gV29ybGQ='; // fake base64

                await extractor.extract(artifact, base64Audio);

                expect(transcriptionProvider.transcribe).toHaveBeenCalled();
                const calledBlob = (transcriptionProvider.transcribe as any).mock.calls[0][0];
                expect(calledBlob).toBeInstanceOf(Blob);
            });

            it('should use artifact mimeType when converting string to blob', async () => {
                const artifact = createTestAudioArtifact();
                artifact.mimeType = 'audio/wav';
                const base64Audio = 'SGVsbG8gV29ybGQ=';

                await extractor.extract(artifact, base64Audio);

                const calledBlob = (transcriptionProvider.transcribe as any).mock.calls[0][0];
                expect(calledBlob.type).toBe('audio/wav');
            });
        });

        describe('text extraction delegation', () => {
            it('should delegate to text extractor with transcription text', async () => {
                const transcriptionResult: TranscriptionResult = {
                    text: 'This is transcribed audio content.',
                    language: 'en',
                    confidence: 0.9
                };
                transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(textExtractor.extract).toHaveBeenCalled();
                const extractCall = (textExtractor.extract as any).mock.calls[0];
                expect(extractCall[0]).toMatchObject({ type: 'text' });
                expect(extractCall[1]).toBe(transcriptionResult.text);
            });

            it('should pass config to text extractor', async () => {
                const config: Partial<ExtractionConfig> = {
                    maxKeywords: 5,
                    generateSummary: true
                };

                await extractor.extract(createTestAudioArtifact(), createTestAudioBlob(), config);

                expect(textExtractor.extract).toHaveBeenCalledWith(
                    expect.any(Object),
                    expect.any(String),
                    config
                );
            });

            it('should return keywords from text extractor', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.keywords).toHaveLength(2);
                expect(result.keywords[0].normalizedForm).toBe('machine learning');
            });

            it('should return subjects from text extractor', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.subjects).toHaveLength(1);
                expect(result.subjects[0].description).toBe('Discussion about ML techniques');
            });

            it('should return summary from text extractor', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.summary).toBeDefined();
                expect(result.summary?.title).toBe('ML Discussion');
            });

            it('should return embedding from text extractor', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.embedding).toEqual([0.1, 0.2, 0.3]);
            });
        });

        describe('metadata', () => {
            it('should set extractor name to AudioExtractor in metadata', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.extractor).toBe('AudioExtractor');
            });

            it('should track total duration including transcription and text extraction', async () => {
                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.durationMs).toBeGreaterThanOrEqual(0);
            });

            it('should include transcription language in notes', async () => {
                const transcriptionResult: TranscriptionResult = {
                    text: 'Some text',
                    language: 'de',
                    confidence: 0.92
                };
                transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.notes).toBeDefined();
                expect(result.metadata.notes).toContain('Transcription language: de');
            });

            it('should include transcription confidence in notes', async () => {
                const transcriptionResult: TranscriptionResult = {
                    text: 'Some text',
                    language: 'en',
                    confidence: 0.87
                };
                transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.notes).toBeDefined();
                expect(result.metadata.notes).toContain('Transcription confidence: 0.87');
            });

            it('should include segment count in notes when segments present', async () => {
                const transcriptionResult: TranscriptionResult = {
                    text: 'Some text',
                    language: 'en',
                    confidence: 0.95,
                    segments: [
                        { start: 0, end: 1, text: 'First' },
                        { start: 1, end: 2, text: 'Second' },
                        { start: 2, end: 3, text: 'Third' }
                    ]
                };
                transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.notes).toBeDefined();
                expect(result.metadata.notes).toContain('Transcription segments: 3');
            });

            it('should preserve model info from text extractor', async () => {
                textExtractor = createMockTextExtractor({
                    metadata: {
                        extractor: 'TextExtractor',
                        durationMs: 100,
                        model: 'claude-3-sonnet'
                    }
                });
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.model).toBe('claude-3-sonnet');
            });

            it('should preserve notes from text extractor', async () => {
                textExtractor = createMockTextExtractor({
                    metadata: {
                        extractor: 'TextExtractor',
                        durationMs: 100,
                        notes: ['Failed to parse keywords from LLM response']
                    }
                });
                extractor = new AudioExtractor(transcriptionProvider, textExtractor);

                const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

                expect(result.metadata.notes).toContain('Failed to parse keywords from LLM response');
            });
        });
    });

    describe('error handling', () => {
        it('should throw on transcription provider error', async () => {
            transcriptionProvider = {
                transcribe: vi.fn(async () => {
                    throw new Error('Transcription service unavailable');
                })
            };
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            await expect(
                extractor.extract(createTestAudioArtifact(), createTestAudioBlob())
            ).rejects.toThrow('Transcription service unavailable');
        });

        it('should throw on text extractor error', async () => {
            textExtractor = {
                supportedTypes: ['text'] as const,
                extract: vi.fn(async () => {
                    throw new Error('Text extraction failed');
                })
            } as unknown as TextExtractor;
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            await expect(
                extractor.extract(createTestAudioArtifact(), createTestAudioBlob())
            ).rejects.toThrow('Text extraction failed');
        });

        it('should handle empty transcription text', async () => {
            transcriptionProvider = createMockTranscriptionProvider({
                text: '',
                language: 'en',
                confidence: 0.0
            });
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

            // Should still work, just with empty transcription
            expect(textExtractor.extract).toHaveBeenCalled();
            const extractCall = (textExtractor.extract as any).mock.calls[0];
            expect(extractCall[1]).toBe('');
        });

        it('should handle missing optional fields in transcription result', async () => {
            // Create provider directly without using the helper to avoid default segments
            transcriptionProvider = {
                transcribe: vi.fn(async (_audio: Blob) => ({
                    text: 'Basic transcription',
                    language: 'en',
                    confidence: 0.5
                    // No segments field
                }))
            };
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

            expect(result.metadata.notes).toBeDefined();
            // Should not include segment info when no segments
            expect(result.metadata.notes!.find(n => n.includes('segments'))).toBeUndefined();
        });
    });

    describe('artifact handling', () => {
        it('should create synthetic text artifact for text extractor', async () => {
            await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

            const extractCall = (textExtractor.extract as any).mock.calls[0];
            const syntheticArtifact = extractCall[0];

            expect(syntheticArtifact.type).toBe('text');
            expect(syntheticArtifact.mimeType).toBe('text/plain');
        });

        it('should preserve original content hash in synthetic artifact', async () => {
            const artifact = createTestAudioArtifact();

            await extractor.extract(artifact, createTestAudioBlob());

            const extractCall = (textExtractor.extract as any).mock.calls[0];
            const syntheticArtifact = extractCall[0];

            expect(syntheticArtifact.contentHash).toBe(artifact.contentHash);
        });
    });

    describe('TranscriptionResult interface', () => {
        it('should support speaker identification in segments', async () => {
            const transcriptionResult: TranscriptionResult = {
                text: 'Hello. How are you?',
                language: 'en',
                confidence: 0.95,
                segments: [
                    { start: 0, end: 1, text: 'Hello.', speaker: 'Alice' },
                    { start: 1, end: 2, text: 'How are you?', speaker: 'Bob' }
                ]
            };
            transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

            // Should successfully process transcription with speaker info
            expect(result.keywords).toBeDefined();
        });

        it('should handle segments without speaker info', async () => {
            const transcriptionResult: TranscriptionResult = {
                text: 'Some audio content.',
                language: 'en',
                confidence: 0.9,
                segments: [
                    { start: 0, end: 2, text: 'Some audio content.' }
                ]
            };
            transcriptionProvider = createMockTranscriptionProvider(transcriptionResult);
            extractor = new AudioExtractor(transcriptionProvider, textExtractor);

            const result = await extractor.extract(createTestAudioArtifact(), createTestAudioBlob());

            expect(result.keywords).toBeDefined();
        });
    });
});
