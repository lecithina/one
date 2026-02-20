// packages/lama.ui/src/hooks/useAutocomplete.ts
import {useState, useCallback, useRef} from 'react';
import type {
    AutocompleteProvider,
    AutocompleteItem,
    InputAction
} from '@refinio/chat.core/types/Autocomplete.js';

export interface UseAutocompleteResult {
    /** Whether the popup should be visible */
    isOpen: boolean;
    /** Filtered items to display */
    items: AutocompleteItem[];
    /** Currently highlighted item index */
    selectedIndex: number;
    /**
     * Handle keydown events. Returns true if the event was consumed
     * (caller should preventDefault).
     */
    handleKeyDown: (key: string, shiftKey: boolean) => InputAction | 'consumed' | undefined;
    /**
     * Call when input text changes. Detects trigger characters and updates results.
     */
    handleTextChange: (text: string, cursorPos: number) => void;
    /**
     * Select item at index. Returns the action to perform.
     */
    select: (index: number) => InputAction | undefined;
    /** Update the highlighted index (e.g. on hover) */
    setSelectedIndex: (index: number) => void;
    /** Dismiss the popup */
    dismiss: () => void;
    /** The active trigger info (for text replacement) */
    triggerInfo: {start: number; end: number; query: string} | null;
}

export function useAutocomplete(
    providers: AutocompleteProvider[]
): UseAutocompleteResult {
    const [isOpen, setIsOpen] = useState(false);
    const [items, setItems] = useState<AutocompleteItem[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [triggerInfo, setTriggerInfo] = useState<{
        start: number;
        end: number;
        query: string;
        trigger: string;
    } | null>(null);

    // Map from item id to the provider that produced it, for onSelect dispatch
    const itemProviderMap = useRef<Map<string, AutocompleteProvider>>(new Map());

    const providersRef = useRef(providers);
    providersRef.current = providers;

    const dismiss = useCallback(() => {
        setIsOpen(false);
        setItems([]);
        setSelectedIndex(0);
        setTriggerInfo(null);
    }, []);

    const handleTextChange = useCallback(
        (text: string, cursorPos: number) => {
            // For "/" trigger: only one provider handles it, check first
            for (const provider of providersRef.current) {
                if (provider.trigger !== '/') {
                    continue;
                }
                if (text.startsWith('/') && cursorPos > 0) {
                    const query = text.slice(1, cursorPos);
                    // Don't show popup if there's a space (command args)
                    if (!query.includes(' ')) {
                        const results = provider.getResults(query);
                        const provMap = new Map<string, AutocompleteProvider>();
                        for (const item of results) {
                            provMap.set(item.id, provider);
                        }
                        itemProviderMap.current = provMap;
                        setItems(results);
                        setSelectedIndex(0);
                        setIsOpen(results.length > 0);
                        setTriggerInfo({
                            start: 0,
                            end: cursorPos,
                            query,
                            trigger: '/'
                        });
                        return;
                    }
                }
            }

            // For non-"/" triggers: collect results from ALL providers with the same trigger
            // Group providers by trigger character
            const triggerProviders = new Map<string, AutocompleteProvider[]>();
            for (const provider of providersRef.current) {
                if (provider.trigger === '/') {
                    continue;
                }
                const existing = triggerProviders.get(provider.trigger) ?? [];
                existing.push(provider);
                triggerProviders.set(provider.trigger, existing);
            }

            const beforeCursor = text.slice(0, cursorPos);

            for (const [trigger, providers] of triggerProviders) {
                const lastTriggerIndex = beforeCursor.lastIndexOf(trigger);

                if (lastTriggerIndex === -1) {
                    continue;
                }

                // Check it's at word boundary (start of string or preceded by space/newline)
                if (
                    lastTriggerIndex > 0 &&
                    !/[\s]/.test(beforeCursor[lastTriggerIndex - 1])
                ) {
                    continue;
                }

                const query = beforeCursor.slice(lastTriggerIndex + 1);

                // Don't match if query contains spaces (not a shortcode)
                if (query.includes(' ')) {
                    continue;
                }

                // Don't match if there's already a closing trigger (completed shortcode)
                if (query.includes(trigger)) {
                    continue;
                }

                // Need at least 1 char to search
                if (query.length === 0) {
                    continue;
                }

                // Sort providers by priority (lower = first)
                const sorted = [...providers].sort(
                    (a, b) => (a.priority ?? 0) - (b.priority ?? 0)
                );

                // Collect results from all providers with this trigger
                const mergedResults: AutocompleteItem[] = [];
                const provMap = new Map<string, AutocompleteProvider>();

                for (const provider of sorted) {
                    const results = provider.getResults(query);
                    for (const item of results) {
                        mergedResults.push(item);
                        provMap.set(item.id, provider);
                    }
                }

                if (mergedResults.length > 0) {
                    itemProviderMap.current = provMap;
                    setItems(mergedResults);
                    setSelectedIndex(0);
                    setIsOpen(true);
                    setTriggerInfo({
                        start: lastTriggerIndex,
                        end: cursorPos,
                        query,
                        trigger
                    });
                    return;
                }
            }

            // No trigger matched
            dismiss();
        },
        [dismiss]
    );

    const select = useCallback(
        (index: number): InputAction | undefined => {
            if (index < 0 || index >= items.length || !triggerInfo) {
                return undefined;
            }
            const item = items[index];
            const provider = itemProviderMap.current.get(item.id);
            if (!provider) {
                return undefined;
            }
            const action = provider.onSelect(item, '');
            dismiss();
            return action;
        },
        [items, triggerInfo, dismiss]
    );

    const handleKeyDown = useCallback(
        (
            key: string,
            _shiftKey: boolean
        ): InputAction | 'consumed' | undefined => {
            if (!isOpen) {
                return undefined;
            }

            switch (key) {
                case 'ArrowDown':
                    setSelectedIndex(prev =>
                        prev < items.length - 1 ? prev + 1 : 0
                    );
                    return 'consumed';

                case 'ArrowUp':
                    setSelectedIndex(prev =>
                        prev > 0 ? prev - 1 : items.length - 1
                    );
                    return 'consumed';

                case 'Enter':
                case 'Tab':
                    return select(selectedIndex) ?? 'consumed';

                case 'Escape':
                    dismiss();
                    return 'consumed';

                default:
                    return undefined;
            }
        },
        [isOpen, items.length, selectedIndex, select, dismiss]
    );

    return {
        isOpen,
        items,
        selectedIndex,
        handleKeyDown,
        handleTextChange,
        select,
        setSelectedIndex,
        dismiss,
        triggerInfo: triggerInfo
            ? {start: triggerInfo.start, end: triggerInfo.end, query: triggerInfo.query}
            : null
    };
}
