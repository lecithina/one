/**
 * Configuration for a single RSS feed, persisted in settings.
 */
export interface RssFeedConfig {
  /** Feed URL */
  url: string;
  /** User override for topic name (falls back to feed title) */
  label?: string;
  /** Whether this feed is active */
  enabled: boolean;
  /** Topic ID for this feed's conversation (set after first ingest) */
  topicId?: string;
  /** Person ID hash of the feed's AI contact (set after first ingest) */
  feedPersonId?: string;
  /** GUID of the last ingested item (for dedup) */
  lastItemGuid?: string;
  /** Timestamp of last successful fetch */
  lastFetchedAt?: number;
}

/**
 * Global RSS settings stored in SettingsRegistry.
 */
export interface RssSettings {
  feeds: RssFeedConfig[];
  fetchOnStartup: boolean;
  maxItemsPerFetch: number;
}

/**
 * A single parsed feed item (normalized from RSS/Atom/RDF).
 */
export interface ParsedFeedItem {
  title: string;
  description: string;
  link: string;
  guid: string;
  pubDate: string;
  author?: string;
  categories?: string[];
}

/**
 * A parsed feed with channel metadata and items.
 */
export interface ParsedFeed {
  title: string;
  description: string;
  link: string;
  items: ParsedFeedItem[];
}

/**
 * Result of ingesting a single feed.
 */
export interface IngestResult {
  url: string;
  newItems: number;
  error?: string;
}

/**
 * Default RSS settings.
 */
export const DEFAULT_RSS_SETTINGS: RssSettings = {
  feeds: [],
  fetchOnStartup: true,
  maxItemsPerFetch: 50,
};
