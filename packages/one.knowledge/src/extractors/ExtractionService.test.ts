// packages/one.knowledge/src/extractors/ExtractionService.test.ts
/**
 * Tests for ExtractionService - the orchestrator for the extraction pipeline
 */

import { describe, it, expect, vi } from 'vitest';
import type { Artifact, ArtifactType } from '../types/artifact.js';
import type { Extractor } from './Extractor.js';
import type { ExtractionResult, ExtractionConfig } from './types.js';
import type { LLMProvider, EmbeddingProvider } from './TextExtractor.js';
import type { VisionProvider } from './ImageExtractor.js';
import type { TranscriptionProvider } from './AudioExtractor.js';
import {
    ExtractionService,
    createExtractionService,
    type ExtractionServiceDependencies
} from './ExtractionService.js';

// Mock artifact factory
function createArtifact(type: ArtifactType): Artifact {
    return {
        contentHash: 'abc123' as any,
        type,
        mimeType: type === 'text' ? 'text/plain' : `${type}/mock`
    };
}

// Mock extraction result factory
function createMockResult(extractorName: string): ExtractionResult {
    return {
        keywords: [{ normalizedForm: 'test', displayForm: 'Test', type: 'concept', language: 'en' }],
        subjects: [{ keywords: ['test'], description: 'Test subject' }],
        summary: { title: 'Test', content: 'Test summary', keyPoints: ['Point 1'] },
        embedding: [0.1, 0.2, 0.3],
        metadata: {
            extractor: extractorName,
            durationMs: 100
        }
    };
}

// Mock extractor factory
function createMockExtractor(name: string, types: ArtifactType[]): Extractor {
    return {
        supportedTypes: types,
        extract: vi.fn().mockResolvedValue(createMockResult(name))
    };
}

describe('ExtractionService', () => {
    describe('constructor', () => {
        it('should initialize with provided extractors map', () => {
            const extractors = new Map<ArtifactType, Extractor>();
            const textExtractor = createMockExtractor('TextExtractor', ['text']);
            extractors.set('text', textExtractor);

            const service = new ExtractionService({ extractors });

            expect(service).toBeInstanceOf(ExtractionService);
        });

        it('should initialize with empty extractors map', () => {
            const extractors = new Map<ArtifactType, Extractor>();
            const service = new ExtractionService({ extractors });

            expect(service).toBeInstanceOf(ExtractionService);
        });
    });

    describe('registerExtractor', () => {
        it('should register extractor for all its supported types', () => {
            const extractors = new Map<ArtifactType, Extractor>();
            const service = new ExtractionService({ extractors });

            const textExtractor = createMockExtractor('TextExtractor', ['text', 'document']);
            service.registerExtractor(textExtractor);

            // Verify by attempting to extract both types
            const textArtifact = createArtifact('text');
            const docArtifact = createArtifact('document');

            // Should not throw for registered types
            expect(() => service.extract(textArtifact, 'content')).not.toThrow();
            expect(() => service.extract(docArtifact, 'content')).not.toThrow();
        });

        it('should replace existing extractor for a type', async () => {
            const extractors = new Map<ArtifactType, Extractor>();
            const service = new ExtractionService({ extractors });

            const firstExtractor = createMockExtractor('FirstExtractor', ['text']);
            const secondExtractor = createMockExtractor('SecondExtractor', ['text']);

            service.registerExtractor(firstExtractor);
            service.registerExtractor(secondExtractor);

            const artifact = createArtifact('text');
            const result = await service.extract(artifact, 'content');

            // Should use the second (replacement) extractor
            expect(result.metadata.extractor).toBe('SecondExtractor');
            expect(secondExtractor.extract).toHaveBeenCalled();
            expect(firstExtractor.extract).not.toHaveBeenCalled();
        });
    });

    describe('extract', () => {
        it('should route to correct extractor based on artifact type', async () => {
            const textExtractor = createMockExtractor('TextExtractor', ['text']);
            const imageExtractor = createMockExtractor('ImageExtractor', ['image']);
            const audioExtractor = createMockExtractor('AudioExtractor', ['audio']);

            const extractors = new Map<ArtifactType, Extractor>([
                ['text', textExtractor],
                ['image', imageExtractor],
                ['audio', audioExtractor]
            ]);

            const service = new ExtractionService({ extractors });

            // Test text routing
            const textArtifact = createArtifact('text');
            const textResult = await service.extract(textArtifact, 'Hello world');
            expect(textResult.metadata.extractor).toBe('TextExtractor');
            expect(textExtractor.extract).toHaveBeenCalledWith(textArtifact, 'Hello world', undefined);

            // Test image routing
            const imageArtifact = createArtifact('image');
            const imageBlob = new Blob(['fake image'], { type: 'image/png' });
            const imageResult = await service.extract(imageArtifact, imageBlob);
            expect(imageResult.metadata.extractor).toBe('ImageExtractor');
            expect(imageExtractor.extract).toHaveBeenCalledWith(imageArtifact, imageBlob, undefined);

            // Test audio routing
            const audioArtifact = createArtifact('audio');
            const audioBlob = new Blob(['fake audio'], { type: 'audio/mp3' });
            const audioResult = await service.extract(audioArtifact, audioBlob);
            expect(audioResult.metadata.extractor).toBe('AudioExtractor');
            expect(audioExtractor.extract).toHaveBeenCalledWith(audioArtifact, audioBlob, undefined);
        });

        it('should pass config to the extractor', async () => {
            const textExtractor = createMockExtractor('TextExtractor', ['text']);
            const extractors = new Map<ArtifactType, Extractor>([['text', textExtractor]]);
            const service = new ExtractionService({ extractors });

            const artifact = createArtifact('text');
            const config: Partial<ExtractionConfig> = {
                maxKeywords: 10,
                generateSummary: false
            };

            await service.extract(artifact, 'content', config);

            expect(textExtractor.extract).toHaveBeenCalledWith(artifact, 'content', config);
        });

        it('should throw error for unknown artifact type', async () => {
            const textExtractor = createMockExtractor('TextExtractor', ['text']);
            const extractors = new Map<ArtifactType, Extractor>([['text', textExtractor]]);
            const service = new ExtractionService({ extractors });

            const videoArtifact = createArtifact('video');

            await expect(service.extract(videoArtifact, 'content'))
                .rejects.toThrow('No extractor registered for artifact type: video');
        });

        it('should throw error when no extractors are registered', async () => {
            const extractors = new Map<ArtifactType, Extractor>();
            const service = new ExtractionService({ extractors });

            const artifact = createArtifact('text');

            await expect(service.extract(artifact, 'content'))
                .rejects.toThrow('No extractor registered for artifact type: text');
        });

        it('should propagate errors from the extractor', async () => {
            const failingExtractor: Extractor = {
                supportedTypes: ['text'],
                extract: vi.fn().mockRejectedValue(new Error('LLM API failed'))
            };

            const extractors = new Map<ArtifactType, Extractor>([['text', failingExtractor]]);
            const service = new ExtractionService({ extractors });

            const artifact = createArtifact('text');

            await expect(service.extract(artifact, 'content'))
                .rejects.toThrow('LLM API failed');
        });
    });
});

