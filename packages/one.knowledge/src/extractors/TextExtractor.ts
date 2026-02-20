// packages/one.knowledge/src/extractors/TextExtractor.ts
/**
 * TextExtractor - Extracts knowledge from text content
 *
 * Uses LLM for keyword/subject/summary extraction and embedding provider
 * for generating vector representations.
 */

import type { Artifact, ArtifactType } from '../types/artifact.js';
import type {
    ExtractionResult,
    ExtractionConfig,
    ExtractedKeyword,
    ExtractedSubject,
    ExtractedSummary
} from './types.js';
import { DEFAULT_EXTRACTION_CONFIG } from './types.js';
import type { Extractor } from './Extractor.js';

/**
 * LLM provider interface for text completion
 */
export interface LLMProvider {
    /**
     * Generate text completion from a prompt
     * @param prompt - The prompt to complete
     * @returns The generated text
     */
    complete(prompt: string): Promise<string>;
}

/**
 * Embedding provider interface for vector generation
 */
export interface EmbeddingProvider {
    /**
     * Generate embedding vector for text
     * @param text - The text to embed
     * @returns The embedding vector
     */
    embed(text: string): Promise<number[]>;
}

/**
 * TextExtractor - Implements Extractor interface for text content
 *
 * Extracts keywords, subjects, summaries, and embeddings from text
 * using LLM and embedding providers.
 */
export class TextExtractor implements Extractor {
    readonly supportedTypes: readonly ArtifactType[] = ['text'] as const;

    constructor(
        private readonly llmProvider: LLMProvider,
        private readonly embeddingProvider: EmbeddingProvider
    ) {}

    /**
     * Extract knowledge from text content
     */
    async extract(
        artifact: Artifact,
        content: Blob | string,
        config?: Partial<ExtractionConfig>
    ): Promise<ExtractionResult> {
        const startTime = Date.now();
        const mergedConfig = { ...DEFAULT_EXTRACTION_CONFIG, ...config };
        const notes: string[] = [];

        // Convert content to string if needed
        const textContent = typeof content === 'string'
            ? content
            : await content.text();

        // Extract keywords
        const keywords = await this.extractKeywords(textContent, mergedConfig, notes);

        // Identify subjects from keywords
        const subjects = await this.identifySubjects(textContent, keywords, mergedConfig, notes);

        // Generate summary if requested
        const summary = mergedConfig.generateSummary
            ? await this.generateSummary(textContent, keywords, mergedConfig, notes)
            : undefined;

        // Generate embedding if requested
        const embedding = mergedConfig.generateEmbedding
            ? await this.embeddingProvider.embed(textContent)
            : [];

        return {
            keywords,
            subjects,
            summary,
            embedding,
            metadata: {
                extractor: 'TextExtractor',
                durationMs: Date.now() - startTime,
                model: mergedConfig.llmModel,
                notes: notes.length > 0 ? notes : undefined
            }
        };
    }

    /**
     * Extract keywords using LLM
     */
    private async extractKeywords(
        text: string,
        config: ExtractionConfig,
        notes: string[]
    ): Promise<ExtractedKeyword[]> {
        const prompt = this.buildKeywordExtractionPrompt(text, config);
        const response = await this.llmProvider.complete(prompt);

        try {
            const parsed = JSON.parse(response);
            if (!Array.isArray(parsed)) {
                notes.push('Failed to parse keywords from LLM response');
                return [];
            }
            return parsed.slice(0, config.maxKeywords).map(this.normalizeKeyword);
        } catch {
            notes.push('Failed to parse keywords from LLM response');
            return [];
        }
    }

    /**
     * Build prompt for keyword extraction
     */
    private buildKeywordExtractionPrompt(text: string, config: ExtractionConfig): string {
        return `Extract keywords from this text. Return JSON array with up to ${config.maxKeywords} keywords:
[{"normalizedForm": "...", "displayForm": "...", "type": "entity|concept|action|attribute", "language": "en"}]

Where:
- normalizedForm: lowercase, normalized version
- displayForm: proper display form with original case
- type: one of "entity" (names, places), "concept" (ideas, topics), "action" (verbs, processes), "attribute" (qualities, properties)
- language: ISO 639-1 language code

Text: ${text}`;
    }

