/**
 * DiagnosticsSection - Download trace logs for debugging
 *
 * Provides access to the in-memory trace buffer for pairing
 * and AI sync debugging.
 *
 * Works on both platforms:
 * - Electron: Uses IPC (window.electronAPI)
 * - Browser: Uses direct traceService import
 */

import { useState } from 'react';
import { Bug, Download, Trash2 } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { traceService } from '@refinio/lama.core/services/trace-service.js';

export function DiagnosticsSection() {
  const [downloading, setDownloading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [lastAction, setLastAction] = useState<string | null>(null);

  // Check platform - Electron has electronAPI, browser uses direct imports
  const electronAPI = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  const isElectron = !!electronAPI;

  const handleDownload = async () => {
    setDownloading(true);
    setLastAction(null);
    try {
      // Get trace from appropriate source
      let trace: string;
      if (isElectron) {
        const result = await electronAPI.invoke('diagnostics:getTrace');
        trace = result?.data || result;
      } else {
        // Browser: direct access to traceService
        trace = traceService.dump();
      }

      if (!trace || trace.length === 0) {
        setLastAction('No trace events recorded yet');
        return;
      }

      // Create and trigger download
      const blob = new Blob([trace], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lama-trace-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      // Count lines for feedback
      const lineCount = trace.split('\n').length;
      setLastAction(`Downloaded ${lineCount} trace events`);
    } catch (err) {
      console.error('[DiagnosticsSection] Download failed:', err);
      setLastAction('Download failed: ' + (err as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    setLastAction(null);
    try {
      if (isElectron) {
        await electronAPI.invoke('diagnostics:clearTrace');
      } else {
        // Browser: direct access to traceService
        traceService.clear();
      }
      setLastAction('Trace buffer cleared');
    } catch (err) {
      console.error('[DiagnosticsSection] Clear failed:', err);
      setLastAction('Clear failed: ' + (err as Error).message);
    } finally {
      setClearing(false);
    }
  };

  return (
    <SettingsSection
      id="diagnostics"
      title="Diagnostics"
      description="Debug logs for pairing and AI sync"
      icon={<Bug className="h-4 w-4" />}
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownload}
            disabled={downloading}
          >
            <Download className="h-4 w-4 mr-2" />
            {downloading ? 'Downloading...' : 'Download Trace'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClear}
            disabled={clearing}
          >
            <Trash2 className="h-4 w-4 mr-2" />
            {clearing ? 'Clearing...' : 'Clear'}
          </Button>
        </div>

        {lastAction && (
          <p className="text-sm text-muted-foreground">{lastAction}</p>
        )}

        <p className="text-xs text-muted-foreground">
          Last 10,000 events for pairing and AI sync debugging.
          Categories: PAIRING, AI-SYNC, CHUM.
        </p>
      </div>
    </SettingsSection>
  );
}
