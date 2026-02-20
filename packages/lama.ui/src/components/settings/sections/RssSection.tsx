import { useState, useEffect, useCallback } from 'react';
import {
  Rss,
  Plus,
  Trash2,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { usePlans } from '@refinio/ui.core';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Switch } from '../../ui/switch';

interface FeedConfig {
  url: string;
  label?: string;
  enabled: boolean;
  topicId?: string;
  lastFetchedAt?: number;
}

interface RssSettings {
  feeds: FeedConfig[];
  fetchOnStartup: boolean;
  maxItemsPerFetch: number;
}

const DEFAULT_SETTINGS: RssSettings = {
  feeds: [],
  fetchOnStartup: true,
  maxItemsPerFetch: 50,
};

export function RssSection() {
  const plans = usePlans();
  const rss = (plans as any).rss;
  const settings = (plans as any).settings;

  const [rssSettings, setRssSettings] = useState<RssSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [newUrl, setNewUrl] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [adding, setAdding] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingFeed, setRefreshingFeed] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!settings?.getSection) {
      setLoading(false);
      return;
    }
    try {
      const result = await settings.getSection({ moduleId: 'rss' });
      if (result?.values) {
        setRssSettings({ ...DEFAULT_SETTINGS, ...result.values });
      }
    } catch (err) {
      console.error('[RssSection] Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const updateSetting = async <K extends keyof RssSettings>(
    key: K,
    value: RssSettings[K],
  ) => {
    const newSettings = { ...rssSettings, [key]: value };
    setRssSettings(newSettings);

    if (!settings?.updateField) return;
    try {
      await settings.updateField({ moduleId: 'rss', key, value });
    } catch (err) {
      console.error('[RssSection] Failed to save setting:', err);
      setRssSettings(rssSettings);
    }
  };

  const handleAddFeed = async () => {
    if (!newUrl.trim() || !rss?.addFeed) return;
    setAdding(true);
    try {
      await rss.addFeed(newUrl.trim(), newLabel.trim() || undefined);
      setNewUrl('');
      setNewLabel('');
      setShowAddForm(false);
      await loadSettings();
    } catch (err: any) {
      console.error('[RssSection] Failed to add feed:', err);
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveFeed = async (url: string) => {
    if (!rss?.removeFeed) return;
    try {
      await rss.removeFeed(url);
      await loadSettings();
    } catch (err) {
      console.error('[RssSection] Failed to remove feed:', err);
    }
  };

  const handleToggleFeed = async (url: string, enabled: boolean) => {
    if (!rss?.toggleFeed) return;
    try {
      await rss.toggleFeed(url, enabled);
      await loadSettings();
    } catch (err) {
      console.error('[RssSection] Failed to toggle feed:', err);
    }
  };

  const handleRefreshFeed = async (url: string) => {
    if (!rss?.refreshFeed) return;
    setRefreshingFeed(url);
    try {
      await rss.refreshFeed(url);
      await loadSettings();
    } catch (err) {
      console.error('[RssSection] Failed to refresh feed:', err);
    } finally {
      setRefreshingFeed(null);
    }
  };

  const handleRefreshAll = async () => {
    if (!rss?.refreshAll) return;
    setRefreshingAll(true);
    try {
      await rss.refreshAll();
      await loadSettings();
    } catch (err) {
      console.error('[RssSection] Failed to refresh all feeds:', err);
    } finally {
      setRefreshingAll(false);
    }
  };

  const formatLastFetched = (timestamp?: number): string => {
    if (!timestamp) return 'Never';
    const diff = Date.now() - timestamp;
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  if (loading) {
    return (
      <SettingsSection id="rss" title="RSS Feeds" icon={<Rss className="h-4 w-4" />}>
        <div className="text-sm text-muted-foreground">Loading...</div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      id="rss"
      title="RSS Feeds"
      description="Subscribe to RSS feeds and ingest articles"
      icon={<Rss className="h-4 w-4" />}
    >
      <div className="space-y-4">
        {/* Global controls */}
        <div className="flex items-center justify-between">
          <div>
            <Label>Fetch on startup</Label>
            <p className="text-xs text-muted-foreground">
              Automatically fetch feeds when the app starts
            </p>
          </div>
          <Switch
            checked={rssSettings.fetchOnStartup}
            onCheckedChange={(checked) => updateSetting('fetchOnStartup', checked)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="maxItems">Max items per fetch</Label>
          <Input
            id="maxItems"
            type="number"
            value={rssSettings.maxItemsPerFetch}
            onChange={(e) =>
              updateSetting('maxItemsPerFetch', parseInt(e.target.value) || 50)
            }
            min={1}
            max={200}
            className="w-24"
          />
        </div>

        {/* Refresh All + Add Feed buttons */}
        <div className="flex gap-2">
          {rssSettings.feeds.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshAll}
              disabled={refreshingAll || !rss?.refreshAll}
            >
              {refreshingAll ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Refresh All
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowAddForm(!showAddForm)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Feed
          </Button>
        </div>

        {/* Add Feed form */}
        {showAddForm && (
          <div className="border rounded-lg p-3 space-y-3 bg-muted/30">
            <div className="space-y-2">
              <Label htmlFor="feedUrl">Feed URL</Label>
              <Input
                id="feedUrl"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://example.com/rss.xml"
                disabled={adding}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedLabel">Label (optional)</Label>
              <Input
                id="feedLabel"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Custom name for this feed"
                disabled={adding}
              />
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={handleAddFeed}
                disabled={adding || !newUrl.trim()}
              >
                {adding ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4 mr-2" />
                )}
                Add
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowAddForm(false);
                  setNewUrl('');
                  setNewLabel('');
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Feed list */}
        {rssSettings.feeds.length > 0 && (
          <div className="space-y-2">
            {rssSettings.feeds.map((feed) => (
              <div
                key={feed.url}
                className="border rounded-lg p-3 space-y-2"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">
                      {feed.label || feed.url}
                    </div>
                    {feed.label && (
                      <div className="text-xs text-muted-foreground truncate">
                        {feed.url}
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground mt-1">
                      Last fetched: {formatLastFetched(feed.lastFetchedAt)}
                    </div>
                  </div>
                  <Switch
                    checked={feed.enabled}
                    onCheckedChange={(checked) =>
                      handleToggleFeed(feed.url, checked)
                    }
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRefreshFeed(feed.url)}
                    disabled={
                      refreshingFeed === feed.url || !rss?.refreshFeed
                    }
                  >
                    {refreshingFeed === feed.url ? (
                      <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3 mr-1" />
                    )}
                    Refresh
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveFeed(feed.url)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3 mr-1" />
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {rssSettings.feeds.length === 0 && !showAddForm && (
          <div className="text-sm text-muted-foreground text-center py-4">
            No feeds configured. Click "Add Feed" to subscribe to an RSS feed.
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
