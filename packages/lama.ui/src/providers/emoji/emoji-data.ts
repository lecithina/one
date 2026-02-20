// packages/lama.ui/src/providers/emoji/emoji-data.ts

export interface EmojiEntry {
    /** Unicode emoji character(s) */
    emoji: string;
    /** GFM-compatible shortcode (without colons) */
    shortcode: string;
    /** Human-readable name */
    name: string;
    /** Category for grouping */
    category: string;
    /** Common aliases */
    aliases?: string[];
}

/**
 * Core emoji dataset. Covers the most commonly used emoji.
 * Organized by category for the picker UI.
 */
export const EMOJI_DATA: EmojiEntry[] = [
    // Smileys & Emotion
    {emoji: '\u{1F600}', shortcode: 'grinning', name: 'Grinning Face', category: 'Smileys'},
    {emoji: '\u{1F603}', shortcode: 'smiley', name: 'Smiley', category: 'Smileys'},
    {emoji: '\u{1F604}', shortcode: 'smile', name: 'Smile', category: 'Smileys'},
    {emoji: '\u{1F601}', shortcode: 'grin', name: 'Grin', category: 'Smileys'},
    {emoji: '\u{1F606}', shortcode: 'laughing', name: 'Laughing', category: 'Smileys', aliases: ['satisfied']},
    {emoji: '\u{1F605}', shortcode: 'sweat_smile', name: 'Sweat Smile', category: 'Smileys'},
    {emoji: '\u{1F923}', shortcode: 'rofl', name: 'Rolling on the Floor Laughing', category: 'Smileys'},
    {emoji: '\u{1F602}', shortcode: 'joy', name: 'Face with Tears of Joy', category: 'Smileys'},
    {emoji: '\u{1F642}', shortcode: 'slightly_smiling_face', name: 'Slightly Smiling', category: 'Smileys'},
    {emoji: '\u{1F609}', shortcode: 'wink', name: 'Winking Face', category: 'Smileys'},
    {emoji: '\u{1F60A}', shortcode: 'blush', name: 'Smiling with Smiling Eyes', category: 'Smileys'},
    {emoji: '\u{1F607}', shortcode: 'innocent', name: 'Smiling with Halo', category: 'Smileys'},
    {emoji: '\u{1F60D}', shortcode: 'heart_eyes', name: 'Heart Eyes', category: 'Smileys'},
    {emoji: '\u{1F929}', shortcode: 'star_struck', name: 'Star-Struck', category: 'Smileys'},
    {emoji: '\u{1F618}', shortcode: 'kissing_heart', name: 'Kissing Heart', category: 'Smileys'},
    {emoji: '\u{1F61C}', shortcode: 'stuck_out_tongue_winking_eye', name: 'Tongue Wink', category: 'Smileys'},
    {emoji: '\u{1F914}', shortcode: 'thinking', name: 'Thinking Face', category: 'Smileys'},
    {emoji: '\u{1F917}', shortcode: 'hugs', name: 'Hugging Face', category: 'Smileys'},
    {emoji: '\u{1F60E}', shortcode: 'sunglasses', name: 'Sunglasses', category: 'Smileys'},
    {emoji: '\u{1F622}', shortcode: 'cry', name: 'Crying Face', category: 'Smileys'},
    {emoji: '\u{1F62D}', shortcode: 'sob', name: 'Loudly Crying', category: 'Smileys'},
    {emoji: '\u{1F624}', shortcode: 'triumph', name: 'Huffing', category: 'Smileys'},
    {emoji: '\u{1F621}', shortcode: 'rage', name: 'Angry Face', category: 'Smileys'},
    {emoji: '\u{1F92F}', shortcode: 'exploding_head', name: 'Exploding Head', category: 'Smileys'},
    {emoji: '\u{1F631}', shortcode: 'scream', name: 'Screaming', category: 'Smileys'},
    {emoji: '\u{1F97A}', shortcode: 'pleading_face', name: 'Pleading Face', category: 'Smileys'},
    {emoji: '\u{1F634}', shortcode: 'sleeping', name: 'Sleeping Face', category: 'Smileys'},

    // Gestures & People
    {emoji: '\u{1F44D}', shortcode: 'thumbsup', name: 'Thumbs Up', category: 'Gestures', aliases: ['+1']},
    {emoji: '\u{1F44E}', shortcode: 'thumbsdown', name: 'Thumbs Down', category: 'Gestures', aliases: ['-1']},
    {emoji: '\u{1F44B}', shortcode: 'wave', name: 'Waving Hand', category: 'Gestures'},
    {emoji: '\u{1F91D}', shortcode: 'handshake', name: 'Handshake', category: 'Gestures'},
    {emoji: '\u{1F44F}', shortcode: 'clap', name: 'Clapping Hands', category: 'Gestures'},
    {emoji: '\u{1F64F}', shortcode: 'pray', name: 'Folded Hands', category: 'Gestures'},
    {emoji: '\u{1F4AA}', shortcode: 'muscle', name: 'Flexed Biceps', category: 'Gestures'},
    {emoji: '\u270C\uFE0F', shortcode: 'v', name: 'Victory Hand', category: 'Gestures'},
    {emoji: '\u{1F91E}', shortcode: 'crossed_fingers', name: 'Crossed Fingers', category: 'Gestures'},
    {emoji: '\u{1FAE1}', shortcode: 'saluting_face', name: 'Saluting', category: 'Gestures'},

    // Hearts & Symbols
    {emoji: '\u2764\uFE0F', shortcode: 'heart', name: 'Red Heart', category: 'Symbols'},
    {emoji: '\u{1F494}', shortcode: 'broken_heart', name: 'Broken Heart', category: 'Symbols'},
    {emoji: '\u{1F525}', shortcode: 'fire', name: 'Fire', category: 'Symbols'},
    {emoji: '\u2B50', shortcode: 'star', name: 'Star', category: 'Symbols'},
    {emoji: '\u2728', shortcode: 'sparkles', name: 'Sparkles', category: 'Symbols'},
    {emoji: '\u{1F4AF}', shortcode: '100', name: 'Hundred Points', category: 'Symbols'},
    {emoji: '\u2705', shortcode: 'white_check_mark', name: 'Check Mark', category: 'Symbols'},
    {emoji: '\u274C', shortcode: 'x', name: 'Cross Mark', category: 'Symbols'},
    {emoji: '\u26A0\uFE0F', shortcode: 'warning', name: 'Warning', category: 'Symbols'},
    {emoji: '\u{1F4A1}', shortcode: 'bulb', name: 'Light Bulb', category: 'Symbols'},
    {emoji: '\u{1F389}', shortcode: 'tada', name: 'Party Popper', category: 'Symbols'},
    {emoji: '\u{1F38A}', shortcode: 'confetti_ball', name: 'Confetti Ball', category: 'Symbols'},

    // Objects & Tech
    {emoji: '\u{1F680}', shortcode: 'rocket', name: 'Rocket', category: 'Objects'},
    {emoji: '\u{1F4BB}', shortcode: 'computer', name: 'Laptop', category: 'Objects'},
    {emoji: '\u{1F4F1}', shortcode: 'iphone', name: 'Phone', category: 'Objects'},
    {emoji: '\u{1F527}', shortcode: 'wrench', name: 'Wrench', category: 'Objects'},
    {emoji: '\u{1F511}', shortcode: 'key', name: 'Key', category: 'Objects'},
    {emoji: '\u{1F4DD}', shortcode: 'memo', name: 'Memo', category: 'Objects'},
    {emoji: '\u{1F4CE}', shortcode: 'paperclip', name: 'Paperclip', category: 'Objects'},
    {emoji: '\u{1F517}', shortcode: 'link', name: 'Link', category: 'Objects'},
    {emoji: '\u{1F4E6}', shortcode: 'package', name: 'Package', category: 'Objects'},
    {emoji: '\u{1F5C2}\uFE0F', shortcode: 'card_index_dividers', name: 'Card Index Dividers', category: 'Objects'},

    // Nature & Animals
    {emoji: '\u{1F41B}', shortcode: 'bug', name: 'Bug', category: 'Nature'},
    {emoji: '\u{1F30D}', shortcode: 'earth_africa', name: 'Globe', category: 'Nature'},
    {emoji: '\u{1F308}', shortcode: 'rainbow', name: 'Rainbow', category: 'Nature'},
    {emoji: '\u2600\uFE0F', shortcode: 'sunny', name: 'Sun', category: 'Nature'},
    {emoji: '\u{1F319}', shortcode: 'crescent_moon', name: 'Crescent Moon', category: 'Nature'},

    // Food & Drink
    {emoji: '\u2615', shortcode: 'coffee', name: 'Hot Beverage', category: 'Food'},
    {emoji: '\u{1F355}', shortcode: 'pizza', name: 'Pizza', category: 'Food'},
    {emoji: '\u{1F37A}', shortcode: 'beer', name: 'Beer', category: 'Food'},
    {emoji: '\u{1F382}', shortcode: 'birthday', name: 'Birthday Cake', category: 'Food'}
];

/**
 * Build a lookup map from shortcode to emoji entry.
 */
const shortcodeMap = new Map<string, EmojiEntry>();
for (const entry of EMOJI_DATA) {
    shortcodeMap.set(entry.shortcode, entry);
    if (entry.aliases) {
        for (const alias of entry.aliases) {
            shortcodeMap.set(alias, entry);
        }
    }
}

/**
 * Look up an emoji by shortcode (without colons).
 */
export function getEmojiByShortcode(shortcode: string): EmojiEntry | undefined {
    return shortcodeMap.get(shortcode);
}

/**
 * Get all emoji entries.
 */
export function getAllEmoji(): EmojiEntry[] {
    return EMOJI_DATA;
}
