/**
 * Subject Model for ONE.core
 * Represents a distinct discussion topic within a conversation
 * Identified by keyword combination (keywords are the ID property)
 *
 * DIVISION OF RESPONSIBILITY:
 * - ONE.core: Automatically generates SHA256IdHash<Subject> from sorted keywords (via isId: true)
 * - App Logic (this file): Detects semantic collisions and adds differentiating keywords
 *
 * Subjects with identical keywords get same ID hash (ONE.core automatic deduplication)
 */

import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { createKeyword } from './Keyword.js';
import type { Subject } from '../types/Subject.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Keyword } from '../types/Keyword.js';
import { EMBEDDING_MODEL } from '@refinio/meaning.core';
import type { SemanticDimension } from '@refinio/cube.core';

let semanticDimension: SemanticDimension | null = null;

/** Fire-and-forget embedding pipeline (worker-based, set by lama.cube) */
let embeddingPipeline: { submit(text: string, objectHash: string): void; available: boolean } | undefined;

/**
 * Set the SemanticDimension instance for subject embedding
 * Called during initialization
 */
export function setSemanticDimension(dimension: SemanticDimension): void {
  semanticDimension = dimension;
}

/** Set the worker-based EmbeddingPipeline for fire-and-forget embedding */
export function setEmbeddingPipeline(pipeline: { submit(text: string, objectHash: string): void; available: boolean }): void {
  embeddingPipeline = pipeline;
}

/** Get the current EmbeddingPipeline (if available) */
export function getEmbeddingPipeline(): typeof embeddingPipeline {
  return embeddingPipeline;
}

/**
 * @deprecated Use setSemanticDimension instead
 */
export function setMeaningDimension(dimension: any): void {
  semanticDimension = dimension;
}

/**
 * Generate embedding text from description and keywords
 * Combines both for richer semantic representation
 */
function buildEmbeddingText(description: string, keywordTerms: string[]): string {
  return `${description} ${keywordTerms.join(' ')}`;
}

/**
 * Check if two descriptions are semantically aligned (represent the same concept)
 * Simple string similarity for now - could be enhanced with LLM semantic comparison
 */
function descriptionsAlign(desc1: string | undefined, desc2: string | undefined): boolean {
  if (!desc1 || !desc2) return true; // If either is missing, consider aligned (no conflict)

  // Normalize and compare
  const normalized1 = desc1.toLowerCase().trim();
  const normalized2 = desc2.toLowerCase().trim();

  // Exact match
  if (normalized1 === normalized2) return true;

  // Simple similarity: check if one contains the other
  if (normalized1.includes(normalized2) || normalized2.includes(normalized1)) {
    return true;
  }

  // TODO: Could add Levenshtein distance, cosine similarity, or LLM comparison here

  return false;
}

/**
 * Create or update a Subject using semantic versioning
 *
 * APPLICATION LOGIC WORKFLOW (this function):
 * 1. Create candidate Subject in-memory (not stored yet)
 * 2. Calculate ID hash from keywords (ONE.core does this automatically via isId: true)
 * 3. Check if Subject with this keyword combination exists
 * 4. Semantic collision detection (APPLICATION LOGIC):
 *    - If exists and descriptions align → store as new version
 *    - If exists but descriptions diverge → APP ADDS differentiating keyword and retries
 *    - If not exists → store new subject
 *
 * ONE.core's role: Just calculates ID hash from keywords. It does NOT:
 * - Detect semantic collisions
 * - Add differentiating keywords
 * - Compare descriptions
 *
 * That's all APPLICATION LOGIC (implemented in this function).
 *
 * @param topicId - Topic ID
 * @param description - Subject description (LLM-generated)
 * @param keywordTerms - Array of keyword terms (strings) to convert to ID hashes
 * @param additionalKeywords - Optional additional differentiating keywords (app-level logic)
 */
