declare module 'reallysimple' {
  interface FeedItem {
    title?: string;
    description?: string;
    link?: string;
    guid?: string;
    permalink?: string;
    pubDate?: string;
    author?: string;
    creator?: string;
    categories?: string[];
    enclosure?: { url: string; type: string; length: string };
    content?: string;
    markdowntext?: string;
  }

  interface Feed {
    title?: string;
    description?: string;
    link?: string;
    feedUrl?: string;
    date?: string;
    author?: string;
    image?: { url: string; title?: string };
    items?: FeedItem[];
  }

  function readFeed(
    url: string,
    callback: (err: Error | null, feed: Feed) => void
  ): void;

  export { readFeed, Feed, FeedItem };
}
