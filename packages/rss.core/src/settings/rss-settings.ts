import {
  SettingsRegistry,
  defineSection,
  defineField,
} from '@refinio/settings.core';

export function registerRssSettings(): void {
  SettingsRegistry.registerSection(
    defineSection({
      id: 'rss',
      name: 'RSS Feeds',
      module: 'rss.core',
      order: 32, // Between network (30) and memory (35)
      fields: [
        defineField({
          key: 'feeds',
          type: 'custom',
          label: 'Feeds',
          description: 'Configured RSS feed sources',
          default: [],
        }),
        defineField({
          key: 'fetchOnStartup',
          type: 'boolean',
          label: 'Fetch on Startup',
          description: 'Automatically fetch all enabled feeds when the app starts',
          default: true,
        }),
        defineField({
          key: 'maxItemsPerFetch',
          type: 'number',
          label: 'Max Items per Fetch',
          description: 'Maximum number of new items to ingest per feed per fetch',
          default: 50,
          min: 1,
          max: 200,
        }),
      ],
    })
  );
}