export async function createOrUpdateSubject(
  topicId: string,
  description: string,
  keywordTerms: string[],
  additionalKeywords: SHA256IdHash<Keyword>[] = []
): Promise<{ subject: Subject; hash: string; idHash: SHA256IdHash<Subject>; isNewVersion: boolean }> {
  console.log(`[Subject] createOrUpdateSubject START: topic=${topicId.substring(0, 16)}, keywords=${keywordTerms.join(',')}`);

  // Step 1: Convert keyword terms to ID hashes
  const keywordIdHashes: SHA256IdHash<Keyword>[] = [...additionalKeywords];

  for (const term of keywordTerms) {
    const normalizedTerm = term.toLowerCase().trim();
    console.log(`[Subject] Creating keyword: ${normalizedTerm}`);
    // CRITICAL: Store the Keyword object BEFORE referencing it
    const keywordResult = await createKeyword(normalizedTerm, 1, 0.8, []);
    console.log(`[Subject] Keyword created: ${keywordResult.idHash.substring(0, 16)}`);
    keywordIdHashes.push(keywordResult.idHash);
  }

  // Step 2: Generate embedding
  const useWorkerPipeline = embeddingPipeline?.available === true;
  const embeddingText = buildEmbeddingText(description, keywordTerms);
  let embedding: number[] | undefined;

  if (useWorkerPipeline) {
    // Fire-and-forget: worker generates embedding + indexes in HNSW asynchronously
    console.log(`[Subject] Will use worker pipeline for embedding: "${embeddingText.substring(0, 50)}..."`);
  } else {
    // Blocking fallback: generate embedding synchronously
    console.log(`[Subject] Checking semanticDimension: ${!!semanticDimension}`);
    if (!semanticDimension) {
      throw new Error('[Subject] MeaningDimension required for subject creation');
    }
    console.log(`[Subject] Checking hasEmbeddingProvider: ${semanticDimension.hasEmbeddingProvider()}`);
    if (!semanticDimension.hasEmbeddingProvider()) {
      throw new Error('[Subject] EmbeddingProvider required for subject creation');
    }

    console.log(`[Subject] Generating embedding for: "${embeddingText.substring(0, 50)}..."`);
    embedding = await semanticDimension.generateEmbedding(embeddingText);
    console.log(`[Subject] Embedding generated, length=${embedding?.length || 0}`);
  }

  // Step 3: Create candidate Subject in-memory (embedding may arrive later via worker)
  // NOTE: No metadata fields (timeRanges, createdAt, lastSeenAt, messageCount)
  // These are computed from Stories via SubjectMetadataService
  const candidateSubject: Subject = {
    $type$: 'Subject',
    keywords: keywordIdHashes, // THIS IS THE ID PROPERTY - ONE.core auto-generates hash from this
    description,
    ...(embedding ? { embedding, embeddingModel: EMBEDDING_MODEL } : {}),
    topics: [topicId],    // Array of topic IDs
    memories: []          // Array of Memory IdHashes
  };

  // Step 4: Calculate ID hash from keywords (ONE.core does this automatically)
  const idHash = await calculateIdHashOfObj(candidateSubject);

  // Step 5: Check if Subject with this keyword combination exists
  let existing: Subject | null = null;
  try {
    const result = await getObjectByIdHash(idHash);
    if (result && result.obj) {
      existing = result.obj as Subject;
    }
  } catch (error) {
    // Subject doesn't exist yet, which is fine
  }

  // Step 6: Decision logic
  if (existing) {
    // Subject with these keywords exists - check if descriptions align
    if (descriptionsAlign(existing.description, description)) {
      // ✅ Same concept - store as new version
      console.log(`[Subject] Storing new version of subject with keywords: ${keywordTerms.join(', ')}`);

      // Update with new description, embedding, and add topic if not present
      // NOTE: No metadata updates (timestamps, counts) - computed from Stories
      const updatedSubject: Subject = {
        ...existing,
        description, // Use new description (might be more refined)
        ...(embedding ? { embedding, embeddingModel: EMBEDDING_MODEL } : {}),
        topics: (existing.topics || []).includes(topicId) ? existing.topics : [...(existing.topics || []), topicId]
      };

      const result = await storeVersionedObject(updatedSubject);

      if (useWorkerPipeline) {
        // Fire-and-forget: worker generates embedding + indexes in HNSW
        embeddingPipeline!.submit(embeddingText, result.idHash as any);
        console.log('[Subject] Submitted embedding job for:', description.slice(0, 50));
      } else {
        // Blocking: index embedding in HNSW
        await semanticDimension!.indexEmbedding(result.idHash as any, embedding!, embeddingText);
        console.log('[Subject] Stored and indexed embedding for:', description.slice(0, 50));
      }

      return {
        subject: updatedSubject,
        hash: result.hash,
        idHash: result.idHash,
        isNewVersion: true
      };
    } else {
      // ❌ Different concept - APPLICATION LOGIC adds differentiating keywords
      console.warn(`[Subject] Semantic divergence detected for keywords: ${keywordTerms.join(', ')}`);
      console.warn(`  Existing: "${existing.description}"`);
      console.warn(`  New:      "${description}"`);

      // APPLICATION LOGIC: Identify differentiating keyword from descriptions
      // TODO: Use LLM to extract semantic difference between descriptions
      // For now, simple heuristic: use first word of new description
      const differentiatingTerm = description.split(' ')[0].toLowerCase();
      const differentiatingKeyword = await createKeyword(differentiatingTerm, 1, 0.9, []);

      console.log(`[Subject] APP LOGIC adding differentiating keyword: ${differentiatingTerm}`);

      // Recursive call with additional differentiating keyword
      // ONE.core will recalculate ID hash with the new keyword set
      return await createOrUpdateSubject(
        topicId,
        description,
        keywordTerms,
        [...additionalKeywords, differentiatingKeyword.idHash]
      );
    }
  } else {
    // ✅ New subject - store it
    console.log(`[Subject] Creating new subject with keywords: ${keywordTerms.join(', ')}`);
    const result = await storeVersionedObject(candidateSubject);

    if (useWorkerPipeline) {
      // Fire-and-forget: worker generates embedding + indexes in HNSW
      embeddingPipeline!.submit(embeddingText, result.idHash as any);
      console.log('[Subject] Submitted embedding job for:', description.slice(0, 50));
    } else {
      // Blocking: index embedding in HNSW
      await semanticDimension!.indexEmbedding(result.idHash as any, embedding!, embeddingText);
      console.log('[Subject] Stored and indexed embedding for:', description.slice(0, 50));
    }

    return {
      subject: candidateSubject,
      hash: result.hash,
      idHash: result.idHash,
      isNewVersion: false
    };
  }
}

