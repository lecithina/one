// packages/lama.core/plans/MessageAttachmentPlan.ts
import type { SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { ProgressCallback, ExtractionProgress } from '../services/document-extraction/types.js'

export interface MessageAttachmentPlanDeps {
  documentExtractor: any
  chatMemoryPlan: any
  storeArrayBufferAsBlob: (data: ArrayBuffer) => Promise<{ hash: SHA256Hash<any> }>
}

export interface AddDocumentToChatRequest {
  topicId: string
  documentText: string
  filename: string
  fileData: ArrayBuffer
  onProgress?: ProgressCallback
}

export interface AddDocumentToChatResponse {
  success: boolean
  blobHash?: string
  subjectsAdded?: string[]
  keywordsAdded?: string[]
  error?: string
}

export class MessageAttachmentPlan {
  constructor(private deps: MessageAttachmentPlanDeps) {}

  /**
   * Add document to existing chat's AI knowledge
   * 1. Store original file as BLOB
   * 2. Extract and analyze content
   * 3. Add subjects/keywords to chat's memory
   */
  async addDocumentToChat(request: AddDocumentToChatRequest): Promise<AddDocumentToChatResponse> {
    const { topicId, documentText, filename, fileData, onProgress } = request

    const emit = (progress: ExtractionProgress) => onProgress?.(progress)

    try {
      // Store original file
      emit({ stage: 'reading', progress: 20, message: 'Storing document...' })
      const blobResult = await this.deps.storeArrayBufferAsBlob(fileData)

      // Extract and analyze
      emit({ stage: 'extracting', progress: 40, message: 'Analyzing document...' })
      const extraction = await this.deps.documentExtractor.extractFromText(documentText, filename)

      // Add to chat's memory
      emit({ stage: 'analyzing', progress: 70, message: 'Adding to chat knowledge...' })
      await this.deps.chatMemoryPlan.extractSubjects({
        topicId,
        text: documentText,
        subjects: extraction.subjects.map((s: any) => s.name)
      })

      // Update memory with keywords
      await this.deps.chatMemoryPlan.updateMemoryFromChat({
        topicId,
        keywords: extraction.keywords
      })

      emit({ stage: 'complete', progress: 100, message: 'Document added to chat' })

      return {
        success: true,
        blobHash: blobResult.hash,
        subjectsAdded: extraction.subjects.map((s: any) => s.name),
        keywordsAdded: extraction.keywords
      }

    } catch (error: any) {
      emit({ stage: 'error', progress: 0, message: error.message, error: error.message })
      return {
        success: false,
        error: error.message
      }
    }
  }
}
