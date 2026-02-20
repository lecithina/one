/**
 * useReactions - Reactions hook using Story + Cube architecture
 *
 * Provides reaction functionality for messages including:
 * - Fetching reactions grouped by emoji
 * - Adding reactions
 * - Removing reactions
 * - Real-time updates via events
 */

import { useState, useEffect, useCallback } from 'react';
import { useChatApi, type ReactionGroup, type ChatEvent } from '../contexts/ChatApiContext';

// Reaction with reactor info for UI
export interface ReactionDisplay {
    emoji: string;
    count: number;
    reactors: Array<{
        id: string;
        name?: string;
        isOwn: boolean;
    }>;
    hasReacted: boolean;  // Current user has this reaction
}

interface UseReactionsReturn {
    reactions: ReactionDisplay[];
    loading: boolean;
    error: string | null;
    addReaction: (emoji: string) => Promise<void>;
    removeReaction: (emoji: string) => Promise<void>;
    toggleReaction: (emoji: string) => Promise<void>;
    refreshReactions: () => Promise<void>;
}

/**
 * useReactions - Hook for message reactions
 *
 * @param messageHash - Hash of the message to get reactions for
 * @param currentUserId - Current user's person ID hash
 * @param reactorNames - Optional map of person ID to display name
 */
export function useReactions(
    messageHash: string,
    currentUserId: string,
    reactorNames?: Map<string, string>
): UseReactionsReturn {
    const { api, isReady } = useChatApi();
    const [reactions, setReactions] = useState<ReactionDisplay[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Track reaction ID hashes for removal (emoji -> reactionIdHash)
    const [reactionIdHashes, setReactionIdHashes] = useState<Map<string, string>>(new Map());

    // Convert ReactionGroup to ReactionDisplay
    const convertReactions = useCallback((groups: ReactionGroup[]): ReactionDisplay[] => {
        return groups.map(group => ({
            emoji: group.reaction,
            count: group.count,
            reactors: group.reactors.map(reactorId => ({
                id: String(reactorId),
                name: reactorNames?.get(String(reactorId)),
                isOwn: String(reactorId) === currentUserId
            })),
            hasReacted: group.reactors.some(r => String(r) === currentUserId)
        }));
    }, [currentUserId, reactorNames]);

    // Load reactions
    const refreshReactions = useCallback(async () => {
        if (!api || !isReady || !messageHash) return;

        console.log('[useReactions] Loading reactions for:', messageHash.substring(0, 16));

        try {
            setLoading(true);
            setError(null);

            const groups = await api.getReactions(messageHash);
            const converted = convertReactions(groups);

            console.log('[useReactions] Loaded', converted.length, 'reaction types');
            setReactions(converted);
        } catch (err) {
            console.error('[useReactions] Failed to load:', err);
            setError(err instanceof Error ? err.message : 'Failed to load reactions');
        } finally {
            setLoading(false);
        }
    }, [api, isReady, messageHash, convertReactions]);

    // Initial load
    useEffect(() => {
        if (isReady && messageHash) {
            refreshReactions();
        }
    }, [isReady, messageHash, refreshReactions]);

    // Subscribe to reaction events
    useEffect(() => {
        if (!api || !isReady) return;

        const handleReactionAdded = (event: ChatEvent) => {
            if (event.type === 'reactionAdded' && String(event.targetMessageHash) === messageHash) {
                console.log('[useReactions] Reaction added, refreshing');

                // Track the reaction ID hash for potential removal
                if (String(event.actor) === currentUserId) {
                    setReactionIdHashes(prev => {
                        const next = new Map(prev);
                        next.set(event.reaction, String(event.reactionIdHash));
                        return next;
                    });
                }

                refreshReactions();
            }
        };

        const handleReactionRemoved = (event: ChatEvent) => {
            if (event.type === 'reactionRemoved' && String(event.targetMessageHash) === messageHash) {
                console.log('[useReactions] Reaction removed, refreshing');
                refreshReactions();
            }
        };

        const unsub1 = api.on('reactionAdded', handleReactionAdded);
        const unsub2 = api.on('reactionRemoved', handleReactionRemoved);

        return () => {
            unsub1();
            unsub2();
        };
    }, [api, isReady, messageHash, currentUserId, refreshReactions]);

    // Add reaction
    const addReaction = useCallback(async (emoji: string): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useReactions] Adding reaction:', emoji);

        // Optimistic update
        setReactions(prev => {
            const existing = prev.find(r => r.emoji === emoji);
            if (existing) {
                return prev.map(r =>
                    r.emoji === emoji
                        ? {
                            ...r,
                            count: r.count + 1,
                            hasReacted: true,
                            reactors: [...r.reactors, { id: currentUserId, isOwn: true }]
                        }
                        : r
                );
            } else {
                return [...prev, {
                    emoji,
                    count: 1,
                    reactors: [{ id: currentUserId, isOwn: true }],
                    hasReacted: true
                }];
            }
        });

        try {
            const result = await api.addReaction({
                targetMessageHash: messageHash,
                reaction: emoji
            });

            // Store reaction ID hash for removal
            setReactionIdHashes(prev => {
                const next = new Map(prev);
                next.set(emoji, String(result.reactionIdHash));
                return next;
            });
        } catch (err) {
            await refreshReactions(); // Revert on error
            throw err;
        }
    }, [api, messageHash, currentUserId, refreshReactions]);

    // Remove reaction
    const removeReaction = useCallback(async (emoji: string): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        const reactionIdHash = reactionIdHashes.get(emoji);
        if (!reactionIdHash) {
            console.warn('[useReactions] No reaction ID hash found for:', emoji);
            // Try to refresh to find the reaction
            await refreshReactions();
            return;
        }

        console.log('[useReactions] Removing reaction:', emoji);

        // Optimistic update
        setReactions(prev => {
            return prev
                .map(r => {
                    if (r.emoji !== emoji) return r;
                    return {
                        ...r,
                        count: r.count - 1,
                        hasReacted: false,
                        reactors: r.reactors.filter(reactor => !reactor.isOwn)
                    };
                })
                .filter(r => r.count > 0);
        });

        try {
            await api.removeReaction({ reactionIdHash });

            // Remove from tracking
            setReactionIdHashes(prev => {
                const next = new Map(prev);
                next.delete(emoji);
                return next;
            });
        } catch (err) {
            await refreshReactions(); // Revert on error
            throw err;
        }
    }, [api, reactionIdHashes, refreshReactions]);

    // Toggle reaction
    const toggleReaction = useCallback(async (emoji: string): Promise<void> => {
        const existing = reactions.find(r => r.emoji === emoji);
        if (existing?.hasReacted) {
            await removeReaction(emoji);
        } else {
            await addReaction(emoji);
        }
    }, [reactions, addReaction, removeReaction]);

    return {
        reactions,
        loading,
        error,
        addReaction,
        removeReaction,
        toggleReaction,
        refreshReactions
    };
}