describe('createExtractionService', () => {
    it('should create a fully wired ExtractionService with all extractors', async () => {
        // Create mock providers
        const llmProvider: LLMProvider = {
            complete: vi.fn().mockResolvedValue('[]')
        };

        const embeddingProvider: EmbeddingProvider = {
            embed: vi.fn().mockResolvedValue([0.1, 0.2, 0.3])
        };

        const visionProvider: VisionProvider = {
            describeImage: vi.fn().mockResolvedValue('A test image')
        };

        const transcriptionProvider: TranscriptionProvider = {
            transcribe: vi.fn().mockResolvedValue({
                text: 'Hello world',
                language: 'en',
                confidence: 0.95
            })
        };

        const service = createExtractionService({
            llmProvider,
            embeddingProvider,
            visionProvider,
            transcriptionProvider
        });

        expect(service).toBeInstanceOf(ExtractionService);

        // Test that text extraction works
        const textArtifact = createArtifact('text');
        const textResult = await service.extract(textArtifact, 'Hello');
        expect(textResult.metadata.extractor).toBe('TextExtractor');
        expect(llmProvider.complete).toHaveBeenCalled();

        // Test that image extraction works
        const imageArtifact = createArtifact('image');
        const imageResult = await service.extract(imageArtifact, new Blob(['img']));
        expect(imageResult.metadata.extractor).toBe('ImageExtractor');
        expect(visionProvider.describeImage).toHaveBeenCalled();

        // Test that audio extraction works
        const audioArtifact = createArtifact('audio');
        const audioResult = await service.extract(audioArtifact, new Blob(['audio']));
        expect(audioResult.metadata.extractor).toBe('AudioExtractor');
        expect(transcriptionProvider.transcribe).toHaveBeenCalled();
    });

    it('should register TextExtractor for both text and document types', async () => {
        const llmProvider: LLMProvider = {
            complete: vi.fn().mockResolvedValue('[]')
        };

        const embeddingProvider: EmbeddingProvider = {
            embed: vi.fn().mockResolvedValue([0.1])
        };

        const visionProvider: VisionProvider = {
            describeImage: vi.fn().mockResolvedValue('Image')
        };

        const transcriptionProvider: TranscriptionProvider = {
            transcribe: vi.fn().mockResolvedValue({ text: '', language: 'en', confidence: 1 })
        };

        const service = createExtractionService({
            llmProvider,
            embeddingProvider,
            visionProvider,
            transcriptionProvider
        });

        // Document type should use TextExtractor
        const docArtifact = createArtifact('document');
        const docResult = await service.extract(docArtifact, 'Document content');
        expect(docResult.metadata.extractor).toBe('TextExtractor');
    });

    it('should register AudioExtractor for video type (audio track)', async () => {
        const llmProvider: LLMProvider = {
            complete: vi.fn().mockResolvedValue('[]')
        };

        const embeddingProvider: EmbeddingProvider = {
            embed: vi.fn().mockResolvedValue([0.1])
        };

        const visionProvider: VisionProvider = {
            describeImage: vi.fn().mockResolvedValue('Image')
        };

        const transcriptionProvider: TranscriptionProvider = {
            transcribe: vi.fn().mockResolvedValue({ text: 'video audio', language: 'en', confidence: 0.9 })
        };

        const service = createExtractionService({
            llmProvider,
            embeddingProvider,
            visionProvider,
            transcriptionProvider
        });

        // Video type should use AudioExtractor (for audio track transcription)
        const videoArtifact = createArtifact('video');
        const videoResult = await service.extract(videoArtifact, new Blob(['video']));
        expect(videoResult.metadata.extractor).toBe('AudioExtractor');
        expect(transcriptionProvider.transcribe).toHaveBeenCalled();
    });
});
