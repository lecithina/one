/**
 * Keyword utilities for memory.core
 *
 * These functions are copied from lama.core to avoid circular dependency.
 * memory.core needs to create keywords, but lama.core depends on memory.core.
 */

import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';

/**
 * Create a Keyword object using ONE.core versioned storage
 */
export async function createKeyword(
  term: string,
  frequency: number = 1,
  score?: number,
  subjects: string[] = []
) {
  const now = Date.now();
  const keyword = {
    $type$: 'Keyword' as const,
    term: term.toLowerCase().trim(),
    frequency,
    subjects,
    score,
    createdAt: now,
    lastSeen: now
  };

  return await storeVersionedObject(keyword as any);
}

/**
 * Convert array of keyword strings to SHA256IdHash<Keyword>[]
 * Creates and stores each keyword, returning their ID hashes
 */
export async function keywordsToHashes(keywords: string[]): Promise<any[]> {
  const hashes = [];

  for (const keyword of keywords) {
    if (!keyword || keyword.trim() === '') continue;

    const result = await createKeyword(keyword);
    hashes.push(result.idHash);
  }

  return hashes;
}
