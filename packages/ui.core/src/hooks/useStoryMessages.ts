/**
 * useStoryMessages - Messages hook using Story + Cube architecture
 *
 * Uses ChatApi for message operations with Story provenance tracking
 * and Cube-based queries for efficient retrieval.
 *
 * This hook provides the same interface as useLamaMessages but uses
 * the new Story + Cube architecture internally.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useChatApi, type MessageWithMetadata, type ChatEvent } from '../contexts/ChatApiContext';

// Simplified message type for UI compatibility
export interface StoryMessage {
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
    attachments?: any[];
    topicId: string;
}

interface UseStoryMessagesOptions {
    limit?: number;
    order?: 'asc' | 'desc';
    includeDeleted?: boolean;
}

interface UseStoryMessagesReturn {
    messages: StoryMessage[];
    loading: boolean;
    error: string | null;
    sendMessage: (content: string, replyTo?: string, attachments?: any[]) => Promise<string>;
    editMessage: (messageIdHash: string, newContent: string) => Promise<void>;
    deleteMessage: (messageIdHash: string, reason?: string) => Promise<void>;
    loadMessages: () => Promise<void>;
}

/**
 * useStoryMessages - Hook for messages using Story + Cube
 *
 * @param topicIdHash - Topic ID hash to load messages for
 * @param currentUserId - Current user's person ID hash for isOwn detection
 * @param options - Query options (limit, order, includeDeleted)
 */
export function useStoryMessages(
    topicIdHash: string,
    currentUserId: string,
    options: UseStoryMessagesOptions = {}
): UseStoryMessagesReturn {
    const { api, isReady } = useChatApi();
    const [messages, setMessages] = useState<StoryMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [optimisticMessages, setOptimisticMessages] = useState<StoryMessage[]>([]);

    // Convert MessageWithMetadata to StoryMessage
    const convertMessage = useCallback((msg: MessageWithMetadata): StoryMessage => {
        return {
            id: msg.message.id,
            messageIdHash: String(msg.messageHash), // Using messageHash as a proxy for now
            messageHash: String(msg.messageHash),
            senderId: String(msg.author || 'unknown'),
            content: msg.message.content || '',
            timestamp: new Date(msg.created),
            isOwn: String(msg.author) === currentUserId,
            isEdited: msg.isEdited,
            replyTo: msg.message.replyTo ? String(msg.message.replyTo) : undefined,
            attachments: msg.message.attachments,
            topicId: String(msg.message.topic)
        };
    }, [currentUserId]);

    // Load messages from ChatApi
    const loadMessages = useCallback(async () => {
        if (!api || !isReady) {
            console.log('[useStoryMessages] API not ready, skipping load');
            return;
        }

        console.log('[useStoryMessages] Loading messages for:', topicIdHash);

        try {
            setLoading(true);
            setError(null);

            const result = await api.getMessagesInTopic(
                topicIdHash,
                {
                    limit: options.limit,
                    order: options.order || 'asc',
                    includeDeleted: options.includeDeleted
                }
            );

            const converted = result.map(convertMessage);
            console.log('[useStoryMessages] Loaded', converted.length, 'messages');
            setMessages(converted);
            setOptimisticMessages([]);
        } catch (err) {
            console.error('[useStoryMessages] Failed to load:', err);
            setError(err instanceof Error ? err.message : 'Failed to load messages');
        } finally {
            setLoading(false);
        }
    }, [api, isReady, topicIdHash, options.limit, options.order, options.includeDeleted, convertMessage]);

    // Initial load
    useEffect(() => {
        if (isReady && topicIdHash) {
            loadMessages();
        }
    }, [isReady, topicIdHash, loadMessages]);

    // Subscribe to events
    useEffect(() => {
        if (!api || !isReady) return;

        const handleMessageCreated = (event: ChatEvent) => {
            if (event.type === 'messageCreated' && String(event.topicIdHash) === topicIdHash) {
                console.log('[useStoryMessages] Message created, refreshing');
                loadMessages();
            }
        };

        const handleMessageEdited = (event: ChatEvent) => {
            if (event.type === 'messageEdited') {
                console.log('[useStoryMessages] Message edited, refreshing');
                loadMessages();
            }
        };

        const handleMessageDeleted = (event: ChatEvent) => {
            if (event.type === 'messageDeleted') {
                console.log('[useStoryMessages] Message deleted, refreshing');
                loadMessages();
            }
        };

        const unsubCreate = api.on('messageCreated', handleMessageCreated);
        const unsubEdit = api.on('messageEdited', handleMessageEdited);
        const unsubDelete = api.on('messageDeleted', handleMessageDeleted);

        return () => {
            unsubCreate();
            unsubEdit();
            unsubDelete();
        };
    }, [api, isReady, topicIdHash, loadMessages]);

    // Send message
    const sendMessage = useCallback(async (
        content: string,
        replyTo?: string,
        attachments?: any[]
    ): Promise<string> => {
        if (!api) throw new Error('ChatApi not available');

        // Optimistic update
        const optimisticId = `optimistic-${Date.now()}`;
        const optimistic: StoryMessage = {
            id: optimisticId,
            messageIdHash: optimisticId,
            messageHash: optimisticId,
            senderId: currentUserId,
            content,
            timestamp: new Date(),
            isOwn: true,
            isEdited: false,
            replyTo,
            attachments,
            topicId: topicIdHash
        };
        setOptimisticMessages([optimistic]);

        try {
            const result = await api.sendMessage({
                topicIdHash,
                content,
                replyTo,
                attachments
            });

            // Refresh to get the real message
            await loadMessages();
            setOptimisticMessages([]);

            return String(result.messageHash);
        } catch (err) {
            setOptimisticMessages([]);
            throw err;
        }
    }, [api, topicIdHash, currentUserId, loadMessages]);

    // Edit message
    const editMessage = useCallback(async (
        messageIdHash: string,
        newContent: string
    ): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        // Optimistic update
        setMessages(prev => prev.map(m =>
            m.messageIdHash === messageIdHash
                ? { ...m, content: newContent, isEdited: true }
                : m
        ));

        try {
            await api.editMessage({ messageIdHash, newContent });
            await loadMessages();
        } catch (err) {
            await loadMessages(); // Revert on error
            throw err;
        }
    }, [api, loadMessages]);

    // Delete message
    const deleteMessage = useCallback(async (
        messageIdHash: string,
        reason?: string
    ): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        // Optimistic update - remove from list
        setMessages(prev => prev.filter(m => m.messageIdHash !== messageIdHash));

        try {
            await api.deleteMessage({ messageIdHash, reason });
            await loadMessages();
        } catch (err) {
            await loadMessages(); // Revert on error
            throw err;
        }
    }, [api, loadMessages]);

    // Combine real and optimistic messages
    const allMessages = useMemo(() => {
        return [...messages, ...optimisticMessages];
    }, [messages, optimisticMessages]);

    return {
        messages: allMessages,
        loading,
        error,
        sendMessage,
        editMessage,
        deleteMessage,
        loadMessages
    };
}
