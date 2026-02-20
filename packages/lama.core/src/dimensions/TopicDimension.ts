// packages/lama.core/dimensions/TopicDimension.ts

import type { SerializableDimension } from '@refinio/cube.core';

/**
 * Lightweight topic entry stored in the dimension index.
 * Replaces the need to load full Topic objects from storage for lookups.
 */
export interface TopicEntry {
    topicIdHash: string;        // SHA256IdHash<Topic> as string
    channelIdHash: string;      // SHA256IdHash<ChannelInfo> as string (stable identity)
    channelVersionHash: string; // SHA256Hash<ChannelInfo> as string (version-specific, from topic.channel)
    participantsHash: string;   // SHA256Hash<HashGroup<Person>> — shared across sibling channels
    name: string;               // originalName
    displayName: string;        // mutable display name
    sortName: string;           // lowercased for sorting
    participantIds: string[];   // SHA256IdHash<Person>[] as strings
    lastActivity: number;       // timestamp, updated on each message
    source?: string;            // conversation source: 'hi' | 'lama' | 'glue' | 'molt' | 'whatsapp' | undefined
}

interface SerializedState {
    topics: Array<[string, TopicEntry]>;  // topicIdHash -> TopicEntry
    channels: Array<[string, string]>;    // channelIdHash -> topicIdHash (primary + siblings)
    version: number;
}

/**
 * TopicDimension - O(1) topic lookups by id, channel, or name
 *
 * Primary index:   topicIdHash -> TopicEntry
 * Secondary index: channelIdHash -> topicIdHash
 * Secondary index: name (lowercased) -> topicIdHash
 *
 * Replaces: topics.all().find() and queryByOriginalName() patterns
 */
export class TopicDimension implements SerializableDimension {
    readonly dimensionName = 'topic';

    // Primary index: topicIdHash -> TopicEntry
    private byTopicId = new Map<string, TopicEntry>();

    // Secondary index: channelIdHash -> topicIdHash
    private byChannelId = new Map<string, string>();

    // Secondary index: name (lowercased) -> topicIdHash
    // Note: names may not be unique, stores first match (sufficient for queryByOriginalName pattern)
    private byName = new Map<string, string>();

    // Waiters: channelIdHash → resolve functions waiting for that channel to be indexed
    private channelWaiters = new Map<string, Array<(entry: TopicEntry) => void>>();

    // Persistence callback
    private onIndexedCallback: (() => void) | null = null;

    setOnIndexedCallback(callback: () => void): void {
        this.onIndexedCallback = callback;
    }

    /**
     * Index or update a topic
     */
    index(
        topicIdHash: string,
        channelIdHash: string,
        channelVersionHash: string,
        name: string,
        displayName: string,
        participantIds: string[],
        source: string | undefined,
        participantsHash: string
    ): void {
        // Preserve existing lastActivity if entry already exists
        const existing = this.byTopicId.get(topicIdHash);
        const lastActivity = existing?.lastActivity ?? Date.now();

        const entry: TopicEntry = {
            topicIdHash,
            channelIdHash,
            channelVersionHash,
            participantsHash,
            name,
            displayName,
            sortName: (displayName || name || '').toLowerCase(),
            participantIds,
            lastActivity,
            source
        };

        this.byTopicId.set(topicIdHash, entry);
        this.byChannelId.set(channelIdHash, topicIdHash);

        // Index by both originalName and displayName
        if (name) {
            this.byName.set(name.toLowerCase(), topicIdHash);
        }
        if (displayName && displayName !== name) {
            this.byName.set(displayName.toLowerCase(), topicIdHash);
        }

        // Resolve any waiters for this channel
        const waiters = this.channelWaiters.get(channelIdHash);
        if (waiters) {
            this.channelWaiters.delete(channelIdHash);
            for (const resolve of waiters) {
                resolve(entry);
            }
        }

        this.onIndexedCallback?.();
    }

    /**
     * Update lastActivity timestamp for a topic (called on new messages)
     */
    touchActivity(topicIdHash: string, timestamp: number): void {
        const entry = this.byTopicId.get(topicIdHash);
        if (entry) {
            entry.lastActivity = timestamp;
            this.onIndexedCallback?.();
        }
    }

    /**
     * Update display name (e.g., when WhatsApp contact names are learned)
     */
    updateDisplayName(topicIdHash: string, displayName: string): void {
        const entry = this.byTopicId.get(topicIdHash);
        if (entry) {
            entry.displayName = displayName;
            entry.sortName = (displayName || entry.name || '').toLowerCase();
            if (displayName) {
                this.byName.set(displayName.toLowerCase(), topicIdHash);
            }
            this.onIndexedCallback?.();
        }
    }

    /**
     * Register an additional channel → topic mapping (for sibling channels).
     * Each topic participant owns a separate ChannelInfo; this ensures
     * onUpdated events from ANY sibling channel resolve to the correct topic.
     */
    registerChannel(channelIdHash: string, topicIdHash: string): void {
        this.byChannelId.set(channelIdHash, topicIdHash);

        // Resolve any waiters — the entry may already exist if the primary channel was indexed
        const entry = this.byTopicId.get(topicIdHash);
        if (entry) {
            const waiters = this.channelWaiters.get(channelIdHash);
            if (waiters) {
                this.channelWaiters.delete(channelIdHash);
                for (const resolve of waiters) {
                    resolve(entry);
                }
            }
        }
    }

