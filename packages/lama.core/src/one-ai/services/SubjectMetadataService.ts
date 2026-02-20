/**
 * SubjectMetadataService - Computes Subject metadata from Story provenance
 *
 * Subject is pure data (keywords + description). Metadata like timestamps
 * and counts are DERIVED from Story objects linked via SubjectDescription.
 *
 * This is the correct architecture for a content-addressed database:
 * - Subject identity = keywords (immutable)
 * - Metadata = computed from Stories (changes don't create new Subject versions)
 */

import { getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getAllIdObjectEntries } from '@refinio/one.core-exp/lib/reverse-map-query.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Subject } from '../types/Subject.js';
import type { Story } from '@refinio/assembly.core';

/**
 * Computed metadata for a Subject (derived from Stories)
 */
export interface SubjectMetadata {
    /** Number of messages referencing this subject */
    messageCount: number;
    /** Timestamp when subject was first referenced */
    createdAt: number;
    /** Timestamp when subject was last referenced */
    lastSeenAt: number;
    /** Time ranges when subject was discussed (for UI scrolling) */
    timeRanges: Array<{ start: number; end: number }>;
}

/** Time gap to consider stories as part of same range (5 minutes) */
const TIME_RANGE_GAP_MS = 5 * 60 * 1000;

/**
 * SubjectMetadataService - Computes metadata from Story provenance
 *
 * Data flow:
 *   Subject ← SubjectDescription ← Story[] ← timestamps
 *
 * Metadata is computed on-demand, not stored in Subject.
 */
export class SubjectMetadataService {
    /**
     * Get metadata for a Subject by aggregating all linked Stories
     *
     * @param subjectIdHash - The Subject to get metadata for
     * @param topicId - Optional: limit to specific topic. If undefined, aggregates all topics.
     */
    async getMetadata(subjectIdHash: SHA256IdHash<Subject>, topicId?: string): Promise<SubjectMetadata> {
        const stories = await this.getStoriesForSubject(subjectIdHash, topicId);
        return this.computeMetadataFromStories(stories);
    }

    /**
     * Get all Stories linked to a Subject via SubjectDescription
     */
    async getStoriesForSubject(subjectIdHash: SHA256IdHash<Subject>, topicId?: string): Promise<Story[]> {
        // Find all SubjectDescriptions that reference this subject
        let subjectDescriptionIdHashes: string[];
        try {
            const entries = await getAllIdObjectEntries(subjectIdHash, 'SubjectDescription');
            subjectDescriptionIdHashes = entries as unknown as string[];
        } catch {
            return [];
        }

        // Load all SubjectDescriptions in parallel
        const descResults = await Promise.all(
            subjectDescriptionIdHashes.map(async (descIdHash) => {
                try {
                    const result = await getObjectByIdHash(descIdHash as any);
                    return result?.obj as any;
                } catch {
                    return null;
                }
            })
        );

        // Filter by topic and collect all story ID hashes
        const allStoryIdHashes: string[] = [];
        for (const desc of descResults) {
            if (!desc) continue;
            if (topicId && desc.topic !== topicId) continue;
            allStoryIdHashes.push(...(desc.stories || []));
        }

        // Load all Stories in parallel
        const storyResults = await Promise.all(
            allStoryIdHashes.map(async (storyIdHash) => {
                try {
                    const result = await getObjectByIdHash(storyIdHash as any);
                    return (result?.obj as Story) || null;
                } catch {
                    return null;
                }
            })
        );

        return storyResults.filter((s): s is Story => s !== null);
    }

    /**
     * Compute metadata from a list of Stories
     */
    computeMetadataFromStories(stories: Story[]): SubjectMetadata {
        if (stories.length === 0) {
            const now = Date.now();
            return {
                messageCount: 0,
                createdAt: now,
                lastSeenAt: now,
                timeRanges: []
            };
        }

        // Extract and sort timestamps
        const timestamps = stories
            .map(s => s.created)
            .filter(t => typeof t === 'number' && t > 0)
            .sort((a, b) => a - b);

        if (timestamps.length === 0) {
            const now = Date.now();
            return {
                messageCount: stories.length,
                createdAt: now,
                lastSeenAt: now,
                timeRanges: []
            };
        }

        // Compute time ranges (group by proximity)
        const timeRanges = this.computeTimeRanges(timestamps);

        return {
            messageCount: stories.length,
            createdAt: timestamps[0],
            lastSeenAt: timestamps[timestamps.length - 1],
            timeRanges
        };
    }

