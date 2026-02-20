import { SettingsRegistry, defineSection, defineField } from '../registry/SettingsRegistry.js';

export interface GlueSettings {
    /** SHA256IdHash of the Person identity used for public messages on glue.one. Empty = use main identity. */
    publicationIdentity: string;
    /** URL of the glue.one lama.headless server for auto-pairing. */
    serverUrl: string;
    /** Whether this instance has already paired with the glue.one server. */
    gluePaired: boolean;
    /** Case-preserved display name for the glue.one identity (e.g. "Alice"). */
    glueDisplayName: string;
}

export const DEFAULT_GLUE_SETTINGS: GlueSettings = {
    publicationIdentity: '',
    serverUrl: 'https://api.glue.one',
    gluePaired: false,
    glueDisplayName: '',
};

export const GlueSettingsSection = defineSection({
    id: 'glue',
    name: 'glue.one',
    module: 'settings.core',
    order: 15, // After subscription (10), before other modules
    fields: [
        defineField({
            key: 'publicationIdentity',
            type: 'string',
            label: 'Publication Identity',
            description: 'Identity used as author for public messages. Leave empty to use your main identity.',
            default: '',
        }),
        defineField({
            key: 'serverUrl',
            type: 'string',
            label: 'Server URL',
            description: 'URL of the glue.one lama.headless server for auto-pairing.',
            default: 'https://api.glue.one',
        }),
        defineField({
            key: 'gluePaired',
            type: 'boolean',
            label: 'Paired with Server',
            description: 'Whether this instance has already paired with the glue.one server.',
            default: false,
        }),
        defineField({
            key: 'glueDisplayName',
            type: 'string',
            label: 'Display Name',
            description: 'Case-preserved display name for the glue.one identity.',
            default: '',
        }),
    ],
});

export function registerGlueSettings(): void {
    SettingsRegistry.registerSection(GlueSettingsSection);
}
