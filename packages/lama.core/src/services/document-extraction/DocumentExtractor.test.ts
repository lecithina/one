// packages/lama.core/services/document-extraction/DocumentExtractor.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DocumentExtractor } from './DocumentExtractor.js'
import type { ProgressCallback, ExtractionProgress } from './types.js'

describe('DocumentExtractor', () => {
  let extractor: DocumentExtractor
  let mockLLMManager: any

  beforeEach(() => {
    mockLLMManager = {
      chat: vi.fn().mockResolvedValue({
        content: JSON.stringify({
          subjects: [{ name: 'test-subject', description: 'A test', keywords: ['test'], confidence: 0.9 }],
          keywords: ['test', 'document'],
          summary: 'Test document summary'
        })
      })
    }
    extractor = new DocumentExtractor(mockLLMManager)
  })

  describe('extractFromText', () => {
    it('should extract subjects, keywords, and summary from text', async () => {
      const text = 'This is a test document about software development.'
      const progress: ExtractionProgress[] = []
      const onProgress: ProgressCallback = (p) => progress.push(p)

      const result = await extractor.extractFromText(text, 'test.txt', onProgress)

      expect(result.text).toBe(text)
      expect(result.subjects).toHaveLength(1)
      expect(result.keywords).toContain('test')
      expect(result.summary).toBeDefined()
      expect(progress.some(p => p.stage === 'complete')).toBe(true)
    })

    it('should call LLM manager with correct 3-argument signature', async () => {
      const text = 'Test document content.'

      await extractor.extractFromText(text, 'test.txt', undefined, 'test-model')

      expect(mockLLMManager.chat).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: expect.stringContaining('Analyze this document') })
        ]),
        'test-model',
        expect.objectContaining({ temperature: 0, responseFormat: 'json' })
      )
    })

    it('should use default model ID when not provided', async () => {
      const text = 'Test document content.'

      await extractor.extractFromText(text, 'test.txt')

      expect(mockLLMManager.chat).toHaveBeenCalledWith(
        expect.any(Array),
        'default',
        expect.any(Object)
      )
    })
  })
})
