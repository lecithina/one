/**
 * TopicKeywordDimension - In-memory index for O(1) keyword lookups by topicId
 *
 * Maintains an index mapping topicId -> Keyword[] for fast keyword retrieval.
 * Implements SerializableDimension for persistence via DimensionStateManager.
 *
 * This replaces the slow O(n) channel iteration path that was causing 6-10 second
 * delays when opening chats.
 */

import type { SerializableDimension } from '@refinio/cube.core';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Keyword } from '../one-ai/types/Keyword.js';

/**
 * Indexed keyword entry with metadata for deduplication
 */
export interface IndexedKeyword {
    /** Keyword ID hash (for deduplication - same term = same idHash) */
    idHash: SHA256IdHash<Keyword>;
    /** The keyword object */
    keyword: Keyword;
    /** When this keyword was indexed */
    indexedAt: number;
}

/**
 * Serialized format for persistence
 */
interface SerializedState {
    /** Map of topicId -> array of indexed keywords */
    topics: Array<[string, IndexedKeyword[]]>;
    /** Version for future migrations */
    version: number;
}

/**
 * TopicKeywordDimension - O(1) keyword lookups by topic
 *
 * Primary index: topicId -> keywordIdHash -> IndexedKeyword
 * This enables:
 * - O(1) lookup of all keywords for a topic
 * - O(1) check if a keyword exists in a topic
 * - Deduplication by idHash (latest version wins)
 */
export class TopicKeywordDimension implements SerializableDimension {
    readonly dimensionName = 'topicKeyword';

    // Primary index: topicId -> Map<keywordIdHash, IndexedKeyword>
    private topicIndex = new Map<string, Map<string, IndexedKeyword>>();

    // Reverse index: keywordIdHash -> Set<topicId> (for keyword removal across topics)
    private keywordToTopics = new Map<string, Set<string>>();

    // Callback for triggering persistence (throttled by caller)
    private onIndexedCallback: (() => void) | null = null;

    /**
     * Set callback to be invoked when keywords are indexed
     * Used by AnalysisModule to trigger throttled persistence
     */
    setOnIndexedCallback(callback: () => void): void {
        this.onIndexedCallback = callback;
    }

    /**
     * Index a keyword for a topic
     *
     * @param topicId - Topic ID (may include ":name" suffix, will be normalized)
     * @param keyword - The Keyword object to index
     * @param idHash - The keyword's ID hash (for deduplication)
     */
    indexKeyword(topicId: string, keyword: Keyword, idHash: SHA256IdHash<Keyword>): void {
        // Normalize topicId (strip ":name" suffix if present)
        const normalizedTopicId = this.normalizeTopicId(topicId);

        // Ensure topic map exists
        if (!this.topicIndex.has(normalizedTopicId)) {
            this.topicIndex.set(normalizedTopicId, new Map());
        }

        const topicKeywords = this.topicIndex.get(normalizedTopicId)!;

        // Index by idHash - replaces existing entry if same keyword (latest version wins)
        topicKeywords.set(idHash, {
            idHash,
            keyword,
            indexedAt: Date.now()
        });

        // Update reverse index
        if (!this.keywordToTopics.has(idHash)) {
            this.keywordToTopics.set(idHash, new Set());
        }
        this.keywordToTopics.get(idHash)!.add(normalizedTopicId);

        // Trigger persistence callback
        if (this.onIndexedCallback) {
            this.onIndexedCallback();
        }
    }

    /**
     * Get all keywords for a topic - O(1)
     *
     * @param topicId - Topic ID to get keywords for
     * @returns Array of Keyword objects
     */
    getKeywordsForTopic(topicId: string): Keyword[] {
        const normalizedTopicId = this.normalizeTopicId(topicId);
        const topicKeywords = this.topicIndex.get(normalizedTopicId);

        if (!topicKeywords) {
            return [];
        }

        // Return keyword objects from indexed entries
        return Array.from(topicKeywords.values()).map(entry => entry.keyword);
    }

    /**
     * Check if a topic has any indexed keywords
     */
    hasKeywordsForTopic(topicId: string): boolean {
        const normalizedTopicId = this.normalizeTopicId(topicId);
        const topicKeywords = this.topicIndex.get(normalizedTopicId);
        return topicKeywords !== undefined && topicKeywords.size > 0;
    }

    /**
     * Get keyword count for a topic
     */
    getKeywordCountForTopic(topicId: string): number {
        const normalizedTopicId = this.normalizeTopicId(topicId);
        return this.topicIndex.get(normalizedTopicId)?.size ?? 0;
    }

