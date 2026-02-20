import type {
  RssFeedConfig,
  RssSettings,
  ParsedFeed,
  ParsedFeedItem,
  IngestResult,
} from '../types.js';
import { RssIngestService } from '../services/RssIngestService.js';

/**
 * Callback to create a topic for a feed and return its ID.
 * Receives the feed URL, display name, and feed person ID.
 * Returns { topicId, feedPersonId }.
 */
export type CreateFeedTopicFn = (
  feedUrl: string,
  displayName: string,
) => Promise<{ topicId: string; feedPersonId: string }>;

/**
 * Callback to post a message to a feed's topic.
 */
export type PostFeedMessageFn = (
  topicId: string,
  feedPersonId: string,
  content: string,
) => Promise<void>;

/**
 * Optional callback invoked after each RSS item is posted.
 * Used to feed ingested content into downstream pipelines (e.g. glue rewrite).
 */
export type OnItemIngestedFn = (item: {
  sourceUrl: string;
  sourceTitle: string;
  originalContent: string;
}) => void;

/**
 * Reads/writes RSS settings.
 */
export interface RssSettingsAccessor {
  get(): Promise<RssSettings>;
  update(settings: Partial<RssSettings>): Promise<void>;
}

export class RssFeedManager {
  private ingestService = new RssIngestService();
  private initialized = false;

  constructor(
    private settingsAccessor: RssSettingsAccessor,
    private createFeedTopic: CreateFeedTopicFn,
    private postFeedMessage: PostFeedMessageFn,
    private onItemIngested?: OnItemIngestedFn,
  ) {}

