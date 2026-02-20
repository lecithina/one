// packages/one.knowledge/src/extractors/types.ts
/**
 * Extraction pipeline types
 *
 * Types for the knowledge extraction process that transforms
 * raw artifacts into structured keywords, subjects, and summaries.
 */

import type { KeywordType } from '../types/keyword-clean.js';

/**
 * Result of extracting knowledge from an artifact
 */
export interface ExtractionResult {
    /** Extracted keywords */
    keywords: ExtractedKeyword[];

    /** Identified subjects (keyword groups) */
    subjects: ExtractedSubject[];

    /** Generated summary */
    summary?: ExtractedSummary;

    /** Embedding of the source content */
    embedding: number[];

    /** Extraction metadata */
    metadata: ExtractionMetadata;
}

/**
 * A keyword extracted from content
 */
export interface ExtractedKeyword {
    /** Normalized form (lowercase, stemmed) */
    normalizedForm: string;

    /** Preferred display form (preserves case) */
    displayForm: string;

    /** Semantic type classification */
    type: KeywordType;

    /** ISO 639-1 language code */
    language: string;
}

/**
 * A subject (coherent topic) identified in content
 */
export interface ExtractedSubject {
    /** Keywords that define this subject (normalized forms) */
    keywords: string[];

    /** Human-readable description */
    description: string;

    /** Abstraction level (0 = concrete, higher = more abstract) */
    abstractionLevel?: number;
}

/**
 * Summary generated from content
 */
export interface ExtractedSummary {
    /** Brief title */
    title: string;

    /** Main summary content */
    content: string;

    /** Key points extracted */
    keyPoints: string[];
}

/**
 * Metadata about the extraction process
 */
export interface ExtractionMetadata {
    /** Name of the extractor used */
    extractor: string;

    /** Time taken for extraction in milliseconds */
    durationMs: number;

    /** LLM model used (if applicable) */
    model?: string;

    /** Additional notes about the extraction */
    notes?: string[];
}

/**
 * Configuration options for extraction
 */
export interface ExtractionConfig {
    /** Maximum number of keywords to extract */
    maxKeywords: number;

    /** Maximum number of subjects to identify */
    maxSubjects: number;

    /** Whether to generate a summary */
    generateSummary: boolean;

    /** Length of summary to generate */
    summaryLength: 'brief' | 'standard' | 'detailed';

    /** Whether to generate an embedding vector */
    generateEmbedding: boolean;

    /** Specific LLM model to use */
    llmModel?: string;

    /** Timeout in milliseconds */
    timeout: number;
}

/**
 * Default extraction configuration
 */
export const DEFAULT_EXTRACTION_CONFIG: ExtractionConfig = {
    maxKeywords: 50,
    maxSubjects: 10,
    generateSummary: true,
    summaryLength: 'standard',
    generateEmbedding: true,
    timeout: 60000
};
