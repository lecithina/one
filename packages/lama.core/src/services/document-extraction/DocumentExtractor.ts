// packages/lama.core/services/document-extraction/DocumentExtractor.ts
import type {
  DocumentExtractionResult,
  DocumentMetadata,
  ExtractedSubject,
  FileInfo,
  ProgressCallback,
  ExtractionProgress
} from './types.js'

export class DocumentExtractor {
  constructor(private llmManager: any) {}

  /**
   * Extract content and analysis from plain text
   */
  async extractFromText(
    text: string,
    filename: string,
    onProgress?: ProgressCallback,
    modelId?: string
  ): Promise<DocumentExtractionResult> {
    const emit = (progress: ExtractionProgress) => onProgress?.(progress)

    emit({ stage: 'analyzing', progress: 50, message: 'Analyzing content...' })

    // Use LLM to extract subjects, keywords, summary
    const analysisPrompt = `Analyze this document and extract:
1. Main subjects/themes (name, description, related keywords)
2. Important keywords
3. A brief summary (2-3 sentences)

Return as JSON: { subjects: [{name, description, keywords, confidence}], keywords: [], summary: "" }

Document:
${text.slice(0, 8000)}`

    const response = await this.llmManager.chat(
      [{ role: 'user', content: analysisPrompt }],
      modelId || 'default',
      { temperature: 0, responseFormat: 'json' }
    )

    let analysis: { subjects: ExtractedSubject[]; keywords: string[]; summary: string }
    try {
      analysis = JSON.parse(response.content)
    } catch {
      analysis = { subjects: [], keywords: [], summary: 'Document analysis failed.' }
    }

    emit({ stage: 'complete', progress: 100, message: 'Extraction complete' })

    const wordCount = text.split(/\s+/).filter(w => w.length > 0).length

    return {
      text,
      metadata: {
        title: this.extractTitleFromFilename(filename),
        wordCount
      },
      subjects: analysis.subjects,
      keywords: analysis.keywords,
      summary: analysis.summary,
      fileInfo: {
        name: filename,
        size: new TextEncoder().encode(text).length,
        mimeType: this.getMimeType(filename)
      }
    }
  }

  private extractTitleFromFilename(filename: string): string {
    return filename.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')
  }

  private getMimeType(filename: string): string {
    const ext = filename.split('.').pop()?.toLowerCase()
    const mimeTypes: Record<string, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      txt: 'text/plain',
      md: 'text/markdown'
    }
    return mimeTypes[ext || ''] || 'application/octet-stream'
  }
}
