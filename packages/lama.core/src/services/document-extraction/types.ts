// packages/lama.core/services/document-extraction/types.ts

export interface DocumentExtractionResult {
  /** Extracted plain text content */
  text: string
  /** Document metadata */
  metadata: DocumentMetadata
  /** Extracted subjects from content analysis */
  subjects: ExtractedSubject[]
  /** Extracted keywords */
  keywords: string[]
  /** Generated summary */
  summary: string
  /** Original file info */
  fileInfo: FileInfo
}

export interface DocumentMetadata {
  title?: string
  author?: string
  creationDate?: Date
  modificationDate?: Date
  pageCount?: number
  wordCount: number
}

export interface ExtractedSubject {
  name: string
  description: string
  keywords: string[]
  confidence: number
}

export interface FileInfo {
  name: string
  size: number
  mimeType: string
  hash?: string
}

export interface ExtractionProgress {
  stage: 'reading' | 'extracting' | 'analyzing' | 'summarizing' | 'complete' | 'error'
  progress: number // 0-100
  message: string
  error?: string
}

export type ProgressCallback = (progress: ExtractionProgress) => void
