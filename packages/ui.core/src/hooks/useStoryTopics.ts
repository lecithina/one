/**
 * useStoryTopics - Topics hook using Story + Cube architecture
 *
 * Uses ChatApi for topic operations with Story provenance tracking.
 *
 * This hook provides a similar interface to useTopics but uses
 * the new Story + Cube architecture internally.
 */

import { useState, useEffect, useCallback } from 'react';
import { useChatApi, type ChatEvent } from '../contexts/ChatApiContext';

// Topic type for UI
export interface StoryTopic {
    id: string;
    topicIdHash: string;
    topicHash: string;
    name: string;
    participants: string[];
    createdBy?: string;
    created?: number;
    lastActivity?: number;
    lastMessage?: string;
}

interface UseStoryTopicsReturn {
    topics: StoryTopic[];
    isLoading: boolean;
    error: Error | null;
    refreshTopics: () => Promise<void>;
    createTopic: (name: string, participantIds: string[]) => Promise<StoryTopic>;
    renameTopic: (topicIdHash: string, newName: string) => Promise<void>;
    addParticipant: (topicIdHash: string, participantId: string) => Promise<void>;
    removeParticipant: (topicIdHash: string, participantId: string) => Promise<void>;
    getParticipants: (topicIdHash: string) => Promise<string[]>;
}

/**
 * useStoryTopics - Hook for topics using Story + Cube
 *
 * Note: This hook requires a way to list all topics, which the current
 * ChatApi doesn't directly provide (it queries by topic ID). In a full
 * implementation, you'd need a "getMyTopics" query that finds all topics
 * where the current user is a participant.
 *
 * For now, this provides the operations and expects topics to be
 * provided externally or cached.
 */
