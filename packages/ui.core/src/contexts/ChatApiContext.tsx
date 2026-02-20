/**
 * ChatApiContext - React context for Story + Cube chat API
 *
 * Provides ChatApi to React components for messaging operations.
 * This is the new architecture using Story for provenance and Cube for queries.
 *
 * Usage:
 * ```tsx
 * // In your app root
 * <ChatApiProvider api={chatApi}>
 *   <App />
 * </ChatApiProvider>
 *
 * // In components
 * const { api, isReady } = useChatApi();
 * await api.sendMessage({ topicIdHash, content: 'Hello!' });
 * ```
 */

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

// Forward declarations for ChatApi types to avoid direct import
// (allows ui.core to be decoupled from chat.core implementation details)
interface ChatApiInterface {
    init(): Promise<void>;

    // Event subscription
    on(type: string, handler: (event: any) => void): () => void;
    onAny(handler: (event: any) => void): () => void;
    off(type: string, handler: (event: any) => void): void;

    // Message operations
    sendMessage(request: {
        topicIdHash: any;
        content: string;
        replyTo?: any;
        attachments?: any[];
    }): Promise<{
        messageHash: any;
        messageIdHash: any;
        storyIdHash: any;
    }>;

    editMessage(request: {
        messageIdHash: any;
        newContent: string;
    }): Promise<{
        messageHash: any;
        storyIdHash: any;
    }>;

    deleteMessage(request: {
        messageIdHash: any;
        reason?: string;
    }): Promise<{
        messageHash: any;
        storyIdHash: any;
    }>;

    // Reaction operations
    addReaction(request: {
        targetMessageHash: any;
        reaction: string;
    }): Promise<{
        reactionHash: any;
        reactionIdHash: any;
        storyIdHash: any;
    }>;

    removeReaction(request: {
        reactionIdHash: any;
    }): Promise<{
        messageHash: any;
        storyIdHash: any;
    }>;

    // Topic operations
    createTopic(request: {
        name: string;
        participants: any[];
    }): Promise<{
        topicHash: any;
        topicIdHash: any;
        participantsHash: any;
        storyIdHash: any;
    }>;

    renameTopic(request: {
        topicIdHash: any;
        newName: string;
    }): Promise<{
        topicHash: any;
        storyIdHash: any;
    }>;

    addParticipant(request: {
        topicIdHash: any;
        participant: any;
    }): Promise<{
        topicHash: any;
        participantsHash: any;
        storyIdHash: any;
    }>;

    removeParticipant(request: {
        topicIdHash: any;
        participant: any;
    }): Promise<{
        topicHash: any;
        participantsHash: any;
        storyIdHash: any;
    }>;

    // Query operations
    getMessagesInTopic(
        topicIdHash: any,
        options?: { limit?: number; offset?: number; order?: 'asc' | 'desc'; includeDeleted?: boolean },
        timeRange?: { start?: number; end?: number }
    ): Promise<MessageWithMetadata[]>;

    getMessagesByPerson(
        personIdHash: any,
        options?: { limit?: number; offset?: number; order?: 'asc' | 'desc'; includeDeleted?: boolean },
        timeRange?: { start?: number; end?: number }
    ): Promise<MessageWithMetadata[]>;

    getThread(
        parentMessageHash: any,
        options?: { limit?: number; offset?: number; order?: 'asc' | 'desc'; includeDeleted?: boolean }
    ): Promise<MessageWithMetadata[]>;

    getReactions(targetMessageHash: any): Promise<ReactionGroup[]>;

    getTopicParticipants(topicIdHash: any): Promise<any[]>;
}

// Message type from ChatQueries
export interface MessageWithMetadata {
    message: {
        $type$: 'ChatMessage';
        id: string;
        topic: any;
        content?: string;
        replyTo?: any;
        reaction?: string;
        attachments?: any[];
        deleted?: boolean;
        deletedReason?: string;
    };
    messageHash: any;
    storyHash: any;
    author: any;
    created: number;
    isEdited: boolean;
}

// Reaction group type
export interface ReactionGroup {
    reaction: string;
    reactors: any[];
    count: number;
}

// Chat event types
export interface ChatEvent {
    type: string;
    timestamp: number;
    actor: any;
    [key: string]: any;
}

// Context value
interface ChatApiContextValue {
    api: ChatApiInterface | null;
    isReady: boolean;
    error: Error | null;
}

const ChatApiContext = createContext<ChatApiContextValue>({
    api: null,
    isReady: false,
    error: null
});

// Provider props
interface ChatApiProviderProps {
    api: ChatApiInterface;
    children: ReactNode;
    autoInit?: boolean;
}

/**
 * ChatApiProvider - Provides ChatApi to React tree
 */
export function ChatApiProvider({ api, children, autoInit = true }: ChatApiProviderProps) {
    const [isReady, setIsReady] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        if (autoInit && api) {
            api.init()
                .then(() => setIsReady(true))
                .catch((err) => {
                    console.error('[ChatApiProvider] Init failed:', err);
                    setError(err);
                });
        } else if (!autoInit) {
            setIsReady(true);
        }
    }, [api, autoInit]);

    return (
        <ChatApiContext.Provider value={{ api, isReady, error }}>
            {children}
        </ChatApiContext.Provider>
    );
}

/**
 * useChatApi - Hook to access ChatApi
 */
export function useChatApi(): ChatApiContextValue {
    const context = useContext(ChatApiContext);
    if (!context) {
        throw new Error('useChatApi must be used within a ChatApiProvider');
    }
    return context;
}

/**
 * useChatApiReady - Hook that throws if API not ready
 */
export function useChatApiReady(): ChatApiInterface {
    const { api, isReady, error } = useChatApi();

    if (error) {
        throw error;
    }

    if (!isReady || !api) {
        throw new Error('ChatApi not ready');
    }

    return api;
}
