// packages/lama.ui/src/providers/icons/icon-data.ts

export interface IconEntry {
    /** Icon name in lucide (e.g., "home", "settings") */
    name: string;
    /** Category for grouping */
    category: string;
    /** Search tags */
    tags: string[];
}

/**
 * Commonly used Lucide icons available for message insertion.
 * Uses the :icon-<name>: shortcode format.
 */
export const ICON_DATA: IconEntry[] = [
    // Navigation
    {name: 'home', category: 'Navigation', tags: ['house']},
    {name: 'arrow-left', category: 'Navigation', tags: ['back']},
    {name: 'arrow-right', category: 'Navigation', tags: ['forward', 'next']},
    {name: 'external-link', category: 'Navigation', tags: ['url', 'open']},
    {name: 'search', category: 'Navigation', tags: ['find', 'magnifying']},

    // Actions
    {name: 'check', category: 'Actions', tags: ['done', 'complete', 'yes']},
    {name: 'x', category: 'Actions', tags: ['close', 'cancel', 'no']},
    {name: 'plus', category: 'Actions', tags: ['add', 'new', 'create']},
    {name: 'minus', category: 'Actions', tags: ['remove', 'subtract']},
    {name: 'edit', category: 'Actions', tags: ['pencil', 'modify']},
    {name: 'trash', category: 'Actions', tags: ['delete', 'remove']},
    {name: 'copy', category: 'Actions', tags: ['duplicate', 'clipboard']},
    {name: 'download', category: 'Actions', tags: ['save']},
    {name: 'upload', category: 'Actions', tags: ['send']},
    {name: 'share', category: 'Actions', tags: ['forward']},

    // Communication
    {name: 'mail', category: 'Communication', tags: ['email', 'message']},
    {name: 'message-circle', category: 'Communication', tags: ['chat', 'comment']},
    {name: 'phone', category: 'Communication', tags: ['call']},
    {name: 'video', category: 'Communication', tags: ['camera', 'meeting']},
    {name: 'bell', category: 'Communication', tags: ['notification', 'alert']},

    // Status
    {name: 'alert-triangle', category: 'Status', tags: ['warning', 'caution']},
    {name: 'alert-circle', category: 'Status', tags: ['error', 'info']},
    {name: 'check-circle', category: 'Status', tags: ['success', 'approved']},
    {name: 'clock', category: 'Status', tags: ['time', 'pending', 'wait']},
    {name: 'loader', category: 'Status', tags: ['loading', 'spinner']},

    // Content
    {name: 'file', category: 'Content', tags: ['document']},
    {name: 'folder', category: 'Content', tags: ['directory']},
    {name: 'image', category: 'Content', tags: ['photo', 'picture']},
    {name: 'code', category: 'Content', tags: ['programming', 'development']},
    {name: 'terminal', category: 'Content', tags: ['console', 'command']},
    {name: 'database', category: 'Content', tags: ['storage', 'data']},
    {name: 'globe', category: 'Content', tags: ['web', 'internet', 'world']},

    // Settings
    {name: 'settings', category: 'Settings', tags: ['gear', 'config']},
    {name: 'lock', category: 'Settings', tags: ['secure', 'private']},
    {name: 'unlock', category: 'Settings', tags: ['open', 'public']},
    {name: 'key', category: 'Settings', tags: ['password', 'access']},
    {name: 'shield', category: 'Settings', tags: ['security', 'protect']},
    {name: 'user', category: 'Settings', tags: ['person', 'profile']},
    {name: 'users', category: 'Settings', tags: ['group', 'team']}
];
