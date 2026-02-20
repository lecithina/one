// packages/lama.ui/src/providers/emoji/EmojiLRU.ts

const LRU_KEY = 'lama:emoji-lru';
const MAX_LRU = 24;

/**
 * Tracks recently used emoji in localStorage.
 * Future: migrate to ONE.core for cross-device sync.
 */
export class EmojiLRU {
    private entries: string[] = [];

    constructor() {
        this.load();
    }

    private load(): void {
        try {
            const stored = localStorage.getItem(LRU_KEY);
            if (stored) {
                this.entries = JSON.parse(stored);
            }
        } catch {
            this.entries = [];
        }
    }

    private save(): void {
        try {
            localStorage.setItem(LRU_KEY, JSON.stringify(this.entries));
        } catch {
            // Storage full or unavailable
        }
    }

    /** Record usage of a shortcode. Moves it to the front. */
    recordUsage(shortcode: string): void {
        this.entries = this.entries.filter(s => s !== shortcode);
        this.entries.unshift(shortcode);
        if (this.entries.length > MAX_LRU) {
            this.entries = this.entries.slice(0, MAX_LRU);
        }
        this.save();
    }

    /** Get recently used shortcodes, most recent first. */
    getRecent(): string[] {
        return [...this.entries];
    }
}
