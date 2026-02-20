// packages/lama.core/plans/MessageAttachmentPlan.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MessageAttachmentPlan } from './MessageAttachmentPlan.js'
import type { ExtractionProgress } from '../services/document-extraction/types.js'

describe('MessageAttachmentPlan', () => {
  let plan: MessageAttachmentPlan
  let mockDeps: any

  beforeEach(() => {
    mockDeps = {
      documentExtractor: {
        extractFromText: vi.fn().mockResolvedValue({
          subjects: [{ name: 'finance', description: 'Financial data', keywords: ['budget'], confidence: 0.9 }],
          keywords: ['budget', 'report'],
          summary: 'Financial summary'
        })
      },
      chatMemoryPlan: {
        extractSubjects: vi.fn().mockResolvedValue({ success: true }),
        updateMemoryFromChat: vi.fn().mockResolvedValue({ success: true })
      },
      storeArrayBufferAsBlob: vi.fn().mockResolvedValue({ hash: 'blob-hash' })
    }
    plan = new MessageAttachmentPlan(mockDeps)
  })

  describe('addDocumentToChat', () => {
    it('should add document knowledge to existing chat', async () => {
      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content about budgets',
        filename: 'budget.pdf',
        fileData: new ArrayBuffer(1024)
      })

      expect(result.success).toBe(true)
      expect(result.blobHash).toBe('blob-hash')
      expect(mockDeps.chatMemoryPlan.extractSubjects).toHaveBeenCalledWith(
        expect.objectContaining({ topicId: 'topic-123' })
      )
    })

    it('should store document as blob', async () => {
      const fileData = new ArrayBuffer(2048)
      await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'report.pdf',
        fileData
      })

      expect(mockDeps.storeArrayBufferAsBlob).toHaveBeenCalledWith(fileData)
    })

    it('should call document extractor with text and filename', async () => {
      await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Test document text',
        filename: 'test.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(mockDeps.documentExtractor.extractFromText).toHaveBeenCalledWith(
        'Test document text',
        'test.pdf'
      )
    })

    it('should extract subjects to chat memory', async () => {
      await plan.addDocumentToChat({
        topicId: 'topic-456',
        documentText: 'Finance document content',
        filename: 'finance.pdf',
        fileData: new ArrayBuffer(512)
      })

      expect(mockDeps.chatMemoryPlan.extractSubjects).toHaveBeenCalledWith({
        topicId: 'topic-456',
        text: 'Finance document content',
        subjects: ['finance']
      })
    })

    it('should update memory with keywords', async () => {
      await plan.addDocumentToChat({
        topicId: 'topic-789',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(256)
      })

      expect(mockDeps.chatMemoryPlan.updateMemoryFromChat).toHaveBeenCalledWith({
        topicId: 'topic-789',
        keywords: ['budget', 'report']
      })
    })

    it('should return subjects and keywords added', async () => {
      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.subjectsAdded).toEqual(['finance'])
      expect(result.keywordsAdded).toEqual(['budget', 'report'])
    })

    it('should emit progress events', async () => {
      const progressEvents: ExtractionProgress[] = []

      await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100),
        onProgress: (p) => progressEvents.push(p)
      })

      const stages = progressEvents.map(p => p.stage)
      expect(stages).toContain('reading')
      expect(stages).toContain('extracting')
      expect(stages).toContain('analyzing')
      expect(stages).toContain('complete')
    })

    it('should return error when blob storage fails', async () => {
      mockDeps.storeArrayBufferAsBlob.mockRejectedValue(new Error('Storage failed'))

      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Storage failed')
    })

    it('should return error when document extraction fails', async () => {
      mockDeps.documentExtractor.extractFromText.mockRejectedValue(
        new Error('Extraction failed')
      )

      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Extraction failed')
    })

    it('should return error when memory extraction fails', async () => {
      mockDeps.chatMemoryPlan.extractSubjects.mockRejectedValue(
        new Error('Memory extraction failed')
      )

      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Memory extraction failed')
    })

    it('should emit error progress when operation fails', async () => {
      mockDeps.storeArrayBufferAsBlob.mockRejectedValue(new Error('Storage failed'))
      const progressEvents: ExtractionProgress[] = []

      await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100),
        onProgress: (p) => progressEvents.push(p)
      })

      const errorEvent = progressEvents.find(p => p.stage === 'error')
      expect(errorEvent).toBeDefined()
      expect(errorEvent?.error).toBe('Storage failed')
    })

    it('should handle documents with no subjects', async () => {
      mockDeps.documentExtractor.extractFromText.mockResolvedValue({
        subjects: [],
        keywords: ['keyword1', 'keyword2'],
        summary: 'A document with no subjects'
      })

      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(true)
      expect(result.subjectsAdded).toEqual([])
      expect(result.keywordsAdded).toEqual(['keyword1', 'keyword2'])
    })

    it('should handle documents with no keywords', async () => {
      mockDeps.documentExtractor.extractFromText.mockResolvedValue({
        subjects: [{ name: 'topic', description: 'A topic', keywords: [], confidence: 0.8 }],
        keywords: [],
        summary: 'A document with no keywords'
      })

      const result = await plan.addDocumentToChat({
        topicId: 'topic-123',
        documentText: 'Document content',
        filename: 'doc.pdf',
        fileData: new ArrayBuffer(100)
      })

      expect(result.success).toBe(true)
      expect(result.subjectsAdded).toEqual(['topic'])
      expect(result.keywordsAdded).toEqual([])
    })
  })
})
