// packages/lama.ui/src/providers/CommandProvider.ts
import {CommandRegistry} from '@refinio/chat.core/services/CommandRegistry.js';
import type {
    AutocompleteProvider,
    AutocompleteItem,
    InputAction
} from '@refinio/chat.core/types/Autocomplete.js';

const CATEGORY_ICONS: Record<string, string> = {
    chat: '\u{1F4AC}',
    topic: '\u{1F4CB}',
    user: '\u{1F464}',
    system: '\u2699\uFE0F',
    custom: '\u26A1'
};

/**
 * Provides slash command autocomplete results from the CommandRegistry.
 */
export class CommandProvider implements AutocompleteProvider {
    trigger = '/';
    priority = 0;

    getResults(query: string): AutocompleteItem[] {
        const registry = CommandRegistry.instance;
        const commands = query
            ? registry.search(query)
            : registry.getAllCommands();

        return commands.map(cmd => ({
            id: `cmd-${cmd.name}`,
            label: `/${cmd.name}`,
            description: cmd.description,
            icon: CATEGORY_ICONS[cmd.category] ?? '\u26A1',
            category: cmd.category,
            shortcode: `/${cmd.name}`
        }));
    }

    onSelect(item: AutocompleteItem): InputAction {
        // Replace the entire input with the command + trailing space
        return {type: 'replace', text: `${item.shortcode} `};
    }
}
