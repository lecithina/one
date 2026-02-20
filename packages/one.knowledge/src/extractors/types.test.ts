// packages/one.knowledge/src/extractors/types.test.ts
import { describe, it, expect } from 'vitest';
import type {
    ExtractionResult,
    ExtractedKeyword,
    ExtractedSubject,
    ExtractedSummary,
    ExtractionMetadata,
    ExtractionConfig
} from './types.js';
import { DEFAULT_EXTRACTION_CONFIG } from './types.js';

describe('Extractor types', () => {
    describe('ExtractedKeyword', () => {
        it('should have correct structure', () => {
            const keyword: ExtractedKeyword = {
                normalizedForm: 'machine learning',
                displayForm: 'Machine Learning',
                type: 'concept',
                language: 'en'
            };
            expect(keyword.normalizedForm).toBe('machine learning');
            expect(keyword.displayForm).toBe('Machine Learning');
            expect(keyword.type).toBe('concept');
            expect(keyword.language).toBe('en');
        });

        it('should allow all keyword types', () => {
            const types: ExtractedKeyword['type'][] = ['entity', 'concept', 'action', 'attribute', 'other'];
            expect(types).toHaveLength(5);
        });
    });

    describe('ExtractedSubject', () => {
        it('should have required fields', () => {
            const subject: ExtractedSubject = {
                keywords: ['machine learning', 'neural networks'],
                description: 'Discussion about ML techniques'
            };
            expect(subject.keywords).toHaveLength(2);
            expect(subject.description).toBeDefined();
        });

        it('should allow optional abstractionLevel', () => {
            const subject: ExtractedSubject = {
                keywords: ['ai'],
                description: 'AI topic',
                abstractionLevel: 2
            };
            expect(subject.abstractionLevel).toBe(2);
        });
    });

    describe('ExtractedSummary', () => {
        it('should have correct structure', () => {
            const summary: ExtractedSummary = {
                title: 'Overview of Topic',
                content: 'This is a detailed summary of the content...',
                keyPoints: ['Point 1', 'Point 2', 'Point 3']
            };
            expect(summary.title).toBe('Overview of Topic');
            expect(summary.content).toBeDefined();
            expect(summary.keyPoints).toHaveLength(3);
        });
    });

    describe('ExtractionMetadata', () => {
        it('should have required fields', () => {
            const metadata: ExtractionMetadata = {
                extractor: 'TextExtractor',
                durationMs: 1500
            };
            expect(metadata.extractor).toBe('TextExtractor');
            expect(metadata.durationMs).toBe(1500);
        });

        it('should allow optional model and notes', () => {
            const metadata: ExtractionMetadata = {
                extractor: 'TextExtractor',
                durationMs: 2000,
                model: 'gpt-4',
                notes: ['Fallback used', 'Partial extraction']
            };
            expect(metadata.model).toBe('gpt-4');
            expect(metadata.notes).toHaveLength(2);
        });
    });

    describe('ExtractionResult', () => {
        it('should combine all extracted elements', () => {
            const result: ExtractionResult = {
                keywords: [
                    { normalizedForm: 'test', displayForm: 'Test', type: 'concept', language: 'en' }
                ],
                subjects: [
                    { keywords: ['test'], description: 'Test subject' }
                ],
                summary: {
                    title: 'Test Summary',
                    content: 'Summary content',
                    keyPoints: ['Point 1']
                },
                embedding: [0.1, 0.2, 0.3, 0.4],
                metadata: {
                    extractor: 'TestExtractor',
                    durationMs: 100
                }
            };
            expect(result.keywords).toHaveLength(1);
            expect(result.subjects).toHaveLength(1);
            expect(result.summary).toBeDefined();
            expect(result.embedding).toHaveLength(4);
            expect(result.metadata.extractor).toBe('TestExtractor');
        });

        it('should allow optional summary', () => {
            const result: ExtractionResult = {
                keywords: [],
                subjects: [],
                embedding: [],
                metadata: {
                    extractor: 'QuickExtractor',
                    durationMs: 50
                }
            };
            expect(result.summary).toBeUndefined();
        });
    });

    describe('ExtractionConfig', () => {
        it('should have all configuration options', () => {
            const config: ExtractionConfig = {
                maxKeywords: 100,
                maxSubjects: 20,
                generateSummary: true,
                summaryLength: 'detailed',
                generateEmbedding: true,
                llmModel: 'claude-3',
                timeout: 30000
            };
            expect(config.maxKeywords).toBe(100);
            expect(config.summaryLength).toBe('detailed');
        });

        it('should allow summary length variants', () => {
            const lengths: ExtractionConfig['summaryLength'][] = ['brief', 'standard', 'detailed'];
            expect(lengths).toHaveLength(3);
        });
    });

    describe('DEFAULT_EXTRACTION_CONFIG', () => {
        it('should have sensible defaults', () => {
            expect(DEFAULT_EXTRACTION_CONFIG.maxKeywords).toBe(50);
            expect(DEFAULT_EXTRACTION_CONFIG.maxSubjects).toBe(10);
            expect(DEFAULT_EXTRACTION_CONFIG.generateSummary).toBe(true);
            expect(DEFAULT_EXTRACTION_CONFIG.summaryLength).toBe('standard');
            expect(DEFAULT_EXTRACTION_CONFIG.generateEmbedding).toBe(true);
            expect(DEFAULT_EXTRACTION_CONFIG.timeout).toBe(60000);
        });

        it('should not have llmModel set by default', () => {
            expect(DEFAULT_EXTRACTION_CONFIG.llmModel).toBeUndefined();
        });
    });
});
