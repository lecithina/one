/**
 * Memory Settings Section
 *
 * Configure memory export/import settings:
 * - Auto-export toggle
 * - Storage location selection
 * - Template selection
 * - Restore memories button
 */

import { useState, useEffect, useMemo } from 'react';
import { Database, FolderOpen, Download, Upload, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Switch } from '../../ui/switch';
import { Label } from '../../ui/label';
import { Checkbox } from '../../ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/select';
import { usePlans, useTopics } from '@refinio/ui.core';

// Memory Export Settings - inline to avoid cross-package import issues
// These should match settings.core/src/sections/memory-export-settings.ts

interface MemoryExportSettings {
  autoExport: boolean;
  exportLocation: string;
  templateId: string;
  includeSignature: boolean;
  embedProfile: boolean;
  embedCertificateChain: boolean;
  resolveExternalUrls: boolean;
  restoreOnInit: boolean;
  showRestorePrompt: boolean;
  topicOverrides: Record<string, boolean>;
}

const EXPORT_TEMPLATES = [
  { value: 'default', label: 'Default (Clean & Readable)' },
  { value: 'compact', label: 'Compact (Minimal Styling)' },
  { value: 'rich', label: 'Rich (Full Metadata Display)' },
  { value: 'print', label: 'Print-Friendly (Black & White)' },
  { value: 'archive', label: 'Archive (Maximum Compatibility)' },
] as const;

const DEFAULT_MEMORY_EXPORT_SETTINGS: MemoryExportSettings = {
  autoExport: true,
  exportLocation: '',
  templateId: 'default',
  includeSignature: true,
  embedProfile: true,
  embedCertificateChain: true,
  resolveExternalUrls: false,
  restoreOnInit: false,
  showRestorePrompt: true,
  topicOverrides: {},
};

interface RestoreResult {
  success: boolean;
  imported: number;
  failed: number;
  errors?: string[];
}

