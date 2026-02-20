// packages/lama.core/dimensions/MessageDimension.ts

import type { SerializableDimension } from '@refinio/cube.core';

/**
 * A single indexed message entry — lightweight metadata only (no content).
 * Content is loaded on-demand via getObject(dataHash).
 */
export interface MessageEntry {
    entryHash: string;      // SHA256Hash of LinkedListEntry (unique per channel entry)
    dataHash: string;       // SHA256Hash of ChatMessage content (for loading)
    timestamp: number;      // creationTime (ms since epoch)
    authorId: string;       // SHA256IdHash<Person> as string
}

interface SerializedState {
    // topicIdHash → MessageEntry[] (sorted ascending by timestamp)
    topics: Array<[string, MessageEntry[]]>;
    version: number;
}

/**
 * MessageDimension — per-topic in-memory sorted message index
 *
 * Primary: topicIdHash → sorted MessageEntry[] (ascending by timestamp)
 *
 * Sorted array with binary search gives O(log n) for range queries.
 * Replaces topicRoom.retrieveAllMessages() which loads all message content.
 */
export class MessageDimension implements SerializableDimension {
    readonly dimensionName = 'message';

    // Primary: topicIdHash → sorted MessageEntry[] (ascending by timestamp)
    private byTopic = new Map<string, MessageEntry[]>();

    // Persistence callback (throttled by caller)
    private onIndexedCallback: (() => void) | null = null;

    setOnIndexedCallback(callback: () => void): void {
        this.onIndexedCallback = callback;
    }

    /**
     * Index a message. Maintains sorted order (ascending by timestamp).
     *
     * entryHash is the LinkedListEntry hash — unique per channel entry.
     * dataHash is the ChatMessage content hash — used for loading, NOT for identity.
     *
     * No dedup: bootstrap and incremental paths don't overlap (events subscribed
     * after bootstrap completes), so the same entry is never indexed twice.
     */
    index(topicIdHash: string, entryHash: string, dataHash: string, timestamp: number, authorId: string): void {
        let entries = this.byTopic.get(topicIdHash);
        if (!entries) {
            entries = [];
            this.byTopic.set(topicIdHash, entries);
        }

        const insertIdx = this.binarySearchInsertPoint(entries, timestamp);
        entries.splice(insertIdx, 0, { entryHash, dataHash, timestamp, authorId });

        this.onIndexedCallback?.();
    }

    /**
     * Get most recent N messages for a topic (for initial load).
     * Returns entries in ascending order (oldest first in array).
     */
    getRecent(topicIdHash: string, count: number): MessageEntry[] {
        const entries = this.byTopic.get(topicIdHash);
        if (!entries || entries.length === 0) return [];

        const start = Math.max(0, entries.length - count);
        return entries.slice(start);
    }

    /**
     * Get N messages before a timestamp (for scroll-up / load-more).
     * Returns entries in ascending order (oldest first).
     */
    getBefore(topicIdHash: string, before: number, count: number): MessageEntry[] {
        const entries = this.byTopic.get(topicIdHash);
        if (!entries || entries.length === 0) return [];

        // Find the index of the first entry >= before
        const endIdx = this.binarySearchInsertPoint(entries, before);
        const startIdx = Math.max(0, endIdx - count);
        return entries.slice(startIdx, endIdx);
    }

    /**
     * Get messages in time range [start, end].
     */
    getRange(topicIdHash: string, start: number, end: number): MessageEntry[] {
        const entries = this.byTopic.get(topicIdHash);
        if (!entries || entries.length === 0) return [];

        const startIdx = this.binarySearchInsertPoint(entries, start);
        // Find first entry > end
        let endIdx = startIdx;
        while (endIdx < entries.length && entries[endIdx].timestamp <= end) {
            endIdx++;
        }
        return entries.slice(startIdx, endIdx);
    }

    /**
     * Get total message count for a topic.
     */
    getCount(topicIdHash: string): number {
        return this.byTopic.get(topicIdHash)?.length ?? 0;
    }

    /**
     * Check if a topic has any indexed messages.
     */
    has(topicIdHash: string): boolean {
        const entries = this.byTopic.get(topicIdHash);
        return !!entries && entries.length > 0;
    }

    /**
     * Get all indexed topic IDs.
     */
    allTopicIds(): string[] {
        return Array.from(this.byTopic.keys());
    }

    /**
     * Clear all indices.
     */
    clear(): void {
        this.byTopic.clear();
    }

    // =========================================================================
    // Binary search helper
    // =========================================================================

    /**
     * Find the insertion point for a given timestamp (first index where
     * entries[i].timestamp >= timestamp). Standard lower-bound binary search.
     */
    private binarySearchInsertPoint(entries: MessageEntry[], timestamp: number): number {
        let lo = 0;
        let hi = entries.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (entries[mid].timestamp < timestamp) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        return lo;
    }

    // =========================================================================
    // SerializableDimension implementation
    // =========================================================================

    serialize(): string {
        const topics: Array<[string, MessageEntry[]]> = Array.from(this.byTopic.entries());
        const state: SerializedState = { topics, version: 3 };
        return JSON.stringify(state);
    }

    deserialize(state: string): void {
        this.clear();
        const parsed: SerializedState = JSON.parse(state);

        // v1: broken authorId. v2: used dataHash as id (not unique for identical content).
        // v3: added entryHash (unique per channel entry).
        if (parsed.version < 3) {
            console.log(`[MessageDimension] Discarding v${parsed.version} state (missing entryHash) — will re-bootstrap`);
            return;
        }

        for (const [topicIdHash, entries] of parsed.topics) {
            this.byTopic.set(topicIdHash, entries);
        }

        const totalMessages = Array.from(this.byTopic.values()).reduce((sum, arr) => sum + arr.length, 0);
        console.log(`[MessageDimension] Deserialized ${totalMessages} messages across ${this.byTopic.size} topics`);
    }

    getEntryCount(): number {
        let count = 0;
        for (const entries of this.byTopic.values()) {
            count += entries.length;
        }
        return count;
    }
}
