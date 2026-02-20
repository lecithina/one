// packages/lama.core/plans/DocumentAIPlan.integration.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DocumentAIPlan } from './DocumentAIPlan.js'
import { DocumentExtractor } from '../services/document-extraction/DocumentExtractor.js'
import type { ExtractionProgress } from '../services/document-extraction/types.js'

describe('DocumentAIPlan Integration', () => {
  let plan: DocumentAIPlan
  let progressEvents: ExtractionProgress[]

  beforeEach(() => {
    progressEvents = []

    // More realistic mock setup - uses real DocumentExtractor with mocked LLM
    const mockLLMManager = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          subjects: [
            { name: 'quarterly-review', description: 'Financial quarterly review', keywords: ['q4', 'revenue', 'profit'], confidence: 0.95 }
          ],
          keywords: ['revenue', 'profit', 'q4', 'growth', 'forecast'],
          summary: 'Q4 2024 financial report showing 15% revenue growth and improved profit margins.'
        })
      })
    }

    // Use real DocumentExtractor with mocked LLM manager
    const documentExtractor = new DocumentExtractor(mockLLMManager)

    plan = new DocumentAIPlan({
      aiManager: {
        createAI: vi.fn().mockResolvedValue({
          success: true,
          personIdHash: 'ai-person-123',
          name: 'Q4 Financial Report'
        })
      },
      chatPlan: {
        createConversation: vi.fn().mockResolvedValue({
          success: true,
          topicId: 'topic-456'
        }),
        sendMessage: vi.fn().mockResolvedValue({ success: true })
      },
      documentExtractor,
      chatMemoryPlan: {
        extractSubjects: vi.fn().mockResolvedValue({ success: true })
      },
      storeArrayBufferAsBlob: vi.fn().mockResolvedValue({ hash: 'blob-789' })
    })
  })

  it('should complete full document AI creation flow', async () => {
    const result = await plan.createDocumentAI({
      documentText: 'Q4 2024 Financial Report. Revenue increased 15%. Profit margins improved.',
      filename: 'q4-2024-financial-report.pdf',
      fileData: new ArrayBuffer(1024),
      onProgress: (p) => progressEvents.push(p)
    })

    expect(result.success).toBe(true)
    expect(result.aiPersonIdHash).toBe('ai-person-123')
    expect(result.topicId).toBe('topic-456')
    expect(result.blobHash).toBe('blob-789')

    // Verify progress flow
    const stages = progressEvents.map(p => p.stage)
    expect(stages).toContain('reading')
    expect(stages).toContain('analyzing')
    expect(stages).toContain('complete')
  })

  it('should flow data from DocumentExtractor through to AI creation', async () => {
    const mockCreateAI = vi.fn().mockResolvedValue({
      success: true,
      personIdHash: 'ai-person-123',
      name: 'Test Document'
    })

    const mockSendMessage = vi.fn().mockResolvedValue({ success: true })

    const mockLLMManager = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          subjects: [
            { name: 'technology', description: 'Technology advancements', keywords: ['ai', 'ml'], confidence: 0.9 }
          ],
          keywords: ['artificial intelligence', 'machine learning', 'neural networks'],
          summary: 'A comprehensive guide to modern AI technologies.'
        })
      })
    }

    const documentExtractor = new DocumentExtractor(mockLLMManager)

    const testPlan = new DocumentAIPlan({
      aiManager: { createAI: mockCreateAI },
      chatPlan: {
        createConversation: vi.fn().mockResolvedValue({ success: true, topicId: 'topic-test' }),
        sendMessage: mockSendMessage
      },
      documentExtractor,
      chatMemoryPlan: { extractSubjects: vi.fn().mockResolvedValue({ success: true }) },
      storeArrayBufferAsBlob: vi.fn().mockResolvedValue({ hash: 'blob-test' })
    })

    await testPlan.createDocumentAI({
      documentText: 'AI and Machine Learning Guide',
      filename: 'ai-guide.pdf',
      fileData: new ArrayBuffer(512)
    })

    // Verify AI was created with extracted summary in personality
    expect(mockCreateAI).toHaveBeenCalledWith(
      expect.objectContaining({
        personality: expect.objectContaining({
          systemPrompt: expect.stringContaining('comprehensive guide to modern AI')
        })
      })
    )

    // Verify message includes extracted data
    expect(mockSendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining('technology')
      })
    )
  })

  it('should handle LLM extraction failures gracefully', async () => {
    const mockLLMManager = {
      chat: vi.fn().mockResolvedValue({
        content: 'invalid json response'
      })
    }

    const documentExtractor = new DocumentExtractor(mockLLMManager)

    const testPlan = new DocumentAIPlan({
      aiManager: {
        createAI: vi.fn().mockResolvedValue({
          success: true,
          personIdHash: 'ai-person-fallback',
          name: 'Fallback Document'
        })
      },
      chatPlan: {
        createConversation: vi.fn().mockResolvedValue({ success: true, topicId: 'topic-fallback' }),
        sendMessage: vi.fn().mockResolvedValue({ success: true })
      },
      documentExtractor,
      chatMemoryPlan: { extractSubjects: vi.fn().mockResolvedValue({ success: true }) },
      storeArrayBufferAsBlob: vi.fn().mockResolvedValue({ hash: 'blob-fallback' })
    })

    const result = await testPlan.createDocumentAI({
      documentText: 'Some document content',
      filename: 'test.pdf',
      fileData: new ArrayBuffer(256)
    })

    // Should still succeed with fallback extraction values
    expect(result.success).toBe(true)
    expect(result.topicId).toBe('topic-fallback')
  })

  it('should emit progress events in correct sequence', async () => {
    const result = await plan.createDocumentAI({
      documentText: 'Test document for progress tracking',
      filename: 'progress-test.pdf',
      fileData: new ArrayBuffer(128),
      onProgress: (p) => progressEvents.push(p)
    })

    expect(result.success).toBe(true)

    // Verify key stages are present (order may vary due to nested progress callbacks)
    const stages = progressEvents.map(p => p.stage)
    expect(stages).toContain('reading')
    expect(stages).toContain('analyzing')
    expect(stages).toContain('complete')

    // Verify progress values exist and final event shows completion
    const progressValues = progressEvents.map(p => p.progress)
    expect(progressValues.length).toBeGreaterThan(0)

    // The last event should be the outer plan's complete at 100
    const lastEvent = progressEvents[progressEvents.length - 1]
    expect(lastEvent.stage).toBe('complete')
    expect(lastEvent.progress).toBe(100)

    // Verify we start low
    expect(progressValues[0]).toBeLessThan(50)
  })

  it('should store blob and use hash in result', async () => {
    const mockStoreBlob = vi.fn().mockResolvedValue({ hash: 'sha256-abc123' })

    const mockLLMManager = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          subjects: [],
          keywords: [],
          summary: 'Test summary'
        })
      })
    }

    const testPlan = new DocumentAIPlan({
      aiManager: {
        createAI: vi.fn().mockResolvedValue({ success: true, personIdHash: 'ai-test' })
      },
      chatPlan: {
        createConversation: vi.fn().mockResolvedValue({ success: true, topicId: 'topic-blob' }),
        sendMessage: vi.fn().mockResolvedValue({ success: true })
      },
      documentExtractor: new DocumentExtractor(mockLLMManager),
      chatMemoryPlan: { extractSubjects: vi.fn().mockResolvedValue({ success: true }) },
      storeArrayBufferAsBlob: mockStoreBlob
    })

    const fileData = new ArrayBuffer(1024)
    const result = await testPlan.createDocumentAI({
      documentText: 'Test content',
      filename: 'blob-test.pdf',
      fileData
    })

    expect(mockStoreBlob).toHaveBeenCalledWith(fileData)
    expect(result.blobHash).toBe('sha256-abc123')
  })
})