    /**
     * Get topic by Topic idHash - O(1)
     */
    getByTopicId(topicIdHash: string): TopicEntry | undefined {
        return this.byTopicId.get(topicIdHash);
    }

    /**
     * Check if a channel is registered (belongs to a topic).
     * True even before index() completes — set by registerChannel().
     */
    hasChannel(channelIdHash: string): boolean {
        return this.byChannelId.has(channelIdHash);
    }

    /**
     * Get topic by ChannelInfo idHash - O(1)
     */
    getByChannel(channelIdHash: string): TopicEntry | undefined {
        const topicId = this.byChannelId.get(channelIdHash);
        return topicId ? this.byTopicId.get(topicId) : undefined;
    }

    /**
     * Get topic by ChannelInfo idHash, waiting if it hasn't been indexed yet.
     * Resolves immediately if already indexed; otherwise waits for index() or
     * registerChannel() to provide the entry.
     */
    waitForChannel(channelIdHash: string): Promise<TopicEntry> {
        const existing = this.getByChannel(channelIdHash);
        if (existing) {
            return Promise.resolve(existing);
        }
        return new Promise<TopicEntry>(resolve => {
            let waiters = this.channelWaiters.get(channelIdHash);
            if (!waiters) {
                waiters = [];
                this.channelWaiters.set(channelIdHash, waiters);
            }
            waiters.push(resolve);
        });
    }

    /**
     * Get topic by name (case-insensitive) - O(1)
     * Replaces: topics.queryByOriginalName('Hi'), queryByOriginalName('LAMA'), etc.
     */
    getByName(name: string): TopicEntry | undefined {
        const topicId = this.byName.get(name.toLowerCase());
        return topicId ? this.byTopicId.get(topicId) : undefined;
    }

    /**
     * Get all topics sorted by last activity (most recent first) - LRU conversation list
     */
    allByLastActivity(): TopicEntry[] {
        return Array.from(this.byTopicId.values())
            .sort((a, b) => b.lastActivity - a.lastActivity);
    }

    /**
     * Get all topics sorted alphabetically
     */
    allAlphabetical(): TopicEntry[] {
        return Array.from(this.byTopicId.values())
            .sort((a, b) => a.sortName.localeCompare(b.sortName));
    }

    /**
     * Get all topics (unsorted)
     */
    all(): TopicEntry[] {
        return Array.from(this.byTopicId.values());
    }

    /**
     * Get all topic idHashes
     */
    allTopicIds(): string[] {
        return Array.from(this.byTopicId.keys());
    }

    /**
     * Check if a topic is indexed
     */
    has(topicIdHash: string): boolean {
        return this.byTopicId.has(topicIdHash);
    }

    /**
     * Remove a topic
     */
    remove(topicIdHash: string): void {
        const entry = this.byTopicId.get(topicIdHash);
        if (entry) {
            this.byChannelId.delete(entry.channelIdHash);
            // Remove name entries pointing to this topic
            // Use Array.from for ES compatibility (safe deletion during iteration)
            for (const [name, id] of Array.from(this.byName.entries())) {
                if (id === topicIdHash) {
                    this.byName.delete(name);
                }
            }
            this.byTopicId.delete(topicIdHash);
            this.onIndexedCallback?.();
        }
    }

    /**
     * Clear all indices
     */
    clear(): void {
        this.byTopicId.clear();
        this.byChannelId.clear();
        this.byName.clear();
        this.channelWaiters.clear();
    }

    // =========================================================================
    // SerializableDimension implementation
    // =========================================================================

    private static readonly CURRENT_VERSION = 4;

    serialize(): string {
        const topics: Array<[string, TopicEntry]> = Array.from(this.byTopicId.entries());
        const channels: Array<[string, string]> = Array.from(this.byChannelId.entries());
        const state: SerializedState = { topics, channels, version: TopicDimension.CURRENT_VERSION };
        return JSON.stringify(state);
    }

    deserialize(state: string): void {
        this.clear();
        const parsed: SerializedState = JSON.parse(state);

        if (parsed.version < TopicDimension.CURRENT_VERSION) {
            throw new Error(`TopicDimension: persisted version ${parsed.version} < ${TopicDimension.CURRENT_VERSION}, re-bootstrap required`);
        }

        for (const [topicIdHash, entry] of parsed.topics) {
            this.byTopicId.set(topicIdHash, entry);
            if (entry.name) {
                this.byName.set(entry.name.toLowerCase(), topicIdHash);
            }
            if (entry.displayName && entry.displayName !== entry.name) {
                this.byName.set(entry.displayName.toLowerCase(), topicIdHash);
            }
        }

        for (const [channelIdHash, topicIdHash] of parsed.channels!) {
            this.byChannelId.set(channelIdHash, topicIdHash);
        }

        console.log(`[TopicDimension] Deserialized ${this.byTopicId.size} topics, ${this.byChannelId.size} channels (v${parsed.version})`);
    }

    getEntryCount(): number {
        return this.byTopicId.size;
    }
}