  /**
   * Initialize: load settings and optionally fetch on startup.
   */
  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const settings = await this.settingsAccessor.get();
    if (settings.fetchOnStartup) {
      const enabled = settings.feeds.filter((f) => f.enabled);
      if (enabled.length > 0) {
        console.log(`[RssFeedManager] Fetching ${enabled.length} feeds on startup`);
        await this.refreshAll();
      }
    }
  }

  async getFeeds(): Promise<RssFeedConfig[]> {
    const settings = await this.settingsAccessor.get();
    return settings.feeds;
  }

  async addFeed(url: string, label?: string): Promise<RssFeedConfig[]> {
    const settings = await this.settingsAccessor.get();
    const exists = settings.feeds.some((f) => f.url === url);
    if (exists) {
      throw new Error(`Feed already exists: ${url}`);
    }

    const newFeed: RssFeedConfig = {
      url,
      label,
      enabled: true,
    };

    const updatedFeeds = [...settings.feeds, newFeed];
    await this.settingsAccessor.update({ feeds: updatedFeeds });
    return updatedFeeds;
  }

  async removeFeed(url: string): Promise<RssFeedConfig[]> {
    const settings = await this.settingsAccessor.get();
    const updatedFeeds = settings.feeds.filter((f) => f.url !== url);
    await this.settingsAccessor.update({ feeds: updatedFeeds });
    return updatedFeeds;
  }

  async toggleFeed(url: string, enabled: boolean): Promise<RssFeedConfig[]> {
    const settings = await this.settingsAccessor.get();
    const updatedFeeds = settings.feeds.map((f) =>
      f.url === url ? { ...f, enabled } : f,
    );
    await this.settingsAccessor.update({ feeds: updatedFeeds });
    return updatedFeeds;
  }

  async updateFeedLabel(url: string, label: string): Promise<RssFeedConfig[]> {
    const settings = await this.settingsAccessor.get();
    const updatedFeeds = settings.feeds.map((f) =>
      f.url === url ? { ...f, label: label || undefined } : f,
    );
    await this.settingsAccessor.update({ feeds: updatedFeeds });
    return updatedFeeds;
  }

  async refreshFeed(url: string): Promise<IngestResult> {
    const settings = await this.settingsAccessor.get();
    const feedConfig = settings.feeds.find((f) => f.url === url);
    if (!feedConfig) {
      throw new Error(`Feed not found: ${url}`);
    }

    return this.ingestFeed(feedConfig, settings.maxItemsPerFetch);
  }

  async refreshAll(): Promise<IngestResult[]> {
    const settings = await this.settingsAccessor.get();
    const enabled = settings.feeds.filter((f) => f.enabled);

    const results = await Promise.all(
      enabled.map((feed) => this.ingestFeed(feed, settings.maxItemsPerFetch)),
    );

    return results;
  }

  private async ingestFeed(
    feedConfig: RssFeedConfig,
    maxItems: number,
  ): Promise<IngestResult> {
    try {
      const parsed = await this.ingestService.fetchFeed(feedConfig.url);

      // Filter to new items only (dedup by guid)
      const newItems = this.filterNewItems(parsed, feedConfig, maxItems);

      if (newItems.length === 0) {
        return { url: feedConfig.url, newItems: 0 };
      }

      // Ensure topic exists
      const displayName = feedConfig.label ?? parsed.title;
      let topicId = feedConfig.topicId;
      let feedPersonId = feedConfig.feedPersonId;

      if (!topicId || !feedPersonId) {
        const result = await this.createFeedTopic(feedConfig.url, displayName);
        topicId = result.topicId;
        feedPersonId = result.feedPersonId;
      }

      // Post new items oldest-first (chronological order)
      const reversed = [...newItems].reverse();
      for (const item of reversed) {
        const content = this.formatItemAsMessage(item);
        await this.postFeedMessage(topicId, feedPersonId, content);

        if (this.onItemIngested) {
          this.onItemIngested({
            sourceUrl: item.link || feedConfig.url,
            sourceTitle: item.title || displayName,
            originalContent: this.formatItemAsMessage(item),
          });
        }
      }

      // Update feed config with latest state
      const lastItem = newItems[0]; // newest item (original order)
      await this.updateFeedConfig(feedConfig.url, {
        topicId,
        feedPersonId,
        lastItemGuid: lastItem.guid,
        lastFetchedAt: Date.now(),
      });

      console.log(
        `[RssFeedManager] Ingested ${newItems.length} items from ${displayName}`,
      );

      return { url: feedConfig.url, newItems: newItems.length };
    } catch (error: any) {
      console.error(
        `[RssFeedManager] Failed to ingest ${feedConfig.url}:`,
        error.message,
      );
      return { url: feedConfig.url, newItems: 0, error: error.message };
    }
  }

  private filterNewItems(
    parsed: ParsedFeed,
    feedConfig: RssFeedConfig,
    maxItems: number,
  ): ParsedFeedItem[] {
    const items = parsed.items;

    if (!feedConfig.lastItemGuid) {
      // First fetch: take up to maxItems
      return items.slice(0, maxItems);
    }

    // Walk items until we hit the last known guid
    const newItems: typeof items = [];
    for (const item of items) {
      if (item.guid === feedConfig.lastItemGuid) break;
      newItems.push(item);
      if (newItems.length >= maxItems) break;
    }

    // Fallback: if guid not found (feed restructured), use timestamp
    if (newItems.length === items.length && feedConfig.lastFetchedAt) {
      return items
        .filter((item) => {
          const itemDate = new Date(item.pubDate).getTime();
          return !isNaN(itemDate) && itemDate > feedConfig.lastFetchedAt!;
        })
        .slice(0, maxItems);
    }

    return newItems;
  }

  private formatItemAsMessage(item: ParsedFeedItem): string {
    const parts: string[] = [];

    if (item.title) {
      parts.push(`**${item.title}**`);
    }

    if (item.description) {
      // Strip HTML tags for clean message text
      const cleanText = item.description.replace(/<[^>]*>/g, '').trim();
      if (cleanText) {
        parts.push(cleanText);
      }
    }

    if (item.link) {
      parts.push(`[Read more](${item.link})`);
    }

    return parts.join('\n\n');
  }

  private async updateFeedConfig(
    url: string,
    updates: Partial<RssFeedConfig>,
  ): Promise<void> {
    const settings = await this.settingsAccessor.get();
    const updatedFeeds = settings.feeds.map((f) =>
      f.url === url ? { ...f, ...updates } : f,
    );
    await this.settingsAccessor.update({ feeds: updatedFeeds });
  }
}
