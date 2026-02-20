// packages/lama.core/plans/DocumentAIPlan.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DocumentAIPlan } from './DocumentAIPlan.js'
import type { ExtractionProgress } from '../services/document-extraction/types.js'

describe('DocumentAIPlan', () => {
  let plan: DocumentAIPlan
  let mockDeps: any

  beforeEach(() => {
    mockDeps = {
      aiManager: {
        createAI: vi.fn().mockResolvedValue({
          success: true,
          personIdHash: 'ai-person-hash',
          name: 'Q4 Report'
        })
      },
      chatPlan: {
        createConversation: vi.fn().mockResolvedValue({
          success: true,
          topicId: 'topic-123'
        }),
        sendMessage: vi.fn().mockResolvedValue({ success: true })
      },
      documentExtractor: {
        extractFromText: vi.fn().mockResolvedValue({
          text: 'Document content',
          subjects: [{ name: 'finance', description: 'Financial data', keywords: ['budget'], confidence: 0.9 }],
          keywords: ['budget', 'q4'],
          summary: 'Q4 financial report summary',
          metadata: { title: 'Q4 Report', wordCount: 100 },
          fileInfo: { name: 'q4-report.pdf', size: 1024, mimeType: 'application/pdf' }
        })
      },
      chatMemoryPlan: {
        extractSubjects: vi.fn().mockResolvedValue({ success: true })
      },
      storeArrayBufferAsBlob: vi.fn().mockResolvedValue({ hash: 'blob-hash' })
    }
    plan = new DocumentAIPlan(mockDeps)
  })

  describe('createDocumentAI', () => {
    it('should create AI identity from document', async () => {
      const result = await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(result.success).toBe(true)
      expect(result.aiPersonIdHash).toBe('ai-person-hash')
      expect(result.topicId).toBe('topic-123')
      expect(mockDeps.aiManager.createAI).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'Q4 Report' })
      )
    })

    it('should store document as blob', async () => {
      const fileData = new ArrayBuffer(1024)
      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData
      })

      expect(mockDeps.storeArrayBufferAsBlob).toHaveBeenCalledWith(fileData)
    })

    it('should call document extractor with text and filename', async () => {
      await plan.createDocumentAI({
        documentText: 'Test document text',
        filename: 'test.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(mockDeps.documentExtractor.extractFromText).toHaveBeenCalledWith(
        'Test document text',
        'test.pdf',
        expect.any(Function)
      )
    })

    it('should create conversation with AI as participant', async () => {
      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(mockDeps.chatPlan.createConversation).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Q4 Report',
          participants: ['ai-person-hash'],
          type: 'document-ai'
        })
      )
    })

    it('should send initial analysis message from AI', async () => {
      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(mockDeps.chatPlan.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          topicId: 'topic-123',
          senderPersonId: 'ai-person-hash',
          isAI: true
        })
      )
    })

    it('should store subjects in memory system', async () => {
      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(mockDeps.chatMemoryPlan.extractSubjects).toHaveBeenCalledWith(
        expect.objectContaining({
          topicId: 'topic-123',
          text: 'Document content',
          subjects: ['finance']
        })
      )
    })

    it('should emit progress events', async () => {
      const progressEvents: ExtractionProgress[] = []

      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'q4-report.pdf',
        fileData: new ArrayBuffer(1024),
        onProgress: (p) => progressEvents.push(p)
      })

      const stages = progressEvents.map(p => p.stage)
      expect(stages).toContain('reading')
      expect(stages).toContain('extracting')
      expect(stages).toContain('analyzing')
      expect(stages).toContain('complete')
    })

    it('should return error when AI creation fails', async () => {
      mockDeps.aiManager.createAI.mockResolvedValue({
        success: false,
        error: 'AI creation failed'
      })

      const result = await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'test.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
    })

    it('should return error when chat creation fails', async () => {
      mockDeps.chatPlan.createConversation.mockResolvedValue({
        success: false,
        error: 'Chat creation failed'
      })

      const result = await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'test.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
    })

    it('should extract title from filename when metadata title missing', async () => {
      mockDeps.documentExtractor.extractFromText.mockResolvedValue({
        text: 'Document content',
        subjects: [],
        keywords: [],
        summary: 'Summary',
        metadata: { wordCount: 100 }, // no title
        fileInfo: { name: 'my-awesome-report.pdf', size: 1024, mimeType: 'application/pdf' }
      })

      await plan.createDocumentAI({
        documentText: 'Document content',
        filename: 'my-awesome-report.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(mockDeps.aiManager.createAI).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: 'My Awesome Report'
        })
      )
    })
  })
})
