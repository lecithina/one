import { SettingsRegistry, defineSection, defineField } from '../registry/SettingsRegistry.js';

export type SubscriptionTier = 'free' | 'user' | 'seller';

export interface SubscriptionSettings {
    /** Current subscription tier */
    tier: SubscriptionTier;
    /** Display name (reserved name on glue.one) */
    displayName: string;
    /** Whether the name is held pending SEPA payment */
    holdActive: boolean;
    /** Hold start timestamp (0 = no hold) */
    holdStart: number;
    /** Subscription valid until timestamp */
    validUntil: number;
    /** SEPA bank transfer reference code */
    transferReference: string;
    /** JSON certificate for name reservation */
    certificate: string;
    /** User's IBAN for SEPA Direct Debit */
    iban: string;
    /** Name on the bank account (defaults to displayName) */
    accountHolder: string;
}

/** Hold window: 7 days for SEPA transfer to clear */
const HOLD_DAYS = 7;
const HOLD_MS = HOLD_DAYS * 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_TIERS = [
    { value: 'free', label: 'Free (Session Only)' },
    { value: 'user', label: 'User (\u20AC10/year)' },
    { value: 'seller', label: 'Seller (\u20AC100/year)' },
] as const;

export const DEFAULT_SUBSCRIPTION_SETTINGS: SubscriptionSettings = {
    tier: 'free',
    displayName: '',
    holdActive: false,
    holdStart: 0,
    validUntil: 0,
    transferReference: '',
    certificate: '',
    iban: '',
    accountHolder: '',
};

export const SubscriptionSettingsSection = defineSection({
    id: 'subscription',
    name: 'Subscription & Identity',
    module: 'settings.core',
    order: 10, // High priority — identity is fundamental
    fields: [
        defineField({
            key: 'tier',
            type: 'select',
            label: 'Subscription Tier',
            description: 'Your current identity tier on glue.one',
            default: 'free',
            options: [...SUBSCRIPTION_TIERS],
        }),
        defineField({
            key: 'displayName',
            type: 'string',
            label: 'Reserved Name',
            description: 'Your reserved name on glue.one',
            default: '',
        }),
        defineField({
            key: 'holdActive',
            type: 'boolean',
            label: 'Hold Active',
            description: 'Whether a 7-day payment hold is active for this name',
            default: false,
        }),
        defineField({
            key: 'holdStart',
            type: 'number',
            label: 'Hold Start',
            description: 'Timestamp when payment hold began',
            default: 0,
        }),
        defineField({
            key: 'validUntil',
            type: 'number',
            label: 'Valid Until',
            description: 'Timestamp when subscription expires',
            default: 0,
        }),
        defineField({
            key: 'transferReference',
            type: 'string',
            label: 'Transfer Reference',
            description: 'SEPA bank transfer reference code',
            default: '',
        }),
        defineField({
            key: 'certificate',
            type: 'string',
            label: 'Certificate',
            description: 'JSON certificate for name reservation',
            default: '',
        }),
        defineField({
            key: 'iban',
            type: 'string',
            label: 'IBAN',
            description: 'IBAN for SEPA Direct Debit (Lastschrift)',
            default: '',
        }),
        defineField({
            key: 'accountHolder',
            type: 'string',
            label: 'Account Holder',
            description: 'Name on the bank account',
            default: '',
        }),
    ],
});

export function registerSubscriptionSettings(): void {
    SettingsRegistry.registerSection(SubscriptionSettingsSection);
}

/** Check if the 7-day payment hold has expired */
export function isHoldExpired(settings: SubscriptionSettings): boolean {
    if (!settings.holdActive || settings.holdStart === 0) return false;
    return Date.now() > settings.holdStart + HOLD_MS;
}

/** Check if subscription is currently active (paid, not just held) */
export function isSubscriptionActive(settings: SubscriptionSettings): boolean {
    if (settings.tier === 'free') return false;
    return settings.validUntil > Date.now();
}

/** Check if name is currently held (pending payment) */
export function isNameHeld(settings: SubscriptionSettings): boolean {
    return settings.holdActive && !isHoldExpired(settings);
}

/** Get days remaining on hold or subscription */
export function getDaysRemaining(settings: SubscriptionSettings): number {
    if (settings.holdActive && !isHoldExpired(settings)) {
        const expiresAt = settings.holdStart + HOLD_MS;
        return Math.max(0, Math.ceil((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
    }
    if (settings.validUntil > Date.now()) {
        return Math.max(0, Math.ceil((settings.validUntil - Date.now()) / (24 * 60 * 60 * 1000)));
    }
    return 0;
}

/** Generate a transfer reference code from display name */
export function generateTransferReference(displayName: string): string {
    const short = Math.random().toString(36).substring(2, 6);
    const clean = displayName.toLowerCase().replace(/[^a-z0-9]/g, '');
    return `glue-${clean}-${short}`;
}
