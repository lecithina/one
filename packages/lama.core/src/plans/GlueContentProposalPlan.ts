// packages/lama.core/src/plans/GlueContentProposalPlan.ts
import type {
  GlueContentProposal,
  GetContentProposalsResponse,
  ApproveContentProposalRequest,
  ApproveContentProposalResponse,
  DismissContentProposalRequest,
  DismissContentProposalResponse,
  CreateContentProposalRequest,
} from './glue-content-proposal-types.js';

const MAX_PROPOSALS = 5;

export interface GlueContentProposalPlanDeps {
  storeVersionedObject: (obj: any) => Promise<{ idHash: string; hash: string }>;
  getObjectByIdHash: (idHash: string) => Promise<{ obj: any } | null>;
  calculateIdHashOfObj: (obj: any) => string;
  getObjectsWithType: (type: string) => Promise<Array<{ obj: any; idHash: string }>>;
  gluePlan: {
    shareToGlue: (request: any) => Promise<{ success: boolean; glueTopicId?: string; error?: string }>;
  };
  userEmail: string;
  createProposalInteractionPlan: (
    userEmail: string,
    proposalIdHash: string,
    action: 'dismiss' | 'share',
    topicId: string,
  ) => Promise<{ planIdHash: string }>;
  createProposalInteractionResponse: (
    planIdHash: string,
    success: boolean,
    options?: { sharedToTopicId?: string },
  ) => Promise<any>;
  isProposalDismissed: (userEmail: string, proposalIdHash: string) => Promise<boolean>;
}

export class GlueContentProposalPlan {
  private deps: GlueContentProposalPlanDeps;
  private dismissedSet = new Set<string>();

  constructor(deps: GlueContentProposalPlanDeps) {
    this.deps = deps;
  }

  async create(request: CreateContentProposalRequest): Promise<{ idHash: string }> {
    const obj = {
      $type$: 'GlueContentProposal',
      sourceUrl: request.sourceUrl,
      sourceType: request.sourceType,
      sourceTitle: request.sourceTitle,
      originalContent: request.originalContent,
      rewrittenContent: request.rewrittenContent,
      memoryHash: request.memoryHash,
      createdAt: Date.now(),
    };

    const result = await this.deps.storeVersionedObject(obj);
    return { idHash: result.idHash };
  }

  async getProposals(): Promise<GetContentProposalsResponse> {
    const all = await this.deps.getObjectsWithType('GlueContentProposal');

    // Filter dismissed (check both in-memory cache and persistent storage)
    const pending: GlueContentProposal[] = [];
    for (const entry of all) {
      const { obj, idHash } = entry;
      if (this.dismissedSet.has(idHash)) continue;

      const dismissed = await this.deps.isProposalDismissed(this.deps.userEmail, idHash);
      if (dismissed) {
        this.dismissedSet.add(idHash);
        continue;
      }

      pending.push({
        idHash,
        sourceUrl: obj.sourceUrl,
        sourceType: obj.sourceType,
        sourceTitle: obj.sourceTitle,
        originalContent: obj.originalContent,
        rewrittenContent: obj.rewrittenContent,
        memoryHash: obj.memoryHash,
        createdAt: obj.createdAt,
      });
    }

    // Sort newest first, cap at MAX_PROPOSALS
    pending.sort((a, b) => b.createdAt - a.createdAt);
    const capped = pending.slice(0, MAX_PROPOSALS);

    return { proposals: capped, count: capped.length };
  }

  async getProposalCount(): Promise<number> {
    const result = await this.getProposals();
    return result.count;
  }

  async approve(request: ApproveContentProposalRequest): Promise<ApproveContentProposalResponse> {
    const entry = await this.deps.getObjectByIdHash(request.proposalIdHash);
    if (!entry) {
      return { success: false, error: 'Proposal not found' };
    }

    // Publish to glue.one using the (possibly edited) text
    const shareResult = await this.deps.gluePlan.shareToGlue({
      message: {
        id: request.proposalIdHash,
        text: request.publishText,
        senderId: 'content-proposal',
        senderName: 'Content Proposal',
        timestamp: new Date(),
        isOwn: true,
      },
    });

    if (!shareResult.success) {
      return { success: false, error: shareResult.error };
    }

    // Record as shared (reuses existing proposal interaction pattern)
    const glueTopicId = shareResult.glueTopicId || 'glue';
    const { planIdHash } = await this.deps.createProposalInteractionPlan(
      this.deps.userEmail,
      request.proposalIdHash,
      'share',
      glueTopicId,
    );
    await this.deps.createProposalInteractionResponse(planIdHash, true, {
      sharedToTopicId: glueTopicId,
    });

    this.dismissedSet.add(request.proposalIdHash);

    return { success: true, glueTopicId };
  }

  async dismiss(request: DismissContentProposalRequest): Promise<DismissContentProposalResponse> {
    const { planIdHash } = await this.deps.createProposalInteractionPlan(
      this.deps.userEmail,
      request.proposalIdHash,
      'dismiss',
      'glue',
    );
    await this.deps.createProposalInteractionResponse(planIdHash, true);

    this.dismissedSet.add(request.proposalIdHash);

    const remaining = await this.getProposalCount();
    return { success: true, remainingCount: remaining };
  }
}
