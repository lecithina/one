/**
 * useGlueContentProposals Hook
 *
 * React hook to manage glue.one content proposals — AI-rewritten posts
 * from RSS/YouTube/document sources that users can approve, edit, or dismiss.
 */

import { useState, useEffect, useCallback } from 'react';
import { usePlans } from '@refinio/ui.core';
import type {
  GlueContentProposal,
  GetContentProposalsResponse,
  ApproveContentProposalResponse,
  DismissContentProposalResponse,
} from '@refinio/lama.core/plans/glue-content-proposal-types.js';

export interface UseGlueContentProposalsResult {
  proposals: GlueContentProposal[];
  count: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  approve: (proposalIdHash: string, publishText: string) => Promise<ApproveContentProposalResponse>;
  dismiss: (proposalIdHash: string) => Promise<DismissContentProposalResponse>;
}

export function useGlueContentProposals(isGlueTopic: boolean): UseGlueContentProposalsResult {
  const plans = usePlans();
  const [proposals, setProposals] = useState<GlueContentProposal[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isGlueTopic || !plans.glueContentProposals) return;
    setLoading(true);
    try {
      const result: GetContentProposalsResponse =
        await plans.glueContentProposals.getProposals();
      setProposals(result.proposals);
      setCount(result.count);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load content proposals');
    } finally {
      setLoading(false);
    }
  }, [plans.glueContentProposals, isGlueTopic]);

  // Fetch on mount and when topic changes
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Listen for new proposals via bridge event
  useEffect(() => {
    if (!isGlueTopic) return;
    const handler = () => {
      void refresh();
    };
    // Listen via electronAPI (the event is already wired in lama-bridge.ts)
    const unsub = (window as any).electronAPI?.on?.('glue:contentProposalReady', handler);
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, [isGlueTopic, refresh]);

  const approve = useCallback(
    async (proposalIdHash: string, publishText: string) => {
      if (!plans.glueContentProposals) {
        return { success: false, error: 'Plan not available' } as ApproveContentProposalResponse;
      }
      const result: ApproveContentProposalResponse =
        await plans.glueContentProposals.approve({ proposalIdHash, publishText });
      if (result.success) {
        setProposals((prev) => prev.filter((p) => p.idHash !== proposalIdHash));
        setCount((prev) => Math.max(0, prev - 1));
      }
      return result;
    },
    [plans.glueContentProposals],
  );

  const dismiss = useCallback(
    async (proposalIdHash: string) => {
      if (!plans.glueContentProposals) {
        return { success: false, remainingCount: 0 } as DismissContentProposalResponse;
      }
      const result: DismissContentProposalResponse =
        await plans.glueContentProposals.dismiss({ proposalIdHash });
      if (result.success) {
        setProposals((prev) => prev.filter((p) => p.idHash !== proposalIdHash));
        setCount(result.remainingCount);
      }
      return result;
    },
    [plans.glueContentProposals],
  );

  return { proposals, count, loading, error, refresh, approve, dismiss };
}