    /**
     * Normalize a keyword from LLM response
     */
    private normalizeKeyword(kw: any): ExtractedKeyword {
        return {
            normalizedForm: String(kw.normalizedForm || '').toLowerCase().trim(),
            displayForm: String(kw.displayForm || kw.normalizedForm || '').trim(),
            type: ['entity', 'concept', 'action', 'attribute', 'other'].includes(kw.type)
                ? kw.type
                : 'other',
            language: String(kw.language || 'en').toLowerCase().slice(0, 2)
        };
    }

    /**
     * Identify subjects by clustering related keywords
     */
    private async identifySubjects(
        text: string,
        keywords: ExtractedKeyword[],
        config: ExtractionConfig,
        notes: string[]
    ): Promise<ExtractedSubject[]> {
        const keywordList = keywords.map(k => k.normalizedForm).join(', ');
        const prompt = this.buildSubjectIdentificationPrompt(text, keywordList, config);
        const response = await this.llmProvider.complete(prompt);

        try {
            const parsed = JSON.parse(response);
            if (!Array.isArray(parsed)) {
                notes.push('Failed to parse subjects from LLM response');
                return [];
            }
            return parsed.slice(0, config.maxSubjects).map(this.normalizeSubject);
        } catch {
            notes.push('Failed to parse subjects from LLM response');
            return [];
        }
    }

    /**
     * Build prompt for subject identification
     */
    private buildSubjectIdentificationPrompt(
        text: string,
        keywordList: string,
        config: ExtractionConfig
    ): string {
        return `Identify subjects (coherent topics) from this text and keywords. Return JSON array with up to ${config.maxSubjects} subjects:
[{"keywords": ["keyword1", "keyword2"], "description": "Brief description of the subject", "abstractionLevel": 0}]

Where:
- keywords: array of related keywords (use normalized forms from the keyword list)
- description: human-readable description of the subject
- abstractionLevel: 0 for concrete, higher for more abstract (optional)

Keywords: ${keywordList}

Text: ${text}`;
    }

    /**
     * Normalize a subject from LLM response
     */
    private normalizeSubject(subj: any): ExtractedSubject {
        return {
            keywords: Array.isArray(subj.keywords)
                ? subj.keywords.map((k: any) => String(k).toLowerCase().trim())
                : [],
            description: String(subj.description || '').trim(),
            abstractionLevel: typeof subj.abstractionLevel === 'number'
                ? subj.abstractionLevel
                : undefined
        };
    }

    /**
     * Generate summary using LLM
     */
    private async generateSummary(
        text: string,
        keywords: ExtractedKeyword[],
        config: ExtractionConfig,
        notes: string[]
    ): Promise<ExtractedSummary | undefined> {
        const keywordList = keywords.slice(0, 10).map(k => k.displayForm).join(', ');
        const prompt = this.buildSummaryPrompt(text, keywordList, config);
        const response = await this.llmProvider.complete(prompt);

        try {
            const parsed = JSON.parse(response);
            return this.normalizeSummary(parsed);
        } catch {
            notes.push('Failed to parse summary from LLM response');
            return undefined;
        }
    }

    /**
     * Build prompt for summary generation
     */
    private buildSummaryPrompt(
        text: string,
        keywordList: string,
        config: ExtractionConfig
    ): string {
        const lengthGuidance = {
            brief: '1-2 sentences',
            standard: '3-5 sentences',
            detailed: '1-2 paragraphs'
        }[config.summaryLength];

        return `Generate a summary of this text. Return JSON:
{"title": "Brief title", "content": "Summary content", "keyPoints": ["Point 1", "Point 2"]}

Guidelines:
- title: 5-10 words
- content: ${lengthGuidance} (${config.summaryLength})
- keyPoints: 2-5 key takeaways

Key topics: ${keywordList}

Text: ${text}`;
    }

    /**
     * Normalize a summary from LLM response
     */
    private normalizeSummary(summ: any): ExtractedSummary {
        return {
            title: String(summ.title || 'Untitled').trim(),
            content: String(summ.content || '').trim(),
            keyPoints: Array.isArray(summ.keyPoints)
                ? summ.keyPoints.map((p: any) => String(p).trim())
                : []
        };
    }
}
