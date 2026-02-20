// packages/lama.ui/src/hooks/useInputHistory.ts
import {useState, useCallback, useRef, useEffect} from 'react';
import type {
    InputHistoryService,
    InputHistoryEntry
} from '@refinio/chat.core/services/InputHistoryService.js';

export interface UseInputHistoryResult {
    /**
     * Navigate to previous (older) history entry.
     * Returns the entry text, or undefined if at the oldest.
     */
    navigateUp: (currentText?: string) => string | undefined;
    /**
     * Navigate to next (newer) history entry.
     * Returns the entry text, undefined if at newest, or the draft text.
     */
    navigateDown: () => string | undefined;
    /**
     * Record a sent message in history.
     */
    addEntry: (text: string) => Promise<void>;
    /** Whether we're currently navigating history */
    isNavigating: boolean;
    /** Reset navigation state (e.g., on topic change) */
    reset: () => void;
}

export function useInputHistory(
    topicId: string | undefined,
    historyService: InputHistoryService | undefined
): UseInputHistoryResult {
    const [entries, setEntries] = useState<InputHistoryEntry[]>([]);
    const [historyIndex, setHistoryIndex] = useState(-1);
    const draftRef = useRef<string>('');
    const isNavigating = historyIndex >= 0;

    // Load history when topic changes
    useEffect(() => {
        if (!topicId || !historyService) {
            setEntries([]);
            setHistoryIndex(-1);
            return;
        }

        let cancelled = false;
        historyService.getHistory(topicId).then(loaded => {
            if (!cancelled) {
                setEntries(loaded);
                setHistoryIndex(-1);
            }
        });

        return () => {
            cancelled = true;
        };
    }, [topicId, historyService]);

    const reset = useCallback(() => {
        setHistoryIndex(-1);
        draftRef.current = '';
    }, []);

    const navigateUp = useCallback((): string | undefined => {
        if (entries.length === 0) {
            return undefined;
        }

        const nextIndex = historyIndex + 1;
        if (nextIndex >= entries.length) {
            return undefined; // Already at oldest
        }

        setHistoryIndex(nextIndex);
        return entries[nextIndex].text;
    }, [entries, historyIndex]);

    const navigateDown = useCallback((): string | undefined => {
        if (historyIndex < 0) {
            return undefined; // Not navigating
        }

        const nextIndex = historyIndex - 1;
        if (nextIndex < 0) {
            // Return to draft
            setHistoryIndex(-1);
            return draftRef.current;
        }

        setHistoryIndex(nextIndex);
        return entries[nextIndex].text;
    }, [entries, historyIndex]);

    const addEntry = useCallback(
        async (text: string) => {
            if (!topicId || !historyService) {
                return;
            }
            await historyService.addEntry(topicId, text);
            // Reload entries
            const updated = await historyService.getHistory(topicId);
            setEntries(updated);
            setHistoryIndex(-1);
            draftRef.current = '';
        },
        [topicId, historyService]
    );

    /**
     * Store current input as draft before first navigation.
     * Called externally by the input component.
     */
    const navigateUpWithDraft = useCallback(
        (currentText?: string): string | undefined => {
            if (historyIndex === -1 && currentText !== undefined) {
                draftRef.current = currentText;
            }
            return navigateUp();
        },
        [navigateUp, historyIndex]
    );

    return {
        navigateUp: navigateUpWithDraft,
        navigateDown,
        addEntry,
        isNavigating,
        reset
    };
}
