import { useState, useEffect } from 'react';
import { HardDrive, Trash2, Eye } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Progress } from '../../ui/progress';
import { usePlans } from '@refinio/ui.core';

interface StorageStats {
  used: number;
  total: number;
  breakdown: {
    messages: number;
    files: number;
    cache: number;
  };
}

export function StorageSection() {
  const plans = usePlans();
  const settings = (plans as any).settings;

  const [stats, setStats] = useState<StorageStats | null>(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    async function loadStats() {
      if (!settings?.getStorageStats) return;
      try {
        const result = await settings.getStorageStats();
        if (result?.success && result.data) {
          setStats(result.data);
        }
      } catch (err) {
        console.error('[StorageSection] Failed to load stats:', err);
      }
    }
    void loadStats();
  }, [settings]);

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  const handleCleanup = async () => {
    if (!settings?.runCleanup) return;
    setCleaning(true);
    try {
      await settings.runCleanup({ removeCache: true, removeOldVersions: true });
      const result = await settings.getStorageStats();
      if (result?.success && result.data) {
        setStats(result.data);
      }
    } catch (err) {
      console.error('[StorageSection] Failed to run cleanup:', err);
    } finally {
      setCleaning(false);
    }
  };

  const usagePercent = stats ? (stats.used / stats.total) * 100 : 0;

  return (
    <SettingsSection
      id="storage"
      title="Storage"
      description="Manage storage and cleanup"
      icon={<HardDrive className="h-4 w-4" />}
    >
      <div className="space-y-4">
        {stats && (
          <>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>Storage Used</span>
                <span>
                  {formatBytes(stats.used)} / {formatBytes(stats.total)} ({usagePercent.toFixed(1)}%)
                </span>
              </div>
              <Progress value={usagePercent} />
            </div>

            <div className="grid grid-cols-3 gap-4 text-sm">
              <div className="p-3 rounded-lg bg-muted/50">
                <div className="text-muted-foreground">Messages</div>
                <div className="font-medium">{formatBytes(stats.breakdown.messages)}</div>
              </div>
              <div className="p-3 rounded-lg bg-muted/50">
                <div className="text-muted-foreground">Files</div>
                <div className="font-medium">{formatBytes(stats.breakdown.files)}</div>
              </div>
              <div className="p-3 rounded-lg bg-muted/50">
                <div className="text-muted-foreground">Cache</div>
                <div className="font-medium">{formatBytes(stats.breakdown.cache)}</div>
              </div>
            </div>
          </>
        )}

        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Eye className="h-4 w-4 mr-2" />
            Preview Cleanup
          </Button>
          <Button variant="destructive" size="sm" onClick={handleCleanup} disabled={cleaning || !settings?.runCleanup}>
            <Trash2 className="h-4 w-4 mr-2" />
            {cleaning ? 'Cleaning...' : 'Run Cleanup'}
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          Cleanup removes old cached data, orphaned attachments, and old version history.
        </p>
      </div>
    </SettingsSection>
  );
}