export function MemorySection() {
  const plans = usePlans();
  const settings = (plans as any).settings;
  const memory = (plans as any).memory;
  const { topics } = useTopics();

  // Settings state
  const [memorySettings, setMemorySettings] = useState<MemoryExportSettings>(DEFAULT_MEMORY_EXPORT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Restore state
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null);

  // Scan state
  const [scanning, setScanning] = useState(false);
  const [availableMemories, setAvailableMemories] = useState<number | null>(null);

  // Load settings on mount
  useEffect(() => {
    async function loadSettings() {
      if (!settings?.getSection) {
        setLoading(false);
        return;
      }
      try {
        const result = await settings.getSection({ moduleId: 'memoryExport' });
        if (result?.values) {
          setMemorySettings({ ...DEFAULT_MEMORY_EXPORT_SETTINGS, ...result.values });
        }
      } catch (err) {
        console.error('[MemorySection] Failed to load settings:', err);
      } finally {
        setLoading(false);
      }
    }
    void loadSettings();
  }, [settings]);

  // Save a setting
  const updateSetting = async <K extends keyof MemoryExportSettings>(
    key: K,
    value: MemoryExportSettings[K]
  ) => {
    const newSettings = { ...memorySettings, [key]: value };
    setMemorySettings(newSettings);

    if (!settings?.updateField) return;

    setSaving(true);
    try {
      await settings.updateField({ moduleId: 'memoryExport', key, value });
    } catch (err) {
      console.error('[MemorySection] Failed to save setting:', err);
      // Revert on failure
      setMemorySettings(memorySettings);
    } finally {
      setSaving(false);
    }
  };

  // Browse for folder (platform-specific)
  const handleBrowseFolder = async () => {
    if (!settings?.browseFolder) {
      console.warn('[MemorySection] browseFolder not available');
      return;
    }
    try {
      const result = await settings.browseFolder({
        title: 'Select Memory Storage Location',
        defaultPath: memorySettings.exportLocation || undefined,
      });
      if (result?.path) {
        await updateSetting('exportLocation', result.path);
      }
    } catch (err) {
      console.error('[MemorySection] Failed to browse folder:', err);
    }
  };

  // Scan for available memories
  const handleScan = async () => {
    if (!memory?.scanExportLocation) {
      console.warn('[MemorySection] scanExportLocation not available');
      return;
    }
    setScanning(true);
    setAvailableMemories(null);
    try {
      const result = await memory.scanExportLocation({
        location: memorySettings.exportLocation || undefined,
      });
      setAvailableMemories(result?.count ?? 0);
    } catch (err) {
      console.error('[MemorySection] Failed to scan:', err);
      setAvailableMemories(0);
    } finally {
      setScanning(false);
    }
  };

  // Restore memories from storage location
  const handleRestore = async () => {
    if (!memory?.restoreFromLocation) {
      console.warn('[MemorySection] restoreFromLocation not available');
      return;
    }
    setRestoring(true);
    setRestoreResult(null);
    try {
      const result = await memory.restoreFromLocation({
        location: memorySettings.exportLocation || undefined,
        verifySignatures: memorySettings.includeSignature,
      });
      setRestoreResult({
        success: true,
        imported: result?.imported ?? 0,
        failed: result?.failed ?? 0,
        errors: result?.errors,
      });
    } catch (err: any) {
      console.error('[MemorySection] Failed to restore:', err);
      setRestoreResult({
        success: false,
        imported: 0,
        failed: 1,
        errors: [err.message || 'Unknown error'],
      });
    } finally {
      setRestoring(false);
    }
  };

  // Helper to check if topic export is enabled
  const isTopicExportEnabled = (
    globalAutoExport: boolean,
    topicOverrides: Record<string, boolean>,
    topicId: string
  ): boolean => {
    if (topicId in topicOverrides) {
      return topicOverrides[topicId];
    }
    return globalAutoExport;
  };

  // Handle topic export toggle
  const handleTopicExportToggle = async (topicId: string, enabled: boolean) => {
    const currentOverrides = memorySettings.topicOverrides || {};

    // If setting matches global default, remove override; otherwise set it
    let newOverrides: Record<string, boolean>;
    if (enabled === memorySettings.autoExport) {
      // Remove override - topic will inherit global
      newOverrides = { ...currentOverrides };
      delete newOverrides[topicId];
    } else {
      // Set explicit override
      newOverrides = { ...currentOverrides, [topicId]: enabled };
    }

    await updateSetting('topicOverrides', newOverrides);
  };

  // Sort topics: export-enabled first, then alphabetically
  const sortedTopics = useMemo(() => {
    return [...topics].sort((a, b) => {
      const aEnabled = isTopicExportEnabled(
        memorySettings.autoExport,
        memorySettings.topicOverrides || {},
        a.id
      );
      const bEnabled = isTopicExportEnabled(
        memorySettings.autoExport,
        memorySettings.topicOverrides || {},
        b.id
      );

      // Export-enabled topics first
      if (aEnabled !== bEnabled) {
        return aEnabled ? -1 : 1;
      }
      // Then alphabetically by name
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [topics, memorySettings.autoExport, memorySettings.topicOverrides]);

  if (loading) {
    return (
      <SettingsSection
        id="memory"
        title="Memory Storage"
        description="Export and restore memories"
        icon={<Database className="h-4 w-4" />}
      >
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading settings...
        </div>
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      id="memory"
      title="Memory Storage"
      description="Export and restore memories"
      icon={<Database className="h-4 w-4" />}
    >
      <div className="space-y-6">
        {/* Auto-Export Toggle */}
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="auto-export">Auto-Export Memories</Label>
            <p className="text-xs text-muted-foreground">
              Automatically export memories when created or updated
            </p>
          </div>
          <Switch
            id="auto-export"
            checked={memorySettings.autoExport}
            onCheckedChange={(checked) => updateSetting('autoExport', checked)}
            disabled={saving}
          />
        </div>

        {/* Storage Location */}
        <div className="space-y-2">
          <Label>Storage Location</Label>
          <div className="flex gap-2">
            <Input
              value={memorySettings.exportLocation}
              onChange={(e) => updateSetting('exportLocation', e.target.value)}
              placeholder="Default: Downloads folder"
              className="flex-1"
              disabled={saving}
            />
            <Button
              variant="outline"
              size="icon"
              onClick={handleBrowseFolder}
              disabled={saving || !settings?.browseFolder}
              title="Browse for folder"
            >
              <FolderOpen className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Leave empty to use the system Downloads folder
          </p>
        </div>

        {/* Template Selection */}
        <div className="space-y-2">
          <Label>Export Template</Label>
          <Select
            value={memorySettings.templateId}
            onValueChange={(value) => updateSetting('templateId', value)}
            disabled={saving}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select template" />
            </SelectTrigger>
            <SelectContent>
              {EXPORT_TEMPLATES.map((template) => (
                <SelectItem key={template.value} value={template.value}>
                  {template.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Export Options */}
        <div className="space-y-3">
          <Label className="text-sm font-medium">Export Options</Label>

          <div className="flex items-center justify-between">
            <Label htmlFor="include-signature" className="text-sm font-normal">
              Sign exports
            </Label>
            <Switch
              id="include-signature"
              checked={memorySettings.includeSignature}
              onCheckedChange={(checked) => updateSetting('includeSignature', checked)}
              disabled={saving}
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="embed-profile" className="text-sm font-normal">
              Embed signer profile
            </Label>
            <Switch
              id="embed-profile"
              checked={memorySettings.embedProfile}
              onCheckedChange={(checked) => updateSetting('embedProfile', checked)}
              disabled={saving}
            />
          </div>

          <div className="flex items-center justify-between">
            <Label htmlFor="embed-certs" className="text-sm font-normal">
              Embed certificate chain
            </Label>
            <Switch
              id="embed-certs"
              checked={memorySettings.embedCertificateChain}
              onCheckedChange={(checked) => updateSetting('embedCertificateChain', checked)}
              disabled={saving}
            />
          </div>
        </div>

        {/* Restore Section */}
        <div className="border-t pt-4 space-y-3">
          <Label className="text-sm font-medium">Restore Memories</Label>
          <p className="text-xs text-muted-foreground">
            Import memories from the storage location back into the app
          </p>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleScan}
              disabled={scanning || restoring}
            >
              {scanning ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 mr-2" />
                  Scan Location
                </>
              )}
            </Button>

            <Button
              variant="default"
              size="sm"
              onClick={handleRestore}
              disabled={restoring || scanning}
            >
              {restoring ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Restoring...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 mr-2" />
                  Restore Memories
                </>
              )}
            </Button>
          </div>

          {/* Scan Results */}
          {availableMemories !== null && !scanning && (
            <p className="text-sm text-muted-foreground">
              Found {availableMemories} memory file{availableMemories !== 1 ? 's' : ''} to restore
            </p>
          )}

          {/* Restore Results */}
          {restoreResult && (
            <div className={`flex items-start gap-2 p-3 rounded-lg ${
              restoreResult.success ? 'bg-green-950/50 border border-green-800' : 'bg-red-950/50 border border-red-800'
            }`}>
              {restoreResult.success ? (
                <CheckCircle className="h-4 w-4 text-green-400 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-400 mt-0.5" />
              )}
              <div className="text-sm">
                {restoreResult.success ? (
                  <>
                    <p className="text-green-100">
                      Restored {restoreResult.imported} memor{restoreResult.imported !== 1 ? 'ies' : 'y'}
                      {restoreResult.failed > 0 && ` (${restoreResult.failed} failed)`}
                    </p>
                  </>
                ) : (
                  <p className="text-red-100">
                    Failed to restore memories
                    {restoreResult.errors?.[0] && `: ${restoreResult.errors[0]}`}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Restore on Init Toggle */}
        <div className="flex items-center justify-between border-t pt-4">
          <div className="space-y-0.5">
            <Label htmlFor="restore-on-init">Restore on Startup</Label>
            <p className="text-xs text-muted-foreground">
              Automatically restore memories when the app starts
            </p>
          </div>
          <Switch
            id="restore-on-init"
            checked={memorySettings.restoreOnInit}
            onCheckedChange={(checked) => updateSetting('restoreOnInit', checked)}
            disabled={saving}
          />
        </div>

        {/* Topic Export Settings */}
        <div className="border-t pt-4 space-y-3">
          <div className="space-y-0.5">
            <Label className="text-sm font-medium">Topic Export Settings</Label>
            <p className="text-xs text-muted-foreground">
              Override auto-export for individual topics. Checked topics will export memories.
            </p>
          </div>

          {topics.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">No topics yet</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {sortedTopics.map((topic) => {
                const isEnabled = isTopicExportEnabled(
                  memorySettings.autoExport,
                  memorySettings.topicOverrides || {},
                  topic.id
                );
                const hasOverride = topic.id in (memorySettings.topicOverrides || {});

                return (
                  <div
                    key={topic.id}
                    className="flex items-center justify-between py-1"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`topic-export-${topic.id}`}
                        checked={isEnabled}
                        onCheckedChange={(checked) => {
                          handleTopicExportToggle(topic.id, checked === true);
                        }}
                        disabled={saving}
                      />
                      <Label
                        htmlFor={`topic-export-${topic.id}`}
                        className={`text-sm cursor-pointer ${
                          hasOverride ? 'font-medium' : 'text-muted-foreground'
                        }`}
                      >
                        {topic.name || `Topic ${topic.id.substring(0, 8)}...`}
                      </Label>
                    </div>
                    {hasOverride && (
                      <span className="text-[10px] text-muted-foreground uppercase">
                        override
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
