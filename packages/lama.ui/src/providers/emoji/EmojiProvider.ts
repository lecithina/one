// packages/lama.ui/src/providers/emoji/EmojiProvider.ts
import type {
    AutocompleteProvider,
    AutocompleteItem,
    InputAction
} from '@refinio/chat.core/types/Autocomplete.js';
import {EMOJI_DATA, getEmojiByShortcode} from './emoji-data';
import {EmojiLRU} from './EmojiLRU';

/**
 * Autocomplete provider for emoji shortcodes.
 * Triggered by typing ":" followed by text.
 * Shows recently used emoji at the top (WhatsApp-style).
 */
export class EmojiProvider implements AutocompleteProvider {
    trigger = ':';
    priority = 0;
    private lru = new EmojiLRU();

    getResults(query: string): AutocompleteItem[] {
        const q = query.toLowerCase();
        const results: AutocompleteItem[] = [];

        // Add recently used matches first
        const recentShortcodes = this.lru.getRecent();
        for (const shortcode of recentShortcodes) {
            const entry = getEmojiByShortcode(shortcode);
            if (entry && (
                entry.shortcode.includes(q) ||
                entry.name.toLowerCase().includes(q) ||
                entry.aliases?.some(a => a.includes(q))
            )) {
                results.push({
                    id: `emoji-lru-${entry.shortcode}`,
                    label: entry.emoji,
                    description: entry.name,
                    category: 'Recently Used',
                    shortcode: `:${entry.shortcode}:`
                });
            }
        }

        // Add all matching emoji (excluding already-added LRU ones)
        const lruSet = new Set(recentShortcodes);
        for (const entry of EMOJI_DATA) {
            if (lruSet.has(entry.shortcode)) {
                continue;
            }
            if (
                entry.shortcode.includes(q) ||
                entry.name.toLowerCase().includes(q) ||
                entry.aliases?.some(a => a.includes(q))
            ) {
                results.push({
                    id: `emoji-${entry.shortcode}`,
                    label: entry.emoji,
                    description: entry.name,
                    category: entry.category,
                    shortcode: `:${entry.shortcode}:`
                });
            }
        }

        return results.slice(0, 50); // Cap results for performance
    }

    onSelect(item: AutocompleteItem): InputAction {
        // Record usage for LRU
        const shortcode = item.shortcode.replace(/:/g, '');
        this.lru.recordUsage(shortcode);

        // Insert the shortcode text (e.g., ":smile:")
        return {type: 'insert', text: item.shortcode};
    }
}
