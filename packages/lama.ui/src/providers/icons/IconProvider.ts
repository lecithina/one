// packages/lama.ui/src/providers/icons/IconProvider.ts
import type {
    AutocompleteProvider,
    AutocompleteItem,
    InputAction
} from '@refinio/chat.core/types/Autocomplete.js';
import {ICON_DATA} from './icon-data';

/**
 * Autocomplete provider for Lucide icons.
 * Shares the ":" trigger with EmojiProvider.
 * Uses :icon-<name>: shortcode format.
 */
export class IconProvider implements AutocompleteProvider {
    trigger = ':';
    priority = 10; // After emoji

    getResults(query: string): AutocompleteItem[] {
        const q = query.toLowerCase();

        // Only match if query starts with "icon-" or is searching icon terms
        const isIconPrefix = q.startsWith('icon-') || q.startsWith('icon');
        const iconQuery = isIconPrefix
            ? q.replace(/^icon-?/, '')
            : q;

        const results: AutocompleteItem[] = [];

        for (const icon of ICON_DATA) {
            const nameMatches = icon.name.includes(iconQuery);
            const tagMatches = icon.tags.some(t => t.includes(iconQuery));

            if (isIconPrefix ? (nameMatches || tagMatches) : false) {
                results.push({
                    id: `icon-${icon.name}`,
                    label: icon.name,
                    description: icon.tags.join(', '),
                    category: `Icons - ${icon.category}`,
                    shortcode: `:icon-${icon.name}:`
                });
            }
        }

        return results.slice(0, 20);
    }

    onSelect(item: AutocompleteItem): InputAction {
        return {type: 'insert', text: item.shortcode};
    }
}