    /**
     * Group timestamps into ranges based on proximity
     * Adjacent timestamps within TIME_RANGE_GAP_MS are merged
     */
    private computeTimeRanges(timestamps: number[]): Array<{ start: number; end: number }> {
        if (timestamps.length === 0) return [];

        const ranges: Array<{ start: number; end: number }> = [];
        let rangeStart = timestamps[0];
        let rangeEnd = timestamps[0];

        for (let i = 1; i < timestamps.length; i++) {
            const ts = timestamps[i];
            if (ts - rangeEnd <= TIME_RANGE_GAP_MS) {
                // Extend current range
                rangeEnd = ts;
            } else {
                // Start new range
                ranges.push({ start: rangeStart, end: rangeEnd });
                rangeStart = ts;
                rangeEnd = ts;
            }
        }

        // Don't forget the last range
        ranges.push({ start: rangeStart, end: rangeEnd });

        return ranges;
    }

    /**
     * Get all message texts for a Subject
     * Uses the direct message references stored in Subject.messages
     *
     * @param subjectIdHash - The Subject to get messages for
     * @returns Array of message texts with metadata
     */
    async getMessageTexts(subjectIdHash: SHA256IdHash<Subject>): Promise<Array<{
        text: string;
        timestamp?: number;
        sender?: string;
        hash: string;
    }>> {
        // Load the subject
        let subject: Subject;
        try {
            const result = await getObjectByIdHash(subjectIdHash);
            subject = result?.obj as Subject;
        } catch {
            return [];
        }

        if (!subject?.messages || subject.messages.length === 0) {
            return [];
        }

        // Load all messages in parallel
        const results = await Promise.all(
            subject.messages.map(async (messageHash: any) => {
                try {
                    const msg = await getObject(messageHash as any);
                    if (msg) {
                        const data = (msg as any).data || msg;
                        return {
                            text: data.text || data.content || '',
                            timestamp: data.timestamp || data.created,
                            sender: data.sender || data.author,
                            hash: messageHash
                        };
                    }
                } catch {
                    // Message may have been deleted - skip
                }
                return null;
            })
        );

        const messages = results.filter(
            (m): m is NonNullable<typeof m> => m !== null
        );

        // Sort by timestamp if available
        messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

        return messages;
    }

    /**
     * Get concatenated message text for a Subject (simple)
     */
    async getConcatenatedText(subjectIdHash: SHA256IdHash<Subject>): Promise<string> {
        const messages = await this.getMessageTexts(subjectIdHash);
        return messages.map(m => m.text).join('\n\n');
    }

    /**
     * Format messages for prompt composition
     * Returns structured context suitable for LLM prompts
     *
     * @param subjectIdHash - The Subject to get context for
     * @param options - Formatting options
     */
    async getPromptContext(
        subjectIdHash: SHA256IdHash<Subject>,
        options: {
            includeTimestamps?: boolean;
            includeSender?: boolean;
            maxMessages?: number;
            format?: 'plain' | 'markdown' | 'chat';
        } = {}
    ): Promise<string> {
        const {
            includeTimestamps = false,
            includeSender = true,
            maxMessages,
            format = 'plain'
        } = options;

        let messages = await this.getMessageTexts(subjectIdHash);

        // Limit if requested
        if (maxMessages && messages.length > maxMessages) {
            messages = messages.slice(-maxMessages); // Take most recent
        }

        if (messages.length === 0) {
            return '';
        }

        // Format based on style
        switch (format) {
            case 'markdown':
                return messages.map(m => {
                    const parts: string[] = [];
                    if (includeSender && m.sender) parts.push(`**${m.sender}**`);
                    if (includeTimestamps && m.timestamp) {
                        parts.push(`_${new Date(m.timestamp).toISOString()}_`);
                    }
                    parts.push(m.text);
                    return parts.join(': ');
                }).join('\n\n');

            case 'chat':
                // OpenAI/Claude chat format
                return messages.map(m => {
                    const role = m.sender?.toLowerCase().includes('ai') ? 'assistant' : 'user';
                    return `<${role}>${m.text}</${role}>`;
                }).join('\n');

            case 'plain':
            default:
                return messages.map(m => {
                    const parts: string[] = [];
                    if (includeSender && m.sender) parts.push(`[${m.sender}]`);
                    if (includeTimestamps && m.timestamp) {
                        parts.push(`(${new Date(m.timestamp).toLocaleString()})`);
                    }
                    parts.push(m.text);
                    return parts.join(' ');
                }).join('\n\n');
        }
    }
}

/** Singleton instance */
let instance: SubjectMetadataService | null = null;

/**
 * Get the SubjectMetadataService singleton
 */
export function getSubjectMetadataService(): SubjectMetadataService {
    if (!instance) {
        instance = new SubjectMetadataService();
    }
    return instance;
}