export function useStoryTopics(): UseStoryTopicsReturn {
    const { api, isReady, error: apiError } = useChatApi();
    const [topics, setTopics] = useState<StoryTopic[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    // Refresh topics - placeholder for actual implementation
    // In production, this would query Cube for all topics where
    // the current user is a participant
    const refreshTopics = useCallback(async () => {
        if (!api || !isReady) return;

        console.log('[useStoryTopics] Refreshing topics...');
        setIsLoading(true);
        setError(null);

        try {
            // TODO: Implement getMyTopics query in ChatApi
            // For now, topics are managed via events and createTopic
            console.log('[useStoryTopics] Topic list refresh not yet implemented');
            setIsLoading(false);
        } catch (err) {
            console.error('[useStoryTopics] Failed to refresh:', err);
            setError(err instanceof Error ? err : new Error('Failed to refresh topics'));
            setIsLoading(false);
        }
    }, [api, isReady]);

    // Initial load
    useEffect(() => {
        if (isReady) {
            refreshTopics();
        }
    }, [isReady, refreshTopics]);

    // Subscribe to topic events
    useEffect(() => {
        if (!api || !isReady) return;

        const handleTopicCreated = (event: ChatEvent) => {
            if (event.type === 'topicCreated') {
                console.log('[useStoryTopics] Topic created:', event.name);
                const newTopic: StoryTopic = {
                    id: event.topicIdHash,
                    topicIdHash: String(event.topicIdHash),
                    topicHash: String(event.topicHash),
                    name: event.name,
                    participants: event.participants?.map(String) || [],
                    createdBy: String(event.actor),
                    created: event.timestamp,
                    lastActivity: event.timestamp
                };
                setTopics(prev => [...prev, newTopic]);
            }
        };

        const handleTopicRenamed = (event: ChatEvent) => {
            if (event.type === 'topicRenamed') {
                console.log('[useStoryTopics] Topic renamed:', event.newName);
                setTopics(prev => prev.map(t =>
                    t.topicIdHash === String(event.topicIdHash)
                        ? { ...t, name: event.newName, topicHash: String(event.topicHash) }
                        : t
                ));
            }
        };

        const handleParticipantAdded = (event: ChatEvent) => {
            if (event.type === 'participantAdded') {
                console.log('[useStoryTopics] Participant added');
                setTopics(prev => prev.map(t =>
                    t.topicIdHash === String(event.topicIdHash)
                        ? { ...t, participants: [...t.participants, String(event.participant)] }
                        : t
                ));
            }
        };

        const handleParticipantRemoved = (event: ChatEvent) => {
            if (event.type === 'participantRemoved') {
                console.log('[useStoryTopics] Participant removed');
                setTopics(prev => prev.map(t =>
                    t.topicIdHash === String(event.topicIdHash)
                        ? { ...t, participants: t.participants.filter(p => p !== String(event.participant)) }
                        : t
                ));
            }
        };

        const unsub1 = api.on('topicCreated', handleTopicCreated);
        const unsub2 = api.on('topicRenamed', handleTopicRenamed);
        const unsub3 = api.on('participantAdded', handleParticipantAdded);
        const unsub4 = api.on('participantRemoved', handleParticipantRemoved);

        return () => {
            unsub1();
            unsub2();
            unsub3();
            unsub4();
        };
    }, [api, isReady]);

    // Create topic
    const createTopic = useCallback(async (
        name: string,
        participantIds: string[]
    ): Promise<StoryTopic> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useStoryTopics] Creating topic:', name);

        const result = await api.createTopic({
            name,
            participants: participantIds
        });

        const newTopic: StoryTopic = {
            id: String(result.topicIdHash),
            topicIdHash: String(result.topicIdHash),
            topicHash: String(result.topicHash),
            name,
            participants: participantIds,
            created: Date.now(),
            lastActivity: Date.now()
        };

        // Event handler will add to state
        return newTopic;
    }, [api]);

    // Rename topic
    const renameTopic = useCallback(async (
        topicIdHash: string,
        newName: string
    ): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useStoryTopics] Renaming topic:', topicIdHash, 'to', newName);

        // Optimistic update
        setTopics(prev => prev.map(t =>
            t.topicIdHash === topicIdHash
                ? { ...t, name: newName }
                : t
        ));

        try {
            await api.renameTopic({ topicIdHash, newName });
            // Event handler will update state
        } catch (err) {
            // Revert on error
            await refreshTopics();
            throw err;
        }
    }, [api, refreshTopics]);

    // Add participant
    const addParticipant = useCallback(async (
        topicIdHash: string,
        participantId: string
    ): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useStoryTopics] Adding participant:', participantId);

        // Optimistic update
        setTopics(prev => prev.map(t =>
            t.topicIdHash === topicIdHash
                ? { ...t, participants: [...t.participants, participantId] }
                : t
        ));

        try {
            await api.addParticipant({ topicIdHash, participant: participantId });
        } catch (err) {
            await refreshTopics();
            throw err;
        }
    }, [api, refreshTopics]);

    // Remove participant
    const removeParticipant = useCallback(async (
        topicIdHash: string,
        participantId: string
    ): Promise<void> => {
        if (!api) throw new Error('ChatApi not available');

        console.log('[useStoryTopics] Removing participant:', participantId);

        // Optimistic update
        setTopics(prev => prev.map(t =>
            t.topicIdHash === topicIdHash
                ? { ...t, participants: t.participants.filter(p => p !== participantId) }
                : t
        ));

        try {
            await api.removeParticipant({ topicIdHash, participant: participantId });
        } catch (err) {
            await refreshTopics();
            throw err;
        }
    }, [api, refreshTopics]);

    // Get participants
    const getParticipants = useCallback(async (topicIdHash: string): Promise<string[]> => {
        if (!api) throw new Error('ChatApi not available');

        const participants = await api.getTopicParticipants(topicIdHash);
        return participants.map(String);
    }, [api]);

    return {
        topics,
        isLoading,
        error: error || apiError,
        refreshTopics,
        createTopic,
        renameTopic,
        addParticipant,
        removeParticipant,
        getParticipants
    };
}
