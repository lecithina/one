/**
 * Settings React Context and Provider
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react';
import type {
  UserSettings,
  AISettings,
  UISettings,
  ProposalSettings,
  DeviceSettings,
  NetworkSettings,
  PrivacySettings,
  ChatSettings,
  SettingsStorage,
} from '../types/settings.js';

interface SettingsContextValue {
  settings: UserSettings | null;
  loading: boolean;
  error: Error | null;
  updateAI: (ai: Partial<AISettings>) => Promise<void>;
  updateUI: (ui: Partial<UISettings>) => Promise<void>;
  updateProposals: (proposals: Partial<ProposalSettings>) => Promise<void>;
  updateDevice: (device: Partial<DeviceSettings>) => Promise<void>;
  updateNetwork: (network: Partial<NetworkSettings>) => Promise<void>;
  updatePrivacy: (privacy: Partial<PrivacySettings>) => Promise<void>;
  updateChat: (chat: Partial<ChatSettings>) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

interface SettingsProviderProps {
  storage: SettingsStorage;
  children: ReactNode;
}

export function SettingsProvider({ storage, children }: SettingsProviderProps) {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let mounted = true;

    const loadSettings = async () => {
      try {
        const loaded = await storage.get();
        if (mounted) {
          setSettings(loaded);
          setLoading(false);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setLoading(false);
        }
      }
    };

    loadSettings();

    const unsubscribe = storage.subscribe((updated) => {
      if (mounted) {
        setSettings(updated);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [storage]);

  const updateAI = useCallback(async (ai: Partial<AISettings>) => {
    await storage.updateAI(ai);
  }, [storage]);

  const updateUI = useCallback(async (ui: Partial<UISettings>) => {
    await storage.updateUI(ui);
  }, [storage]);

  const updateProposals = useCallback(async (proposals: Partial<ProposalSettings>) => {
    await storage.updateProposals(proposals);
  }, [storage]);

  const updateDevice = useCallback(async (device: Partial<DeviceSettings>) => {
    await storage.updateDevice(device);
  }, [storage]);

  const updateNetwork = useCallback(async (network: Partial<NetworkSettings>) => {
    await storage.updateNetwork(network);
  }, [storage]);

  const updatePrivacy = useCallback(async (privacy: Partial<PrivacySettings>) => {
    await storage.updatePrivacy(privacy);
  }, [storage]);

  const updateChat = useCallback(async (chat: Partial<ChatSettings>) => {
    await storage.updateChat(chat);
  }, [storage]);

  const value = useMemo<SettingsContextValue>(() => ({
    settings,
    loading,
    error,
    updateAI,
    updateUI,
    updateProposals,
    updateDevice,
    updateNetwork,
    updatePrivacy,
    updateChat,
  }), [settings, loading, error, updateAI, updateUI, updateProposals, updateDevice, updateNetwork, updatePrivacy, updateChat]);

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettingsContext(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettingsContext must be used within SettingsProvider');
  }
  return ctx;
}
