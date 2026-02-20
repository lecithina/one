/**
 * Word Cloud Settings Hook
 * Provides configurable settings for the KeywordCloud component
 */

import { useState, useCallback } from 'react';

export interface WordCloudSettings {
  maxWordsPerSubject: number;
  minWordFrequency: number;
  fontScaleMin: number;
  fontScaleMax: number;
  colorScheme: 'viridis' | 'plasma' | 'blues' | 'greens' | 'oranges' | 'greys';
  layoutDensity: 'compact' | 'medium' | 'spacious';
  relatedWordThreshold: number;
  showSummaryKeywords: boolean;
}

const DEFAULT_SETTINGS: WordCloudSettings = {
  maxWordsPerSubject: 15,
  minWordFrequency: 1,
  fontScaleMin: 0.8,
  fontScaleMax: 2.0,
  colorScheme: 'blues',
  layoutDensity: 'medium',
  relatedWordThreshold: 0.5,
  showSummaryKeywords: true
};

export const useWordCloudSettings = () => {
  const [settings, setSettings] = useState<WordCloudSettings>(DEFAULT_SETTINGS);
  const [loading, _setLoading] = useState(false);
  const [error, _setError] = useState<string | null>(null);

  const updateSettings = useCallback((partial: Partial<WordCloudSettings>) => {
    setSettings(prev => ({ ...prev, ...partial }));
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  return {
    settings,
    updateSettings,
    resetSettings,
    loading,
    error,
    DEFAULT_SETTINGS
  };
};