/**
 * Legacy createSubject - kept for backward compatibility
 * @deprecated Use createOrUpdateSubject instead
 */
export async function createSubject(
  topicId: any,
  keywordCombination: any,
  description: any,
  confidence: any,
  keywordTerms: string[] = []
) {
  console.warn('[Subject] createSubject is deprecated - use createOrUpdateSubject instead');
  return await createOrUpdateSubject(topicId, description, keywordTerms);
}

/**
 * Helper to generate keyword combination string
 */
export function generateKeywordCombination(keywords: any): any {
  return keywords
    .map((k: any) => typeof k === 'string' ? k : k.term)
    .sort()
    .map((k: any) => k.toLowerCase().replace(/\s+/g, '-'))
    .join('+');
}

/**
 * @deprecated Message count is computed from Stories via SubjectMetadataService
 * This function is kept for API compatibility but does nothing.
 */
export async function updateSubjectMessageCount(subjectIdHash: SHA256IdHash<Subject>, _increment = 1): Promise<Subject> {
  // Metadata is no longer stored in Subject - computed from Stories
  // Just return the existing subject unchanged
  const result = await getObjectByIdHash(subjectIdHash);
  if (!result || !result.obj) {
    throw new Error(`Subject not found: ${subjectIdHash}`);
  }
  return result.obj as Subject;
}

/**
 * Check if subject matches given keywords
 */
export function subjectMatchesKeywords(subjectData: any, keywords = []): any {
  const normalizedKeywords: any[] = keywords.map(k => (k as any).toLowerCase());
  const keywordCombination = subjectData.keywordCombination.toLowerCase();

  return normalizedKeywords.every(k => keywordCombination.includes(k));
}

/**
 * Check if subject is significant enough to keep
 * A subject is significant if it has been referenced multiple times
 *
 * @deprecated Use SubjectMetadataService.getMetadata() and check messageCount
 * This synchronous version only works with legacy subjects that have embedded metadata.
 * For new subjects, use the async version with SubjectMetadataService.
 */
export function isSubjectSignificant(subject: Subject, minMessageCount = 2): boolean {
  // Legacy: check embedded messageCount if present
  if (typeof subject.messageCount === 'number') {
    return subject.messageCount >= minMessageCount;
  }
  // New subjects without embedded metadata: assume significant (compute separately)
  return true;
}