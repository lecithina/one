/**
 * useProposals Hook
 * React hook to manage proposal state and interactions
 *
 * Reference: /specs/019-above-the-chat/plan.md line 133
 */

import { useState, useEffect, useCallback } from 'react';
import { usePlans } from '@refinio/ui.core';
import type {
  Proposal,
  GetProposalsResponse,
  DismissProposalResponse,
  ShareProposalResponse,
} from '../types/proposals';

interface UseProposalsOptions {
  topicId: string;
  currentSubjects?: string[];
  autoRefresh?: boolean;
}

interface UseProposalsResult {
  proposals: Proposal[];
  currentIndex: number;
  currentProposal: Proposal | null;
  loading: boolean;
  error: string | null;
  nextProposal: () => void;
  previousProposal: () => void;
  dismissProposal: (proposalId: string, pastSubjectIdHash: string) => Promise<void>;
  shareProposal: (
    proposalId: string,
    pastSubjectIdHash: string,
    includeMessages?: boolean
  ) => Promise<ShareProposalResponse>;
  refresh: () => Promise<void>;
  refreshForInput: (text: string) => void;
}

export function useProposals({
  topicId,
  currentSubjects,
  autoRefresh = true,
}: UseProposalsOptions): UseProposalsResult {
  const plans = usePlans();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch proposals from Plans (platform-agnostic)
   */
  const fetchProposals = useCallback(
    async (forceRefresh = false) => {
      if (!topicId) {
        console.log('[useProposals] Skipping fetch - no topicId');
        return;
      }

      if (!plans.proposals) {
        console.log('[useProposals] Skipping fetch - proposals plan not available');
        return;
      }

      setLoading(true);
      setError(null);

      try {
        console.log('[useProposals] Fetching proposals for topic:', topicId, 'currentSubjects:', currentSubjects);
        // Cast currentSubjects - branded string type SHA256IdHash<Subject>
        const response: GetProposalsResponse = await plans.proposals.getForTopic({
          topicId,
          currentSubjects: currentSubjects as any,
          forceRefresh,
        });

        console.log('[useProposals] Received response:', response);
        setProposals(response.proposals || []);
        setCurrentIndex(0); // Reset to first proposal

        // Log performance metrics
        if (response.count === 0) {
          console.log('[useProposals] No proposals found for topic:', topicId);
        } else if (response.computeTimeMs) {
          console.log(
            `[useProposals] Fetched ${response.count} proposals in ${response.computeTimeMs}ms (cached: ${response.cached})`
          );
        }
      } catch (err: any) {
        console.error('[useProposals] Error fetching proposals:', err);
        setError(err.message || 'Failed to fetch proposals');
        setProposals([]);
      } finally {
        setLoading(false);
      }
    },
    [topicId, currentSubjects, plans.proposals]
  );

  /**
   * Auto-refresh when current subjects change
   * Note: We don't require currentSubjects because the IPC handler will query them
   */
  useEffect(() => {
    if (autoRefresh && topicId) {
      console.log('[useProposals] Auto-refreshing proposals for topic:', topicId);
      fetchProposals();
    }
  }, [autoRefresh, topicId, fetchProposals]);

  /**
   * Navigate to next proposal
   */
  const nextProposal = useCallback(() => {
    if (proposals.length === 0) return;
    setCurrentIndex((prev) => (prev + 1) % proposals.length);
  }, [proposals.length]);

  /**
   * Navigate to previous proposal
   */
  const previousProposal = useCallback(() => {
    if (proposals.length === 0) return;
    setCurrentIndex((prev) => (prev - 1 + proposals.length) % proposals.length);
  }, [proposals.length]);

  /**
   * Dismiss a proposal
   */
  const dismissProposal = useCallback(
    async (proposalId: string, pastSubjectIdHash: string) => {
      if (!plans.proposals) {
        console.error('[useProposals] Cannot dismiss - proposals plan not available');
        return;
      }

      // Validate required parameters
      if (!proposalId || !topicId || !pastSubjectIdHash) {
        console.error('[useProposals] Cannot dismiss - missing required parameters:', {
          proposalId: proposalId || '(empty)',
          topicId: topicId || '(empty)',
          pastSubjectIdHash: pastSubjectIdHash || '(empty)'
        });
        return;
      }

      try {
        const response: DismissProposalResponse = await plans.proposals.dismiss({
          proposalId,
          topicId,
          pastSubjectIdHash,
        });

        if (response.success) {
          // Remove dismissed proposal from local state
          setProposals((prev) => prev.filter((p) => p.id !== proposalId));

          // Adjust current index if needed
          setCurrentIndex((prev) => {
            if (prev >= proposals.length - 1) {
              return Math.max(0, proposals.length - 2);
            }
            return prev;
          });
        }
      } catch (err: any) {
        console.error('[useProposals] Error dismissing proposal:', err);
        throw err;
      }
    },
    [topicId, proposals.length, plans.proposals]
  );

  /**
   * Share a proposal
   */
  const shareProposal = useCallback(
    async (
      proposalId: string,
      pastSubjectIdHash: string,
      includeMessages = false
    ): Promise<ShareProposalResponse> => {
      if (!plans.proposals) {
        console.error('[useProposals] Cannot share - proposals plan not available');
        // Cast as any - error field may not be in type yet
        return { success: false, error: 'Proposals plan not available' } as any;
      }

      try {
        // Cast pastSubjectIdHash - branded string type SHA256IdHash<Subject>
        const response: ShareProposalResponse = await plans.proposals.share({
          proposalId,
          topicId,
          pastSubjectIdHash: pastSubjectIdHash as any,
          includeMessages,
        });

        if (response.success) {
          // Remove shared proposal from local state (auto-dismissed)
          setProposals((prev) => prev.filter((p) => p.id !== proposalId));

          // Adjust current index if needed
          setCurrentIndex((prev) => {
            if (prev >= proposals.length - 1) {
              return Math.max(0, proposals.length - 2);
            }
            return prev;
          });
        }

        return response;
      } catch (err: any) {
        console.error('[useProposals] Error sharing proposal:', err);
        throw err;
      }
    },
    [topicId, proposals.length, plans.proposals]
  );

  /**
   * Manually refresh proposals
   */
  const refresh = useCallback(async () => {
    await fetchProposals(true);
  }, [fetchProposals]);

  /**
   * Refresh proposals based on input text (for real-time suggestions)
   * Called as user types to potentially update proposal ranking
   */
  const refreshForInput = useCallback((_text: string) => {
    // For now, just trigger a refresh - in future could use text for ranking
    // The text parameter is available for implementations that want to
    // adjust proposal relevance based on current input
    fetchProposals();
  }, [fetchProposals]);

  const currentProposal = proposals[currentIndex] || null;

  return {
    proposals,
    currentIndex,
    currentProposal,
    loading,
    error,
    nextProposal,
    previousProposal,
    dismissProposal,
    shareProposal,
    refresh,
    refreshForInput,
  };
}
