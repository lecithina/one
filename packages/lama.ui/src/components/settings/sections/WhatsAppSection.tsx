import { useState, useEffect, useCallback, useRef } from 'react';
import { MessageCircle, Smartphone, Loader2, CheckCircle2, XCircle, RefreshCw, Unlink, ChevronDown, ChevronRight, Users, User, Filter } from 'lucide-react';
import { SettingsSection } from '../SettingsSection';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import { Checkbox } from '../../ui/checkbox';
import { usePlans, useBridge } from '@refinio/ui.core';
import { Events } from '@refinio/lama.core/events';
import { useWhatsAppSync } from '../../../hooks/useWhatsAppSync';

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface LogEntry {
  level: 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

interface SyncProgress {
  progress: number; // 0-100
  isLatest: boolean;
  chunkType?: string;
}

interface WhatsAppChat {
  chatJid: string;
  chatName?: string;
  isGroup: boolean;
  importContacts: boolean;
  enabled: boolean;
}

export function WhatsAppSection() {
  const plans = usePlans();
  const bridge = useBridge();
  const baileys = (plans as any).baileys;

  // Shared sync state from useWhatsAppSync (single source of truth, cached across unmounts)
  const waSync = useWhatsAppSync();

  // UI-local state — initialize from waSync cache to avoid flash of "disconnected"
  const [status, setStatus] = useState<ConnectionStatus>(waSync.connected ? 'connected' : 'disconnected');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [connectedNumber, setConnectedNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disconnectReason, setDisconnectReason] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'qr' | 'pairing'>('qr');
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [statsExpanded, setStatsExpanded] = useState(true);
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [chats, setChats] = useState<WhatsAppChat[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chatsExpanded, setChatsExpanded] = useState(false);
  const [updatingChats, setUpdatingChats] = useState<Set<string>>(new Set());
  const [useFilter, setUseFilter] = useState(false);
  const [filterConfirmed, setFilterConfirmed] = useState(false);

  // Hide entire section if baileys integration is not available
  if (!baileys) {
    return null;
  }

  // Sync connection state from useWhatsAppSync (only promote to connected, never demote)
  // Demotion happens via BAILEYS_CONNECTION_CHANGED event listener which has authoritative data
  useEffect(() => {
    if (waSync.connected && status !== 'connected' && status !== 'connecting') {
      setStatus('connected');
    }
  }, [waSync.connected, status]);

  // Check initial status and restore persisted data
  useEffect(() => {
    async function checkStatus() {
      if (!baileys?.getStatus) return;
      try {
        const result = await baileys.getStatus();
        if (result.connected) {
          setStatus('connected');
          setConnectedNumber(result.phoneNumber || null);
        }
        if (result.filterMode) {
          setUseFilter(true);
        }
        if (!result.connected && result.disconnectReason) {
          setDisconnectReason(result.disconnectReason);
        }
      } catch (err) {
        console.error('[WhatsAppSection] Failed to get status:', err);
      }
    }
    void checkStatus();
  }, [baileys]);

  // Listen for UI-specific events via bridge (QR, pairing, log, error)
  useEffect(() => {
    const cleanups: Array<(() => void) | void> = [];

    cleanups.push(bridge.on(Events.BAILEYS_QR_CODE_BASE64, (data: any) => {
      console.log('[WhatsAppSection] Received QR code');
      setQrCode(data.qrBase64);
      setStatus('connecting');
    }));

    cleanups.push(bridge.on(Events.BAILEYS_PAIRING_CODE, (data: any) => {
      console.log('[WhatsAppSection] Received pairing code');
      setPairingCode(data.code);
      setStatus('connecting');
    }));

    cleanups.push(bridge.on(Events.BAILEYS_CONNECTION_CHANGED, (data: any) => {
      console.log('[WhatsAppSection] Connection changed:', data.connected);
      if (data.connected) {
        setStatus('connected');
        setQrCode(null);
        setPairingCode(null);
        baileys?.getStatus?.().then((result: any) => {
          setConnectedNumber(result?.phoneNumber || null);
        });
      } else {
        setStatus(prev => prev === 'connecting' ? prev : 'disconnected');
        setConnectedNumber(null);
      }
    }));

    cleanups.push(bridge.on(Events.BAILEYS_ERROR, (data: any) => {
      setError(data.error);
      setStatus('error');
    }));

    cleanups.push(bridge.on(Events.BAILEYS_LOG, (data: any) => {
      setLogs(prev => [...prev.slice(-99), data]);

      // Parse sync progress from log messages
      if (data.message.includes('History sync:') || data.message.includes('progress=')) {
        const progressMatch = data.message.match(/progress=(\d+)%/);
        const isLatestMatch = data.message.match(/isLatest=(true|false)/);
        const chunkMatch = data.message.match(/chunk=(\w+)/);

        if (progressMatch) {
          const progress = parseInt(progressMatch[1], 10);
          const isLatest = isLatestMatch?.[1] === 'true';
          const chunkType = chunkMatch?.[1];
          setSyncProgress({ progress, isLatest, chunkType });

          if (progress === 100 && isLatest) {
            setTimeout(() => {
              setSyncProgress(null);
            }, 1500);
          }
        }
      }
    }));

    // Listen for chats discovered (filter mode)
    cleanups.push(bridge.on(Events.BAILEYS_CHATS_DISCOVERED, (_data: any) => {
      if (useFilter && !filterConfirmed) {
        console.log('[WhatsAppSection] Chats discovered in filter mode, expanding list');
        setChatsExpanded(true);
        void loadChats();
      }
    }));

    return () => {
      cleanups.forEach(cleanup => {
        if (typeof cleanup === 'function') cleanup();
      });
    };
  }, [bridge, baileys, useFilter, filterConfirmed]);

  // Auto-scroll logs
  const logsContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (logsExpanded && logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [logs, logsExpanded]);

  const handleConnect = useCallback(async () => {
    if (!baileys?.connect) {
      setError('WhatsApp integration not available');
      return;
    }

    setStatus('connecting');
    setError(null);
    setDisconnectReason(null);
    setQrCode(null);
    setPairingCode(null);
    setLogs([]);
    setSyncProgress(null);
    setFilterConfirmed(false);

    try {
      if (authMode === 'qr') {
        const result = await baileys.connect({ useQR: true, filterMode: useFilter });
        if (!result.success) {
          setError(result.error || 'Connection failed');
          setStatus('error');
        } else if (result.qrCode) {
          setQrCode(result.qrCode);
        }
      } else {
        if (!phoneNumber.trim()) {
          setError('Phone number is required for pairing code');
          setStatus('disconnected');
          return;
        }
        const result = await baileys.connect({ useQR: false, phoneNumber: phoneNumber.trim(), filterMode: useFilter });
        if (!result.success) {
          setError(result.error || 'Connection failed');
          setStatus('error');
        } else if (result.pairingCode) {
          setPairingCode(result.pairingCode);
        }
      }
    } catch (err) {
      setError((err as Error).message);
      setStatus('error');
    }
  }, [baileys, authMode, phoneNumber, useFilter]);

  const handleDisconnect = useCallback(async () => {
    if (!baileys?.disconnect) return;

    try {
      await baileys.disconnect();
      setStatus('disconnected');
      setQrCode(null);
      setPairingCode(null);
      setConnectedNumber(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [baileys]);

  const handleUnlink = useCallback(async () => {
    if (!baileys?.unlink) return;

    try {
      await baileys.unlink();
      setStatus('disconnected');
      setQrCode(null);
      setPairingCode(null);
      setConnectedNumber(null);
      setChats([]);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [baileys]);

  const handleRefreshQR = useCallback(async () => {
    setQrCode(null);
    setPairingCode(null);
    await handleConnect();
  }, [handleConnect]);

  // Load chats list
  const loadChats = useCallback(async () => {
    if (!baileys?.getChats) return;

    setChatsLoading(true);
    try {
      const result = await baileys.getChats();
      if (result.success && result.chats) {
        setChats(result.chats);
      }
    } catch (err) {
      console.error('[WhatsAppSection] Failed to load chats:', err);
    } finally {
      setChatsLoading(false);
    }
  }, [baileys]);

  // Load chats when connected and expanded
  useEffect(() => {
    if (status === 'connected' && chatsExpanded) {
      void loadChats();
    }
  }, [status, chatsExpanded, loadChats]);

  // Handle chat preference toggle (importContacts)
  const handleChatPreferenceToggle = useCallback(async (chatJid: string, importContacts: boolean) => {
    if (!baileys?.setChatPreference) return;

    setUpdatingChats(prev => new Set(prev).add(chatJid));
    try {
      const result = await baileys.setChatPreference({ chatJid, importContacts });
      if (result.success) {
        setChats(prev => prev.map(chat =>
          chat.chatJid === chatJid ? { ...chat, importContacts } : chat
        ));
      }
    } catch (err) {
      console.error('[WhatsAppSection] Failed to update chat preference:', err);
    } finally {
      setUpdatingChats(prev => {
        const next = new Set(prev);
        next.delete(chatJid);
        return next;
      });
    }
  }, [baileys]);

  // Handle chat enabled toggle (filter mode)
  const handleChatEnabledToggle = useCallback(async (chatJid: string, enabled: boolean) => {
    if (!baileys?.setChatEnabled) return;

    setUpdatingChats(prev => new Set(prev).add(chatJid));
    try {
      const result = await baileys.setChatEnabled({ chatJid, enabled });
      if (result.success) {
        setChats(prev => prev.map(chat =>
          chat.chatJid === chatJid ? { ...chat, enabled } : chat
        ));
      }
    } catch (err) {
      console.error('[WhatsAppSection] Failed to update chat enabled:', err);
    } finally {
      setUpdatingChats(prev => {
        const next = new Set(prev);
        next.delete(chatJid);
        return next;
      });
    }
  }, [baileys]);

  // Confirm import (filter mode)
  const handleConfirmImport = useCallback(async () => {
    if (!baileys?.confirmImport) return;

    try {
      setFilterConfirmed(true);
      await baileys.confirmImport();
    } catch (err) {
      console.error('[WhatsAppSection] Failed to confirm import:', err);
      setError((err as Error).message);
    }
  }, [baileys]);

  // Derived state from useWhatsAppSync
  const { syncStats, importProgress, syncing: isSyncing } = waSync;

  // Format helpers
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  const formatDate = (timestamp: number | undefined) => {
    if (!timestamp) return 'N/A';
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatElapsed = (ms: number) => {
    if (ms < 1000) return '<1s';
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds}s`;
  };

  const importRate = importProgress && importProgress.elapsedMs > 0
    ? Math.round(importProgress.messagesImported / (importProgress.elapsedMs / 1000))
    : 0;

  const hasStats = syncStats && (syncStats.contactsCount > 0 || syncStats.messagesCount > 0 || syncStats.chatsCount > 0);
  const showStatsSection = hasStats || isSyncing || syncProgress || importProgress;

  // Sync stats panel component
  const SyncStatsPanel = () => {
    if (!showStatsSection) {
      return null;
    }

    return (
      <div className="mt-4 border-t pt-4">
        <button
          onClick={() => setStatsExpanded(!statsExpanded)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full"
        >
          {statsExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          <span>Sync Statistics</span>
          {isSyncing && (
            <Loader2 className="h-3 w-3 animate-spin text-primary ml-1" />
          )}
          {syncStats && syncStats.messagesCount > 0 && (
            <span className="text-xs bg-muted px-1.5 py-0.5 rounded ml-auto tabular-nums">
              {syncStats.messagesCount.toLocaleString()} messages
            </span>
          )}
        </button>

        {statsExpanded && (
          <div className="mt-3 space-y-3">
            {/* Import progress bar */}
            {importProgress && importProgress.messagesReceived > 0 && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      {isSyncing && <Loader2 className="h-3 w-3 animate-spin" />}
                      <span>
                        <span className="font-medium text-foreground tabular-nums">
                          {importProgress.messagesImported.toLocaleString()}
                        </span>
                        {' / '}
                        <span className="tabular-nums">
                          {importProgress.messagesReceived.toLocaleString()}
                        </span>
                        {' messages imported'}
                      </span>
                    </span>
                    <span className="font-medium tabular-nums">
                      {importProgress.messagesReceived > 0
                        ? Math.round((importProgress.messagesImported / importProgress.messagesReceived) * 100)
                        : 0}%
                    </span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-500 ease-out rounded-full"
                      style={{
                        width: `${importProgress.messagesReceived > 0
                          ? Math.min(100, (importProgress.messagesImported / importProgress.messagesReceived) * 100)
                          : 0}%`
                      }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <div className="flex items-center gap-3">
                    <span>
                      <span className="font-medium text-foreground tabular-nums">{importProgress.chatsCreated.toLocaleString()}</span> new chats
                    </span>
                    {importProgress.failed > 0 && (
                      <span className="text-destructive">
                        <span className="font-medium tabular-nums">{importProgress.failed.toLocaleString()}</span> failed
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {importRate > 0 && (
                      <span className="tabular-nums">{importRate} msg/s</span>
                    )}
                    {importProgress.elapsedMs > 0 && (
                      <span className="tabular-nums">{formatElapsed(importProgress.elapsedMs)}</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Fallback sync progress */}
            {!importProgress && isSyncing && syncProgress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Syncing history...
                  </span>
                  <span className="font-medium">{syncProgress.progress}%</span>
                </div>
                <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-300 ease-out rounded-full"
                    style={{ width: `${syncProgress.progress}%` }}
                  />
                </div>
              </div>
            )}

            {!importProgress && isSyncing && !syncProgress && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground p-2 bg-muted/50 rounded">
                <Loader2 className="h-3 w-3 animate-spin" />
                Syncing...
              </div>
            )}

            {syncStats && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-muted/50 border">
                <div className="text-center">
                  <p className="text-2xl font-semibold tabular-nums">
                    {syncStats.contactsCount.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">Contacts</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-semibold tabular-nums">
                    {syncStats.chatsCount.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">Chats</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-semibold tabular-nums">
                    {syncStats.messagesCount.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">Messages</p>
                </div>
                <div className="text-center">
                  <p className="text-xs text-muted-foreground">
                    {syncStats.earliestMessage && syncStats.latestMessage ? (
                      <>
                        <span className="block font-medium text-foreground">
                          {formatDate(syncStats.earliestMessage)}
                        </span>
                        <span className="block mt-0.5">to</span>
                        <span className="block font-medium text-foreground">
                          {formatDate(syncStats.latestMessage)}
                        </span>
                      </>
                    ) : (
                      'No date range'
                    )}
                  </p>
                </div>
              </div>
            )}

            {syncStats && importProgress && syncStats.earliestMessage && syncStats.latestMessage && (
              <p className="text-xs text-muted-foreground text-center">
                {formatDate(syncStats.earliestMessage)} — {formatDate(syncStats.latestMessage)}
              </p>
            )}
          </div>
        )}
      </div>
    );
  };

  // Log panel component
  const LogPanel = () => (
    <div className="mt-4 border-t pt-4">
      <button
        onClick={() => setLogsExpanded(!logsExpanded)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full"
      >
        {logsExpanded ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
        <span>Connection Logs</span>
        {logs.length > 0 && (
          <span className="text-xs bg-muted px-1.5 py-0.5 rounded">
            {logs.length}
          </span>
        )}
      </button>
      {logsExpanded && (
        <div ref={logsContainerRef} className="mt-2 rounded-lg bg-muted/50 border max-h-48 overflow-y-auto">
          {logs.length === 0 ? (
            <p className="text-xs text-muted-foreground p-3 text-center">
              No logs yet. Start a connection to see activity.
            </p>
          ) : (
            <div className="p-2 space-y-1 font-mono text-xs">
              {logs.map((log, i) => (
                <div
                  key={`${log.timestamp}-${i}`}
                  className={`flex gap-2 ${
                    log.level === 'error'
                      ? 'text-destructive'
                      : log.level === 'warn'
                        ? 'text-yellow-600 dark:text-yellow-500'
                        : 'text-muted-foreground'
                  }`}
                >
                  <span className="opacity-60 flex-shrink-0">
                    {formatTime(log.timestamp)}
                  </span>
                  <span className="break-all">{log.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // WhatsApp chats list component
  const WhatsAppChatList = ({ showEnabled = false }: { showEnabled?: boolean }) => (
    <div className="mt-4 border-t pt-4">
      <button
        onClick={() => setChatsExpanded(!chatsExpanded)}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors w-full"
      >
        {chatsExpanded ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
        <span>{showEnabled ? 'Select Chats to Import' : 'Import Contacts from Chats'}</span>
        {chats.length > 0 && (
          <span className="text-xs bg-muted px-1.5 py-0.5 rounded">
            {chats.length}
          </span>
        )}
      </button>
      {chatsExpanded && (
        <div className="mt-2">
          <p className="text-xs text-muted-foreground mb-3">
            {showEnabled
              ? 'Select which chats to import. Only checked chats will have their messages stored.'
              : 'Select chats to import their contacts as LAMA contacts. Unchecked chats will sync messages but won\'t create new contacts.'}
          </p>
          <div className="rounded-lg bg-muted/50 border max-h-64 overflow-y-auto">
            {chatsLoading ? (
              <div className="flex items-center justify-center p-4">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                <span className="ml-2 text-xs text-muted-foreground">Loading chats...</span>
              </div>
            ) : chats.length === 0 ? (
              <p className="text-xs text-muted-foreground p-4 text-center">
                No chats synced yet. Chats will appear here as messages arrive.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {chats.map((chat) => (
                  <label
                    key={chat.chatJid}
                    className="flex items-center gap-3 p-3 hover:bg-muted/50 cursor-pointer transition-colors"
                  >
                    <div className="relative">
                      {updatingChats.has(chat.chatJid) ? (
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                      ) : (
                        <Checkbox
                          checked={showEnabled ? chat.enabled : chat.importContacts}
                          onCheckedChange={(checked) =>
                            showEnabled
                              ? handleChatEnabledToggle(chat.chatJid, checked === true)
                              : handleChatPreferenceToggle(chat.chatJid, checked === true)
                          }
                        />
                      )}
                    </div>
                    <div className="flex-shrink-0">
                      {chat.isGroup ? (
                        <Users className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <User className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        {chat.chatName || chat.chatJid.split('@')[0]}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {chat.isGroup ? 'Group' : 'Contact'} • {chat.chatJid.split('@')[0]}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>
          {chats.length > 0 && (
            <div className="mt-2 flex justify-between items-center">
              {showEnabled && !filterConfirmed && (
                <Button
                  size="sm"
                  onClick={handleConfirmImport}
                  disabled={chats.filter(c => c.enabled).length === 0}
                >
                  Start Import ({chats.filter(c => c.enabled).length} chats)
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={loadChats}
                disabled={chatsLoading}
                className="ml-auto"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${chatsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  // Connected state
  if (status === 'connected') {
    return (
      <SettingsSection
        id="whatsapp"
        title="WhatsApp"
        description="Sync messages between WhatsApp and LAMA"
        icon={<MessageCircle className="h-4 w-4" />}
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-4 rounded-lg bg-green-500/10 border border-green-500/20">
            <CheckCircle2 className="h-5 w-5 text-green-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-green-700 dark:text-green-400">Connected</p>
              {connectedNumber && (
                <p className="text-xs text-muted-foreground truncate">{connectedNumber}</p>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={handleDisconnect}>
              <Unlink className="h-4 w-4 mr-2" />
              Disconnect
            </Button>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Messages from WhatsApp will appear in your conversations.
            </p>
            <button
              onClick={handleUnlink}
              className="text-xs text-destructive/70 hover:text-destructive transition-colors flex-shrink-0 ml-4"
            >
              Unlink Device
            </button>
          </div>

          {/* Chat selection and import */}
          {useFilter && !filterConfirmed ? (
            // Filter mode: show enabled chat selection with import button
            <WhatsAppChatList showEnabled={true} />
          ) : useFilter && filterConfirmed ? (
            // Import done: show completion and allow selecting more
            <div className="mt-4 border-t pt-4 space-y-3">
              <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {chats.filter(c => c.enabled).length} chats imported
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setFilterConfirmed(false);
                  void loadChats();
                }}
              >
                Select More Chats to Import
              </Button>
            </div>
          ) : null}

          {/* Sync stats */}
          <SyncStatsPanel />

          {/* WhatsApp chats list for contact import preferences (non-filter mode) */}
          {!useFilter && <WhatsAppChatList />}

          {/* Connection logs */}
          <LogPanel />
        </div>
      </SettingsSection>
    );
  }

  // Connecting state
  if (status === 'connecting') {
    return (
      <SettingsSection
        id="whatsapp"
        title="WhatsApp"
        description="Sync messages between WhatsApp and LAMA"
        icon={<MessageCircle className="h-4 w-4" />}
      >
        <div className="space-y-4">
          {qrCode && (
            <div className="flex flex-col items-center gap-4 p-4">
              <div className="p-3 bg-white rounded-xl shadow-sm">
                <img src={qrCode} alt="WhatsApp QR Code" className="w-52 h-52" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-medium">Scan with WhatsApp</p>
                <p className="text-xs text-muted-foreground">
                  Open WhatsApp &rarr; Settings &rarr; Linked Devices &rarr; Link a Device
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={handleRefreshQR}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </Button>
                <Button variant="ghost" size="sm" onClick={handleDisconnect}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {pairingCode && (
            <div className="flex flex-col items-center gap-4 p-4">
              <div className="px-6 py-4 bg-muted rounded-xl">
                <p className="text-3xl font-mono font-bold tracking-[0.3em]">
                  {pairingCode}
                </p>
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-medium">Enter code in WhatsApp</p>
                <p className="text-xs text-muted-foreground">
                  Open WhatsApp &rarr; Settings &rarr; Linked Devices &rarr; Link with phone number
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleDisconnect}>
                Cancel
              </Button>
            </div>
          )}

          {!qrCode && !pairingCode && (
            <div className="flex flex-col items-center gap-3 p-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Connecting to WhatsApp...</p>
              <Button variant="ghost" size="sm" onClick={handleDisconnect}>
                Cancel
              </Button>
            </div>
          )}

          <SyncStatsPanel />
          <LogPanel />
        </div>
      </SettingsSection>
    );
  }

  // Active import
  const importActive = isSyncing && importProgress && importProgress.activeBatches > 0;

  // Disconnected or error state
  return (
    <SettingsSection
      id="whatsapp"
      title="WhatsApp"
      description="Sync messages between WhatsApp and LAMA"
      icon={<MessageCircle className="h-4 w-4" />}
    >
      <div className="space-y-5">
        {importActive ? (
          <div className="flex items-center gap-3 p-4 rounded-lg bg-primary/10 border border-primary/20">
            <Loader2 className="h-5 w-5 text-primary animate-spin flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-primary">Importing messages...</p>
              <p className="text-xs text-muted-foreground">
                {importProgress!.messagesImported.toLocaleString()} / {importProgress!.messagesReceived.toLocaleString()} messages
                ({importProgress!.activeBatches} active {importProgress!.activeBatches === 1 ? 'batch' : 'batches'})
              </p>
            </div>
          </div>
        ) : (disconnectReason || (syncStats && (syncStats.contactsCount > 0 || syncStats.messagesCount > 0))) ? (
          <div className="flex items-center gap-3 p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
            <XCircle className="h-5 w-5 text-yellow-600 dark:text-yellow-500 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-yellow-700 dark:text-yellow-400">
                {disconnectReason || (status === 'error' ? 'Connection failed' : 'Disconnected')}
              </p>
              {syncStats && (syncStats.messagesCount > 0 || syncStats.chatsCount > 0) && (
                <p className="text-xs text-muted-foreground">
                  Previously synced {syncStats.messagesCount.toLocaleString()} messages from {syncStats.chatsCount.toLocaleString()} chats
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {status === 'error' ? (
              <XCircle className="h-4 w-4 text-destructive" />
            ) : (
              <div className="h-2 w-2 rounded-full bg-muted-foreground/50" />
            )}
            <span>{status === 'error' ? 'Connection failed' : 'Not connected'}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            {error}
          </div>
        )}

        <SyncStatsPanel />

        {!importActive && (
          <>
            {/* Filter toggle */}
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={useFilter}
                onCheckedChange={(checked) => setUseFilter(checked === true)}
              />
              <span className="text-sm text-muted-foreground flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5" />
                Select chats to import
              </span>
            </label>

            {authMode === 'pairing' ? (
              <div className="space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">Your WhatsApp Number</Label>
                  <Input
                    id="phoneNumber"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+49 123 456 7890"
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    Include country code (e.g., +49 for Germany)
                  </p>
                </div>

                <Button
                  onClick={handleConnect}
                  disabled={!baileys?.connect || !phoneNumber.trim()}
                  className="w-full"
                >
                  <Smartphone className="h-4 w-4 mr-2" />
                  Get Pairing Code
                </Button>

                <button
                  onClick={() => setAuthMode('qr')}
                  className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Use QR code instead
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Button
                  onClick={handleConnect}
                  disabled={!baileys?.connect}
                  className="w-full"
                >
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Connect WhatsApp
                </Button>

                <button
                  onClick={() => setAuthMode('pairing')}
                  className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Use pairing code instead
                </button>
              </div>
            )}
          </>
        )}

        {chats.length > 0 && <WhatsAppChatList />}

        <LogPanel />
      </div>
    </SettingsSection>
  );
}
