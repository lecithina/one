// packages/lama.core/src/plans/glue-content-proposal-types.ts

export interface GlueContentProposal {
  /** ONE.core idHash of this proposal */
  idHash: string;
  /** Source URL (also the recipe ID field) */
  sourceUrl: string;
  /** Content origin */
  sourceType: 'rss' | 'youtube' | 'document';
  /** Original title from source */
  sourceTitle: string;
  /** Raw content before rewrite */
  originalContent: string;
  /** AI-rewritten post ready for glue.one */
  rewrittenContent: string;
  /** Optional link to memory object */
  memoryHash?: string;
  /** When the proposal was created */
  createdAt: number;
}

export interface GetContentProposalsResponse {
  proposals: GlueContentProposal[];
  count: number;
}

export interface ApproveContentProposalRequest {
  /** idHash of the proposal to approve */
  proposalIdHash: string;
  /** Final text to publish (may be user-edited) */
  publishText: string;
}

export interface ApproveContentProposalResponse {
  success: boolean;
  glueTopicId?: string;
  error?: string;
}

export interface DismissContentProposalRequest {
  proposalIdHash: string;
}

export interface DismissContentProposalResponse {
  success: boolean;
  remainingCount: number;
}

export interface CreateContentProposalRequest {
  sourceUrl: string;
  sourceType: 'rss' | 'youtube' | 'document';
  sourceTitle: string;
  originalContent: string;
  rewrittenContent: string;
  memoryHash?: string;
}
