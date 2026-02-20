// packages/lama.core/src/plans/GlueContentProposalPlan.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GlueContentProposalPlan } from './GlueContentProposalPlan.js';

describe('GlueContentProposalPlan', () => {
  let plan: GlueContentProposalPlan;
  let mockDeps: any;

  beforeEach(() => {
    mockDeps = {
      storeVersionedObject: vi.fn().mockResolvedValue({
        idHash: 'proposal-id-1',
        hash: 'version-hash-1'
      }),
      getObjectByIdHash: vi.fn().mockResolvedValue(null),
      calculateIdHashOfObj: vi.fn().mockReturnValue('proposal-id-1'),
      getObjectsWithType: vi.fn().mockResolvedValue([]),
      gluePlan: {
        shareToGlue: vi.fn().mockResolvedValue({ success: true, glueTopicId: 'glue-topic-1' })
      },
      userEmail: 'test@example.com',
      createProposalInteractionPlan: vi.fn().mockResolvedValue({ planIdHash: 'plan-hash' }),
      createProposalInteractionResponse: vi.fn().mockResolvedValue({}),
      isProposalDismissed: vi.fn().mockResolvedValue(false),
    };
    plan = new GlueContentProposalPlan(mockDeps);
  });

  it('creates a content proposal', async () => {
    const result = await plan.create({
      sourceUrl: 'https://example.com/article',
      sourceType: 'rss',
      sourceTitle: 'Test Article',
      originalContent: 'Original summary...',
      rewrittenContent: 'Rewritten for glue.one...',
    });

    expect(mockDeps.storeVersionedObject).toHaveBeenCalledWith(
      expect.objectContaining({
        $type$: 'GlueContentProposal',
        sourceUrl: 'https://example.com/article',
        sourceType: 'rss',
      })
    );
    expect(result.idHash).toBe('proposal-id-1');
  });

  it('returns at most 5 pending proposals', async () => {
    const proposals = Array.from({ length: 8 }, (_, i) => ({
      obj: {
        $type$: 'GlueContentProposal',
        sourceUrl: `https://example.com/${i}`,
        sourceType: 'rss' as const,
        sourceTitle: `Article ${i}`,
        originalContent: `Original ${i}`,
        rewrittenContent: `Rewritten ${i}`,
        createdAt: Date.now() - i * 1000,
      },
      idHash: `id-${i}`,
    }));
    mockDeps.getObjectsWithType.mockResolvedValue(proposals);

    const result = await plan.getProposals();
    expect(result.proposals.length).toBe(5);
    expect(result.count).toBe(5);
  });

  it('filters out dismissed proposals', async () => {
    mockDeps.getObjectsWithType.mockResolvedValue([{
      obj: {
        $type$: 'GlueContentProposal',
        sourceUrl: 'https://example.com/1',
        sourceType: 'rss',
        sourceTitle: 'Dismissed Article',
        originalContent: 'Original',
        rewrittenContent: 'Rewritten',
        createdAt: Date.now(),
      },
      idHash: 'dismissed-id',
    }]);
    mockDeps.isProposalDismissed.mockResolvedValue(true);

    const result = await plan.getProposals();
    expect(result.proposals.length).toBe(0);
  });

  it('approves a proposal and publishes to glue', async () => {
    mockDeps.getObjectByIdHash.mockResolvedValue({
      obj: {
        $type$: 'GlueContentProposal',
        sourceUrl: 'https://example.com/1',
        sourceType: 'rss',
        sourceTitle: 'Test',
        originalContent: 'Original',
        rewrittenContent: 'Rewritten',
        createdAt: Date.now(),
      }
    });

    const result = await plan.approve({
      proposalIdHash: 'proposal-id-1',
      publishText: 'Edited post for glue.one',
    });

    expect(result.success).toBe(true);
    expect(mockDeps.gluePlan.shareToGlue).toHaveBeenCalled();
    expect(mockDeps.createProposalInteractionPlan).toHaveBeenCalledWith(
      'test@example.com', 'proposal-id-1', 'share', expect.any(String)
    );
  });

  it('dismisses a proposal', async () => {
    mockDeps.getObjectsWithType.mockResolvedValue([]);

    const result = await plan.dismiss({ proposalIdHash: 'proposal-id-1' });

    expect(result.success).toBe(true);
    expect(mockDeps.createProposalInteractionPlan).toHaveBeenCalledWith(
      'test@example.com', 'proposal-id-1', 'dismiss', expect.any(String)
    );
  });
});
