/**
 * useThread - Thread/replies hook using Story + Cube architecture
 *
 * Provides thread functionality for messages including:
 * - Fetching direct replies to a message
 * - Fetching full nested thread
 * - Real-time updates via events
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useChatApi, type MessageWithMetadata, type ChatEvent } from '../contexts/ChatApiContext';

// Thread message for UI
export interface ThreadMessage {
    id: string;
    messageIdHash: string;
    messageHash: string;
    senderId: string;
    senderName?: string;
    content: string;
    timestamp: Date;
    isOwn: boolean;
    isEdited: boolean;
    replyTo?: string;
    depth: number;  // Nesting depth (0 = direct reply)
}

interface UseThreadOptions {
    maxDepth?: number;  // Maximum nesting depth for full thread (default: 10)
    includeDeleted?: boolean;
}

interface UseThreadReturn {
    replies: ThreadMessage[];  // Direct replies only
    thread: ThreadMessage[];   // Full nested thread (flat, ordered by time)
    replyCount: number;
    loading: boolean;
    error: string | null;
    sendReply: (content: string, attachments?: any[]) => Promise<string>;
    refreshThread: () => Promise<void>;
}

/**
 * useThread - Hook for message threads
 *
 * @param parentMessageHash - Hash of the parent message
 * @param topicIdHash - Topic ID hash (needed for sending replies)
 * @param currentUserId - Current user's person ID hash
 * @param options - Query options
 */
export function useThread(
    parentMessageHash: string,
    topicIdHash: string,
    currentUserId: string,
    options: UseThreadOptions = {}
): UseThreadReturn {
    const { api, isReady } = useChatApi();
    const [replies, setReplies] = useState<ThreadMessage[]>([]);
    const [thread, setThread] = useState<ThreadMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const maxDepth = options.maxDepth ?? 10;

    // Convert MessageWithMetadata to ThreadMessage
    const convertMessage = useCallback((msg: MessageWithMetadata, depth: number = 0): ThreadMessage => {
        return {
            id: msg.message.id,
            messageIdHash: String(msg.messageHash),
            messageHash: String(msg.messageHash),
            senderId: String(msg.author || 'unknown'),
            content: msg.message.content || '',
            timestamp: new Date(msg.created),
            isOwn: String(msg.author) === currentUserId,
            isEdited: msg.isEdited,
            replyTo: msg.message.replyTo ? String(msg.message.replyTo) : undefined,
            depth
        };
    }, [currentUserId]);

    // Load direct replies
    const loadReplies = useCallback(async (): Promise<ThreadMessage[]> => {
        if (!api || !isReady || !parentMessageHash) return [];

        try {
            const result = await api.getThread(parentMessageHash, {
                order: 'asc',
                includeDeleted: options.includeDeleted
            });

            return result.map(msg => convertMessage(msg, 0));
        } catch (err) {
            console.error('[useThread] Failed to load replies:', err);
            throw err;
        }
    }, [api, isReady, parentMessageHash, options.includeDeleted, convertMessage]);

    // Load full nested thread (recursive)
    const loadFullThread = useCallback(async (): Promise<ThreadMessage[]> => {
        if (!api || !isReady || !parentMessageHash) return [];

        const allMessages: ThreadMessage[] = [];
        const visited = new Set<string>();

        const collectReplies = async (msgHash: string, depth: number): Promise<void> => {
            if (depth > maxDepth) return;

            try {
                const result = await api.getThread(msgHash, {
                    order: 'asc',
                    includeDeleted: options.includeDeleted
                });

                for (const msg of result) {
                    const hashStr = String(msg.messageHash);
                    if (visited.has(hashStr)) continue;
                    visited.add(hashStr);

                    allMessages.push(convertMessage(msg, depth));

                    // Recursively get replies
                    await collectReplies(hashStr, depth + 1);
                }
            } catch (err) {
                console.error(`[useThread] Failed to load replies at depth ${depth}:`, err);
            }
        };

        await collectReplies(parentMessageHash, 0);

        // Sort by timestamp
        allMessages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

        return allMessages;
    }, [api, isReady, parentMessageHash, maxDepth, options.includeDeleted, convertMessage]);

    // Refresh thread
    const refreshThread = useCallback(async () => {
        if (!api || !isReady || !parentMessageHash) return;

        console.log('[useThread] Loading thread for:', parentMessageHash.substring(0, 16));

        try {
            setLoading(true);
            setError(null);

            // Load both direct replies and full thread
            const [directReplies, fullThread] = await Promise.all([
                loadReplies(),
                loadFullThread()
            ]);

            console.log('[useThread] Loaded', directReplies.length, 'direct replies,', fullThread.length, 'total messages');

            setReplies(directReplies);
            setThread(fullThread);
        } catch (err) {
            console.error('[useThread] Failed to load:', err);
            setError(err instanceof Error ? err.message : 'Failed to load thread');
        } finally {
            setLoading(false);
        }
    }, [api, isReady, parentMessageHash, loadReplies, loadFullThread]);

    // Initial load
    useEffect(() => {
        if (isReady && parentMessageHash) {
            refreshThread();
        }
    }, [isReady, parentMessageHash, refreshThread]);

    // Subscribe to message events
    useEffect(() => {
        if (!api || !isReady) return;

        const handleMessageCreated = (event: ChatEvent) => {
            // Check if this is a reply to our parent or any message in our thread
            if (event.type === 'messageCreated') {
                const replyTo = String(event.replyTo || '');
                const isReplyToParent = replyTo === parentMessageHash;
                const isReplyInThread = thread.some(m => m.messageHash === replyTo);

                if (isReplyToParent || isReplyInThread) {
                    console.log('[useThread] New reply in thread, refreshing');
                    refreshThread();
                }
            }
        };

        const handleMessageEdited = (event: ChatEvent) => {
            if (event.type === 'messageEdited') {
                const messageIdHash = String(event.messageIdHash);
                const isInThread = thread.some(m => m.messageIdHash === messageIdHash);

                if (isInThread) {
                    console.log('[useThread] Message in thread edited, refreshing');
                    refreshThread();
                }
            }
        };

        const handleMessageDeleted = (event: ChatEvent) => {
            if (event.type === 'messageDeleted') {
                const messageIdHash = String(event.messageIdHash);
                const isInThread = thread.some(m => m.messageIdHash === messageIdHash);

                if (isInThread) {
                    console.log('[useThread] Message in thread deleted, refreshing');
                    refreshThread();
                }
            }
        };

        const unsub1 = api.on('messageCreated', handleMessageCreated);
        const unsub2 = api.on('messageEdited', handleMessageEdited);
        const unsub3 = api.on('messageDeleted', handleMessageDeleted);

        return () => {
            unsub1();
            unsub2();
            unsub3();
        };
    }, [api, isReady, parentMessageHash, thread, refreshThread]);

    // Send reply
    const sendReply = useCallback(async (
        content: string,
        attachments?: any[]
    ): Promise<string> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useThread] Sending reply');

        const result = await api.sendMessage({
            topicIdHash,
            content,
            replyTo: parentMessageHash,
            attachments
        });

        // Event handler will refresh thread
        return String(result.messageHash);
    }, [api, topicIdHash, parentMessageHash]);

    // Reply count
    const replyCount = useMemo(() => thread.length, [thread]);

    return {
        replies,
        thread,
        replyCount,
        loading,
        error,
        sendReply,
        refreshThread
    };
}
