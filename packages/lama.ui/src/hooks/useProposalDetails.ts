/**
 * useProposalDetails Hook
 * Fetches detailed content for a proposal on demand (when expanded)
 *
 * Platform-agnostic: Uses usePlans() to access ProposalsPlan directly.
 */

import { useState, useCallback } from 'react';
import { usePlans } from '@refinio/ui.core';
import type { ProposalDetails } from '../types/proposals';

interface UseProposalDetailsResult {
  details: ProposalDetails | null;
  loading: boolean;
  error: string | null;
  fetchDetails: (pastSubjectIdHash: string, topicId: string) => Promise<void>;
  clearDetails: () => void;
}

export function useProposalDetails(): UseProposalDetailsResult {
  const { proposals } = usePlans();
  const [details, setDetails] = useState<ProposalDetails | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDetails = useCallback(async (pastSubjectIdHash: string, topicId: string) => {
    setLoading(true);
    setError(null);

    try {
      console.log('[useProposalDetails] Fetching details for:', pastSubjectIdHash);

      if (!proposals?.getDetails) {
        throw new Error('Proposals plan not available');
      }

      const response = await proposals.getDetails({
        pastSubjectIdHash: pastSubjectIdHash as any,
        topicId
      });

      if (response.success) {
        setDetails(response.details);
      } else {
        setError('Failed to fetch proposal details');
      }
    } catch (err: any) {
      console.error('[useProposalDetails] Error:', err);
      setError(err.message || 'Failed to fetch details');
      setDetails(null);
    } finally {
      setLoading(false);
    }
  }, [proposals]);

  const clearDetails = useCallback(() => {
    setDetails(null);
    setError(null);
  }, []);

  return {
    details,
    loading,
    error,
    fetchDetails,
    clearDetails,
  };
}
