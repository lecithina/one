// packages/one.knowledge/src/extractors/AudioExtractor.ts
/**
 * AudioExtractor - Extracts knowledge from audio content
 *
 * Uses a transcription provider (Whisper) to transcribe audio, then delegates
 * to TextExtractor for keyword/subject/summary extraction.
 *
 * Pattern: Audio -> Whisper transcription -> TextExtractor pipeline
 */

import type { Artifact, ArtifactType } from '../types/artifact.js';
import type {
    ExtractionResult,
    ExtractionConfig
} from './types.js';
import type { Extractor } from './Extractor.js';
import type { TextExtractor } from './TextExtractor.js';

/**
 * Result of transcribing audio content
 */
export interface TranscriptionResult {
    /** The transcribed text */
    text: string;

    /** Detected language (ISO 639-1 code) */
    language: string;

    /** Confidence score (0-1) */
    confidence: number;

    /** Optional time-aligned segments with speaker identification */
    segments?: Array<{
        /** Start time in seconds */
        start: number;
        /** End time in seconds */
        end: number;
        /** Transcribed text for this segment */
        text: string;
        /** Optional speaker identifier */
        speaker?: string;
    }>;
}

/**
 * Transcription provider interface for audio-to-text conversion
 */
export interface TranscriptionProvider {
    /**
     * Transcribe audio content to text
     * @param audio - The audio blob to transcribe
     * @returns Transcription result with text, language, and confidence
     */
    transcribe(audio: Blob): Promise<TranscriptionResult>;
}

/**
 * AudioExtractor - Implements Extractor interface for audio content
 *
 * Extracts knowledge from audio by:
 * 1. Using transcription provider to convert audio to text
 * 2. Delegating to TextExtractor for keyword/subject/summary extraction
 */
export class AudioExtractor implements Extractor {
    readonly supportedTypes: readonly ArtifactType[] = ['audio'] as const;

    constructor(
        private readonly transcriptionProvider: TranscriptionProvider,
        private readonly textExtractor: TextExtractor
    ) {}

    /**
     * Extract knowledge from audio content
     */
    async extract(
        artifact: Artifact,
        content: Blob | string,
        config?: Partial<ExtractionConfig>
    ): Promise<ExtractionResult> {
        const startTime = Date.now();

        // Convert content to Blob if needed
        const audioBlob = typeof content === 'string'
            ? new Blob([content], { type: artifact.mimeType })
            : content;

        // Transcribe the audio
        const transcription = await this.transcriptionProvider.transcribe(audioBlob);

        // Create synthetic text artifact for the text extractor
        const syntheticArtifact: Artifact = {
            contentHash: artifact.contentHash,
            type: 'text',
            mimeType: 'text/plain'
        };

        // Delegate to text extractor for knowledge extraction
        const textResult = await this.textExtractor.extract(
            syntheticArtifact,
            transcription.text,
            config
        );

        // Build transcription metadata notes
        const notes: string[] = [
            `Transcription language: ${transcription.language}`,
            `Transcription confidence: ${transcription.confidence}`
        ];

        // Add segment count if segments present
        if (transcription.segments && transcription.segments.length > 0) {
            notes.push(`Transcription segments: ${transcription.segments.length}`);
        }

        // Preserve notes from text extractor
        if (textResult.metadata.notes) {
            notes.push(...textResult.metadata.notes);
        }

        const totalDuration = Date.now() - startTime;

        return {
            keywords: textResult.keywords,
            subjects: textResult.subjects,
            summary: textResult.summary,
            embedding: textResult.embedding,
            metadata: {
                extractor: 'AudioExtractor',
                durationMs: totalDuration,
                model: textResult.metadata.model,
                notes
            }
        };
    }
}
