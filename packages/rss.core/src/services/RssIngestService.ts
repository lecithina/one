import { readFeed } from 'reallysimple';
import type { Feed, FeedItem } from 'reallysimple';
import type { ParsedFeed, ParsedFeedItem } from '../types.js';

/**
 * Service that fetches and parses RSS/Atom/RDF feeds using reallysimple.
 * Node.js only (reallysimple uses Node HTTP).
 */
export class RssIngestService {
  /**
   * Fetch and parse a feed from a URL.
   * @throws Error if fetch or parse fails.
   */
  async fetchFeed(url: string): Promise<ParsedFeed> {
    const feed = await this.readFeedAsync(url);
    return this.normalizeFeed(feed);
  }

  private readFeedAsync(url: string): Promise<Feed> {
    return new Promise((resolve, reject) => {
      readFeed(url, (err: Error | null, feed: Feed) => {
        if (err) {
          reject(new Error(`Failed to fetch feed ${url}: ${err.message}`));
        } else {
          resolve(feed);
        }
      });
    });
  }

  private normalizeFeed(feed: Feed): ParsedFeed {
    return {
      title: feed.title ?? 'Untitled Feed',
      description: feed.description ?? '',
      link: feed.link ?? '',
      items: (feed.items ?? []).map((item) => this.normalizeItem(item)),
    };
  }

  private normalizeItem(item: FeedItem): ParsedFeedItem {
    return {
      title: item.title ?? '',
      description: item.description ?? item.content ?? '',
      link: item.link ?? item.permalink ?? '',
      guid: item.guid ?? item.permalink ?? item.link ?? '',
      pubDate: item.pubDate ?? '',
      author: item.author ?? item.creator,
      categories: item.categories,
    };
  }
}
