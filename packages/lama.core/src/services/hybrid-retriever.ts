/**
 * Hybrid Retriever
 * RRF merge of embedding + tree results, provenance re-ranking
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { SubjectMatch, HybridResult, ProvenanceFactor, NavigableNode } from '../types/knowledge-navigator-types.js';

const RRF_K = 60; // Standard RRF constant
const DEFAULT_TREE_BOOST = 1.5;
const DEFAULT_PROVENANCE_HALF_LIFE_DAYS = 30;

interface RankedResult {
  subjectIdHash: SHA256IdHash<any>;
  rrfScore: number;
  provenanceScore: number;
  finalScore: number;
  embeddingRank: number | null;
  treeRank: number | null;
  source: 'tree' | 'embedding' | 'both';
}

// ─── RRF Merge (T012) ───────────────────────────────────────────────────────

export function mergeResults(
  embeddingResults: Array<{ subjectIdHash: SHA256IdHash<any>; similarity: number }>,
  treeResults: SubjectMatch[],
  treeBoostFactor: number = DEFAULT_TREE_BOOST
): HybridResult {
  const scoreMap = new Map<string, RankedResult>();

  // Process embedding results
  for (let i = 0; i < embeddingResults.length; i++) {
    const id = embeddingResults[i].subjectIdHash as string;
    const rrfContribution = 1 / (RRF_K + i + 1);

    if (!scoreMap.has(id)) {
      scoreMap.set(id, {
        subjectIdHash: embeddingResults[i].subjectIdHash,
        rrfScore: 0,
        provenanceScore: 1.0,
        finalScore: 0,
        embeddingRank: null,
        treeRank: null,
        source: 'embedding',
      });
    }

    const entry = scoreMap.get(id)!;
    entry.rrfScore += rrfContribution;
    entry.embeddingRank = i + 1;
  }

  // Process tree results with boost
  for (let i = 0; i < treeResults.length; i++) {
    const id = treeResults[i].subjectIdHash as string;
    const rrfContribution = (1 / (RRF_K + i + 1)) * treeBoostFactor;

    if (!scoreMap.has(id)) {
      scoreMap.set(id, {
        subjectIdHash: treeResults[i].subjectIdHash,
        rrfScore: 0,
        provenanceScore: 1.0,
        finalScore: 0,
        embeddingRank: null,
        treeRank: null,
        source: 'tree',
      });
    }

    const entry = scoreMap.get(id)!;
    entry.rrfScore += rrfContribution;
    entry.treeRank = i + 1;

    // Mark as 'both' if found by both paths
    if (entry.embeddingRank !== null) {
      entry.source = 'both';
    }
  }

  // Set finalScore = rrfScore initially (provenance applied later)
  for (const entry of scoreMap.values()) {
    entry.finalScore = entry.rrfScore;
  }

  // Sort by rrfScore descending
  const results = Array.from(scoreMap.values()).sort((a, b) => b.rrfScore - a.rrfScore);

  // Compute stats
  let overlapCount = 0;
  const embeddingIds = new Set(embeddingResults.map(r => r.subjectIdHash as string));
  const treeIds = new Set(treeResults.map(r => r.subjectIdHash as string));
  for (const id of embeddingIds) {
    if (treeIds.has(id)) overlapCount++;
  }

  return {
    results,
    stats: {
      embeddingCount: embeddingResults.length,
      treeCount: treeResults.length,
      overlapCount,
      totalUnique: scoreMap.size,
    },
  };
}

// ─── Provenance Factor Computation (T020) ────────────────────────────────────

export function computeProvenance(
  results: RankedResult[],
  nodeMap: Map<SHA256IdHash<any>, NavigableNode>,
  knowledgeAssembly?: any,
  halfLifeDays: number = DEFAULT_PROVENANCE_HALF_LIFE_DAYS
): Map<string, ProvenanceFactor> {
  const factors = new Map<string, ProvenanceFactor>();
  const now = Date.now();
  const halfLifeMs = halfLifeDays * 24 * 60 * 60 * 1000;

  for (const result of results) {
    const id = result.subjectIdHash as string;
    const node = nodeMap.get(result.subjectIdHash);

    // Recency decay: exponential decay from lastMentioned
    let recencyDecay = 1.0;
    if (node?.lastMentioned) {
      const ageMs = now - node.lastMentioned.getTime();
      recencyDecay = Math.exp(-0.693 * ageMs / halfLifeMs); // ln(2) ≈ 0.693
    }

    // Confidence: average assembly step confidence
    let confidence = node?.assemblyConfidence ?? 1.0;

    // Evidence weight: log-normalized count of evidence items
    let evidenceWeight = 1.0;
    if (knowledgeAssembly?.assemblySteps) {
      const stepsForSubject = knowledgeAssembly.assemblySteps.filter(
        (step: any) => (step.targetId as string) === id
      );
      if (stepsForSubject.length > 0) {
        // Sum evidence weights
        let totalEvidence = 0;
        for (const step of stepsForSubject) {
          totalEvidence += (step.evidence?.length || 0);
        }
        evidenceWeight = 1.0 + Math.log1p(totalEvidence); // log(1 + count) for normalization
      }
    }

    const combined = recencyDecay * confidence * evidenceWeight;

    factors.set(id, {
      recencyDecay,
      confidence,
      evidenceWeight,
      combined,
    });
  }

  return factors;
}

// ─── Provenance Re-ranking (T021) ────────────────────────────────────────────

export function reRankByProvenance(
  results: RankedResult[],
  provenanceFactors: Map<string, ProvenanceFactor>
): RankedResult[] {
  const reRanked = results.map(result => {
    const id = result.subjectIdHash as string;
    const factor = provenanceFactors.get(id);
    const provenanceScore = factor?.combined ?? 1.0;

    return {
      ...result,
      provenanceScore,
      finalScore: result.rrfScore * provenanceScore,
    };
  });

  // Sort by finalScore descending
  return reRanked.sort((a, b) => b.finalScore - a.finalScore);
}
