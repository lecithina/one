// packages/lama.core/one-ai/models/TopicAnalysisModel.test.ts
/**
 * Tests for TopicAnalysisModel Subject → Journal + Memory integration
 *
 * Following refinio.cli testing patterns:
 * - Mock dependencies with vi.fn()
 * - Test success and error paths
 * - Verify integration between modules
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Use vi.hoisted() to define mock before vi.mock hoisting
const { mockCreateOrUpdateSubject } = vi.hoisted(() => ({
  mockCreateOrUpdateSubject: vi.fn()
}))

// Mock ONE.core modules before importing TopicAnalysisModel
vi.mock('@refinio/one.core-exp/lib/storage-versioned-objects.js', () => ({
  storeVersionedObject: vi.fn().mockResolvedValue({ idHash: 'mock-id-hash', hash: 'mock-hash' }),
  getObjectByIdHash: vi.fn().mockResolvedValue({ obj: {} })
}))

vi.mock('@refinio/one.core-exp/lib/util/object.js', () => ({
  calculateIdHashOfObj: vi.fn().mockResolvedValue('calculated-id-hash')
}))

vi.mock('@refinio/one.core-exp/lib/message-bus.js', () => ({
  createMessageBus: vi.fn().mockReturnValue({
    send: vi.fn()
  })
}))

vi.mock('@refinio/one.core-exp/lib/instance.js', () => ({
  getInstanceOwnerIdHash: vi.fn().mockReturnValue('owner-id-hash')
}))

// Mock the Subject module with factory function
vi.mock('./Subject.js', () => ({
  createOrUpdateSubject: mockCreateOrUpdateSubject
}))

// Import after mocks are set up
import TopicAnalysisModel from './TopicAnalysisModel.js'
import type { StoryFactory, Plan, ExecutionMetadata, OperationResult } from '@refinio/api/plan-system'
import type { MemoryPlan as CoreMemoryPlan } from '@refinio/memory.core'

describe('TopicAnalysisModel', () => {
  let model: TopicAnalysisModel
  let mockChannelManager: any
  let mockTopicModel: any
  let mockStoryFactory: StoryFactory
  let mockCoreMemoryPlan: CoreMemoryPlan

  beforeEach(() => {
    // Reset all mocks
    vi.clearAllMocks()

    // Configure createOrUpdateSubject mock
    mockCreateOrUpdateSubject.mockResolvedValue({
      subject: {
        $type$: 'Subject',
        description: 'Test subject description',
        keywords: ['test-keyword-id-hash']
      },
      idHash: 'subject-id-hash',
      hash: 'subject-hash'
    })

    // Mock ChannelManager
    mockChannelManager = {
      onUpdated: vi.fn().mockReturnValue(() => {}),
      postToChannel: vi.fn().mockResolvedValue(undefined)
    }

    // Mock TopicModel
    mockTopicModel = {
      findTopic: vi.fn().mockResolvedValue({ channel: 'channel-hash' }),
      topics: {
        all: vi.fn().mockResolvedValue([])
      }
    }

    // Mock StoryFactory
    mockStoryFactory = {
      registerPlan: vi.fn().mockResolvedValue('plan-id-hash'),
      wrapExecution: vi.fn().mockImplementation(async (metadata: ExecutionMetadata, operation: () => Promise<OperationResult<any>>) => {
        const opResult = await operation()
        return {
          result: opResult.result,
          storyId: 'story-id-hash',
          assemblyId: undefined
        }
      }),
      onStoryCreated: vi.fn().mockReturnValue(() => {})
    } as unknown as StoryFactory

    // Mock CoreMemoryPlan
    mockCoreMemoryPlan = {
      createMemory: vi.fn().mockResolvedValue({
        idHash: 'memory-id-hash',
        memory: {
          $type$: 'Memory',
          title: 'Test Memory',
          sourceSubjects: ['subject-id-hash']
        }
      })
    } as unknown as CoreMemoryPlan

    // Create model instance
    model = new TopicAnalysisModel(mockChannelManager, mockTopicModel)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('setStoryFactory', () => {
    it('should register SubjectsPlan with factory', async () => {
      await model.setStoryFactory(mockStoryFactory)

      expect(mockStoryFactory.registerPlan).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'SubjectsPlan',
          name: 'Subjects Plan',
          domain: 'analysis'
        })
      )
    })
  })

  describe('setMemoryPlan', () => {
    it('should store the CoreMemoryPlan reference', () => {
      model.setMemoryPlan(mockCoreMemoryPlan)
      // No direct way to verify internal state, but we can verify it works via createSubject
      expect(true).toBe(true) // Placeholder - real verification happens in createSubject tests
    })
  })

  describe('createSubject', () => {
    beforeEach(async () => {
      // Initialize model
      await model.init()
    })

    it('should create subject and return result without Story/Memory when dependencies not set', async () => {
      const result = await model.createSubject(
        'topic-123',
        ['keyword1', 'keyword2'],
        'keyword-combination',
        'Test subject description',
        0.9
      )

      expect(mockCreateOrUpdateSubject).toHaveBeenCalledWith(
        'topic-123',
        'Test subject description',
        ['keyword1', 'keyword2']
      )
      expect(result.idHash).toBe('subject-id-hash')
      expect(result.hash).toBe('subject-hash')
    })

    it('should create Story when StoryFactory is set', async () => {
      await model.setStoryFactory(mockStoryFactory)

      await model.createSubject(
        'topic-123',
        ['keyword1', 'keyword2'],
        'keyword-combination',
        'Test subject description',
        0.9
      )

      expect(mockStoryFactory.wrapExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          title: expect.stringContaining('Subject:'),
          planTypeName: 'SubjectsPlan'
        }),
        expect.any(Function)
      )
    })

    it('should create Memory when CoreMemoryPlan is set', async () => {
      model.setMemoryPlan(mockCoreMemoryPlan)

      await model.createSubject(
        'topic-123',
        ['keyword1', 'keyword2'],
        'keyword-combination',
        'Test subject description',
        0.9
      )

      expect(mockCoreMemoryPlan.createMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Subject: keyword1, keyword2',
          sourceSubjects: ['subject-id-hash'],
          facts: [{ statement: 'Test subject description', confidence: 1.0 }],
          entities: expect.arrayContaining([
            { name: 'keyword1', type: 'concept' },
            { name: 'keyword2', type: 'concept' }
          ]),
          prose: 'Test subject description'
        })
      )
    })

    it('should create both Story and Memory when both dependencies are set', async () => {
      await model.setStoryFactory(mockStoryFactory)
      model.setMemoryPlan(mockCoreMemoryPlan)

      await model.createSubject(
        'topic-123',
        ['keyword1'],
        'keyword-combination',
        'Test description',
        0.9
      )

      expect(mockStoryFactory.wrapExecution).toHaveBeenCalled()
      expect(mockCoreMemoryPlan.createMemory).toHaveBeenCalled()
    })

    it('should still return subject when Story creation fails', async () => {
      await model.setStoryFactory(mockStoryFactory)
      ;(mockStoryFactory.wrapExecution as any).mockRejectedValue(new Error('Story creation failed'))

      const result = await model.createSubject(
        'topic-123',
        ['keyword1'],
        'keyword-combination',
        'Test description',
        0.9
      )

      // Subject should still be returned despite Story failure
      expect(result.idHash).toBe('subject-id-hash')
      expect(mockCreateOrUpdateSubject).toHaveBeenCalled()
    })

    it('should still return subject when Memory creation fails', async () => {
      model.setMemoryPlan(mockCoreMemoryPlan)
      ;(mockCoreMemoryPlan.createMemory as any).mockRejectedValue(new Error('Memory creation failed'))

      const result = await model.createSubject(
        'topic-123',
        ['keyword1'],
        'keyword-combination',
        'Test description',
        0.9
      )

      // Subject should still be returned despite Memory failure
      expect(result.idHash).toBe('subject-id-hash')
      expect(mockCreateOrUpdateSubject).toHaveBeenCalled()
    })

    it('should extract topic hash from topicId with name suffix', async () => {
      await model.createSubject(
        'abc123def:LAMA',
        ['keyword1'],
        'keyword-combination',
        'Test description',
        0.9
      )

      expect(mockCreateOrUpdateSubject).toHaveBeenCalledWith(
        'abc123def', // Hash portion only
        'Test description',
        ['keyword1']
      )
    })

    it('should use keyword terms for title when description is empty', async () => {
      await model.setStoryFactory(mockStoryFactory)

      await model.createSubject(
        'topic-123',
        ['important', 'keywords'],
        'keyword-combination',
        '', // Empty description
        0.9
      )

      expect(mockStoryFactory.wrapExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Subject: important, keywords'
        }),
        expect.any(Function)
      )
    })

    it('should truncate long descriptions in Story title', async () => {
      await model.setStoryFactory(mockStoryFactory)

      const longDescription = 'A'.repeat(100) // 100 character description

      await model.createSubject(
        'topic-123',
        ['keyword1'],
        'keyword-combination',
        longDescription,
        0.9
      )

      expect(mockStoryFactory.wrapExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          title: expect.stringMatching(/^Subject: A{50}$/) // Truncated to 50 chars
        }),
        expect.any(Function)
      )
    })

    it('should truncate summary in Memory to 200 characters', async () => {
      model.setMemoryPlan(mockCoreMemoryPlan)

      const longDescription = 'B'.repeat(300) // 300 character description

      await model.createSubject(
        'topic-123',
        ['keyword1'],
        'keyword-combination',
        longDescription,
        0.9
      )

      expect(mockCoreMemoryPlan.createMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          summary: 'B'.repeat(200) // Truncated to 200 chars
        })
      )
    })
  })

  describe('integration flow', () => {
    it('should complete full Subject → Journal + Memory flow', async () => {
      // Initialize model with all dependencies
      await model.init()
      await model.setStoryFactory(mockStoryFactory)
      model.setMemoryPlan(mockCoreMemoryPlan)

      // Create subject
      const result = await model.createSubject(
        'topic-123',
        ['machine-learning', 'ai'],
        'ml-ai',
        'Discussion about machine learning and artificial intelligence',
        0.95
      )

      // Verify complete flow
      // 1. Subject created
      expect(result.idHash).toBe('subject-id-hash')
      expect(mockCreateOrUpdateSubject).toHaveBeenCalled()

      // 2. Story created for Journal
      expect(mockStoryFactory.wrapExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          planTypeName: 'SubjectsPlan'
        }),
        expect.any(Function)
      )

      // 3. Memory created for Memory view
      expect(mockCoreMemoryPlan.createMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceSubjects: ['subject-id-hash'],
          entities: expect.arrayContaining([
            { name: 'machine-learning', type: 'concept' },
            { name: 'ai', type: 'concept' }
          ])
        })
      )
    })
  })
})
