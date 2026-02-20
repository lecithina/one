// packages/one.knowledge/src/extractors/index.ts
/**
 * Knowledge extraction pipeline
 *
 * Extractors transform raw artifacts into structured knowledge elements.
 */

// Types
export type {
    ExtractionResult,
    ExtractedKeyword,
    ExtractedSubject,
    ExtractedSummary,
    ExtractionMetadata,
    ExtractionConfig
} from './types.js';

export { DEFAULT_EXTRACTION_CONFIG } from './types.js';

// Interface
export type { Extractor } from './Extractor.js';

// Implementations
export { TextExtractor } from './TextExtractor.js';
export type { LLMProvider, EmbeddingProvider } from './TextExtractor.js';

export { ImageExtractor } from './ImageExtractor.js';
export type { VisionProvider } from './ImageExtractor.js';

export { AudioExtractor } from './AudioExtractor.js';
export type { TranscriptionProvider, TranscriptionResult } from './AudioExtractor.js';

// Service (orchestrator)
export { ExtractionService, createExtractionService } from './ExtractionService.js';
export type { ExtractionServiceDependencies } from './ExtractionService.js';
