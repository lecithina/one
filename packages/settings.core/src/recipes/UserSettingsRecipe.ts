/**
 * UserSettingsRecipe - ONE.core recipe for storing user settings
 *
 * This recipe enables CHUM sync for user settings across devices.
 * Settings categories are stored as separate JSON fields for independent versioning.
 *
 * Note: API keys are NOT stored in this recipe - they're kept in
 * PropertyTreeStore for encrypted local-only storage.
 */

/**
 * ONE.core versioned object for UserSettings
 *
 * Each category is stored as a separate JSON string to allow:
 * - Independent versioning per category
 * - Efficient sync (only changed categories need transfer)
 * - Schema evolution per category
 */
export interface UserSettingsObject {
    $type$: 'UserSettings';
    userEmail: string;
    instanceId?: string;
    updatedAt: number;
    // Core required categories (JSON strings)
    aiJson: string;
    uiJson: string;
    proposalsJson: string;
    // Optional categories (may not exist on all platforms)
    deviceJson?: string;
    networkJson?: string;
    privacyJson?: string;
    chatJson?: string;
    // Platform-specific categories
    electronJson?: string;
    iosJson?: string;
    browserJson?: string;
}

/**
 * ONE.core recipe definition for UserSettings
 *
 * Uses string fields for nested JSON to avoid complex recipe rules
 * while maintaining CHUM sync capability.
 */
export const UserSettingsRecipe = {
    $type$: 'Recipe' as const,
    name: 'UserSettings',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^UserSettings$/ },
        },
        // User email as ID field
        {
            itemprop: 'userEmail',
            itemtype: { type: 'string' },
            isId: true,
        },
        // Instance identifier
        {
            itemprop: 'instanceId',
            optional: true,
            itemtype: { type: 'string' },
        },
        // Timestamp
        {
            itemprop: 'updatedAt',
            itemtype: { type: 'number' },
        },
        // Core categories (JSON strings)
        {
            itemprop: 'aiJson',
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'uiJson',
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'proposalsJson',
            itemtype: { type: 'string' },
        },
        // Optional categories
        {
            itemprop: 'deviceJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'networkJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'privacyJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'chatJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        // Platform-specific
        {
            itemprop: 'electronJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'iosJson',
            optional: true,
            itemtype: { type: 'string' },
        },
        {
            itemprop: 'browserJson',
            optional: true,
            itemtype: { type: 'string' },
        },
    ],
};

/**
 * Type guard to check if an object is a UserSettingsObject
 */
export function isUserSettingsObject(obj: unknown): obj is UserSettingsObject {
    if (!obj || typeof obj !== 'object') return false;
    const candidate = obj as Record<string, unknown>;
    return (
        candidate.$type$ === 'UserSettings' &&
        typeof candidate.userEmail === 'string' &&
        typeof candidate.updatedAt === 'number' &&
        typeof candidate.aiJson === 'string' &&
        typeof candidate.uiJson === 'string' &&
        typeof candidate.proposalsJson === 'string'
    );
}
