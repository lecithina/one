// packages/lama.core/plans/DocumentAIPlan.ts
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js'
import type { Person } from '@refinio/one.core-exp/lib/recipes.js'
import type { ProgressCallback, ExtractionProgress } from '../services/document-extraction/types.js'

export interface DocumentAIPlanDeps {
  aiManager: any
  chatPlan: any
  documentExtractor: any
  chatMemoryPlan: any
  storeArrayBufferAsBlob: (data: ArrayBuffer) => Promise<{ hash: SHA256Hash<any> }>
}

export interface CreateDocumentAIRequest {
  documentText: string
  filename: string
  fileData: ArrayBuffer
  onProgress?: ProgressCallback
}

export interface CreateDocumentAIResponse {
  success: boolean
  aiPersonIdHash?: SHA256IdHash<Person>
  topicId?: string
  blobHash?: string
  error?: string
}

export class DocumentAIPlan {
  constructor(private deps: DocumentAIPlanDeps) {}

  /**
   * Create a new Document AI from an uploaded document
   * 1. Store original file as BLOB
   * 2. Extract content and analyze
   * 3. Create AI identity named after document
   * 4. Create chat topic for the AI
   * 5. Post progressive analysis messages
   */
  async createDocumentAI(request: CreateDocumentAIRequest): Promise<CreateDocumentAIResponse> {
    const { documentText, filename, fileData, onProgress } = request

    const emit = (progress: ExtractionProgress) => onProgress?.(progress)

    try {
      // Step 1: Store original file
      emit({ stage: 'reading', progress: 10, message: 'Storing document...' })
      const blobResult = await this.deps.storeArrayBufferAsBlob(fileData)

      // Step 2: Extract and analyze content
      emit({ stage: 'extracting', progress: 20, message: 'Extracting content...' })
      const extraction = await this.deps.documentExtractor.extractFromText(
        documentText,
        filename,
        (p: ExtractionProgress) => {
          // Scale progress 20-70
          emit({ ...p, progress: 20 + (p.progress * 0.5) })
        }
      )

      // Step 3: Create AI identity
      emit({ stage: 'analyzing', progress: 75, message: 'Creating document AI...' })
      const documentTitle = extraction.metadata.title || this.extractTitleFromFilename(filename)

      const aiResult = await this.deps.aiManager.createAI({
        displayName: documentTitle,
        personality: {
          traits: ['knowledgeable', 'helpful', 'document-focused'],
          systemPrompt: `You are an AI assistant with knowledge from the document "${documentTitle}".
Your knowledge base includes: ${extraction.summary}
Key topics: ${extraction.subjects.map((s: any) => s.name).join(', ')}
Answer questions based on this document's content.`
        }
      })

      if (!aiResult.success) {
        throw new Error('Failed to create AI identity')
      }

      // Step 4: Create chat topic
      emit({ stage: 'analyzing', progress: 85, message: 'Creating conversation...' })
      const chatResult = await this.deps.chatPlan.createConversation({
        name: documentTitle,
        participants: [aiResult.personIdHash],
        type: 'document-ai'
      })

      if (!chatResult.success) {
        throw new Error('Failed to create chat topic')
      }

      // Step 5: Post initial analysis messages
      emit({ stage: 'summarizing', progress: 90, message: 'Posting analysis...' })

      // AI introduces itself with the analysis
      await this.deps.chatPlan.sendMessage({
        topicId: chatResult.topicId,
        text: this.formatAnalysisMessage(documentTitle, extraction),
        senderPersonId: aiResult.personIdHash,
        isAI: true
      })

      // Step 6: Store subjects in memory system
      await this.deps.chatMemoryPlan.extractSubjects({
        topicId: chatResult.topicId,
        text: documentText,
        subjects: extraction.subjects.map((s: any) => s.name)
      })

      emit({ stage: 'complete', progress: 100, message: 'Document AI ready' })

      return {
        success: true,
        aiPersonIdHash: aiResult.personIdHash,
        topicId: chatResult.topicId,
        blobHash: blobResult.hash
      }

    } catch (error: any) {
      emit({ stage: 'error', progress: 0, message: error.message, error: error.message })
      return {
        success: false,
        error: error.message
      }
    }
  }

  private formatAnalysisMessage(title: string, extraction: any): string {
    const subjectsList = extraction.subjects
      .map((s: any) => `- **${s.name}**: ${s.description}`)
      .join('\n')

    const keywords = extraction.keywords.slice(0, 10).join(', ')

    return `**Document Analysis Complete**

**Title:** ${title}
**Word Count:** ${extraction.metadata.wordCount}

**Summary:**
${extraction.summary}

**Key Topics:**
${subjectsList || '- No specific topics identified'}

**Keywords:** ${keywords || 'No keywords extracted'}

I've analyzed this document and am ready to answer your questions about it.`
  }

  private extractTitleFromFilename(filename: string): string {
    return filename
      .replace(/\.[^/.]+$/, '')  // Remove extension
      .replace(/[-_]/g, ' ')     // Replace separators with spaces
      .replace(/\b\w/g, l => l.toUpperCase())  // Title case
  }
}