    /**
     * Remove a keyword from a topic
     *
     * @param topicId - Topic ID to remove keyword from
     * @param idHash - Keyword ID hash to remove
     */
    removeKeyword(topicId: string, idHash: SHA256IdHash<Keyword>): void {
        const normalizedTopicId = this.normalizeTopicId(topicId);
        const topicKeywords = this.topicIndex.get(normalizedTopicId);

        if (topicKeywords) {
            topicKeywords.delete(idHash);

            // Clean up empty topic entries
            if (topicKeywords.size === 0) {
                this.topicIndex.delete(normalizedTopicId);
            }
        }

        // Update reverse index
        const topics = this.keywordToTopics.get(idHash);
        if (topics) {
            topics.delete(normalizedTopicId);
            if (topics.size === 0) {
                this.keywordToTopics.delete(idHash);
            }
        }

        // Trigger persistence callback
        if (this.onIndexedCallback) {
            this.onIndexedCallback();
        }
    }

    /**
     * Remove a keyword from all topics
     */
    removeKeywordFromAllTopics(idHash: SHA256IdHash<Keyword>): void {
        const topics = this.keywordToTopics.get(idHash);
        if (!topics) return;

        // Use Array.from for ES compatibility
        for (const topicId of Array.from(topics)) {
            const topicKeywords = this.topicIndex.get(topicId);
            if (topicKeywords) {
                topicKeywords.delete(idHash);
                if (topicKeywords.size === 0) {
                    this.topicIndex.delete(topicId);
                }
            }
        }

        this.keywordToTopics.delete(idHash);

        // Trigger persistence callback
        if (this.onIndexedCallback) {
            this.onIndexedCallback();
        }
    }

    /**
     * Get all topic IDs that have indexed keywords
     */
    getTopicsWithKeywords(): string[] {
        return Array.from(this.topicIndex.keys());
    }

    /**
     * Clear all indexed keywords for a topic
     */
    clearTopic(topicId: string): void {
        const normalizedTopicId = this.normalizeTopicId(topicId);
        const topicKeywords = this.topicIndex.get(normalizedTopicId);

        if (topicKeywords) {
            // Update reverse index - use Array.from for ES compatibility
            for (const idHash of Array.from(topicKeywords.keys())) {
                const topics = this.keywordToTopics.get(idHash);
                if (topics) {
                    topics.delete(normalizedTopicId);
                    if (topics.size === 0) {
                        this.keywordToTopics.delete(idHash);
                    }
                }
            }

            this.topicIndex.delete(normalizedTopicId);
        }

        // Trigger persistence callback
        if (this.onIndexedCallback) {
            this.onIndexedCallback();
        }
    }

    /**
     * Clear all indices
     */
    clear(): void {
        this.topicIndex.clear();
        this.keywordToTopics.clear();
    }

    /**
     * Get statistics about the index
     */
    getStats(): {
        totalTopics: number;
        totalKeywords: number;
        uniqueKeywords: number;
    } {
        let totalKeywords = 0;
        // Use Array.from for ES compatibility
        for (const topicKeywords of Array.from(this.topicIndex.values())) {
            totalKeywords += topicKeywords.size;
        }

        return {
            totalTopics: this.topicIndex.size,
            totalKeywords,
            uniqueKeywords: this.keywordToTopics.size
        };
    }

    // =========================================================================
    // SerializableDimension implementation
    // =========================================================================

    /**
     * Serialize the entire index state to JSON
     */
    serialize(): string {
        const topics: Array<[string, IndexedKeyword[]]> = [];

        // Use Array.from for ES compatibility
        for (const [topicId, keywordsMap] of Array.from(this.topicIndex.entries())) {
            const keywords = Array.from(keywordsMap.values());
            topics.push([topicId, keywords]);
        }

        const state: SerializedState = {
            topics,
            version: 1
        };

        return JSON.stringify(state);
    }

    /**
     * Restore index state from JSON
     */
    deserialize(state: string): void {
        // Clear existing state
        this.clear();

        // Parse state
        const parsed: SerializedState = JSON.parse(state);

        // Rebuild indices
        for (const [topicId, keywords] of parsed.topics) {
            const topicKeywords = new Map<string, IndexedKeyword>();

            for (const indexed of keywords) {
                topicKeywords.set(indexed.idHash, indexed);

                // Rebuild reverse index
                if (!this.keywordToTopics.has(indexed.idHash)) {
                    this.keywordToTopics.set(indexed.idHash, new Set());
                }
                this.keywordToTopics.get(indexed.idHash)!.add(topicId);
            }

            this.topicIndex.set(topicId, topicKeywords);
        }

        console.log(`[TopicKeywordDimension] Deserialized ${parsed.topics.length} topics with ${this.keywordToTopics.size} unique keywords`);
    }

    /**
     * Get current entry count (total keywords across all topics)
     */
    getEntryCount(): number {
        let count = 0;
        // Use Array.from for ES compatibility
        for (const topicKeywords of Array.from(this.topicIndex.values())) {
            count += topicKeywords.size;
        }
        return count;
    }

    // =========================================================================
    // Private helpers
    // =========================================================================

    /**
     * Normalize topicId by stripping ":name" suffix
     * e.g., "abc123...def:LAMA" -> "abc123...def"
     */
    private normalizeTopicId(topicId: string): string {
        if (typeof topicId === 'string' && topicId.includes(':')) {
            return topicId.split(':')[0];
        }
        return topicId;
    }
}
