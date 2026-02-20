// packages/lama.ui/src/utils/emoji-renderer.ts
import {getEmojiByShortcode} from '../providers/emoji/emoji-data';

/**
 * Regex to match :shortcode: patterns in text.
 * Matches alphanumeric, underscore, hyphen between colons.
 */
const SHORTCODE_REGEX = /:([a-zA-Z0-9_+-]+):/g;

/**
 * Convert :shortcodes: in text to emoji characters for display.
 * Used by the markdown renderer.
 *
 * Returns the text with shortcodes replaced by their emoji characters.
 * Unknown shortcodes are left as-is.
 */
export function replaceShortcodes(text: string): string {
    return text.replace(SHORTCODE_REGEX, (match, shortcode: string) => {
        // Check for icon shortcodes (don't replace, handled separately)
        if (shortcode.startsWith('icon-')) {
            return match;
        }

        const entry = getEmojiByShortcode(shortcode);
        if (entry) {
            return entry.emoji;
        }

        // Unknown shortcode, leave as-is
        return match;
    });
}

/**
 * Check if a shortcode is a known icon shortcode.
 */
export function isIconShortcode(shortcode: string): boolean {
    return shortcode.startsWith('icon-');
}

/**
 * Get the Lucide icon name from an icon shortcode.
 * e.g., "icon-home" -> "home"
 */
export function getIconName(shortcode: string): string {
    return shortcode.replace(/^icon-/, '');
}
