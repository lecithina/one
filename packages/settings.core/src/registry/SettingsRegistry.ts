/**
 * SettingsRegistry - Dynamic settings section registration
 *
 * Modules (chat.core, lama.core, local.core, etc.) register their settings
 * sections here. The UI and storage are generated from registered sections.
 */

import type { ReactNode, ComponentType } from 'react';

/**
 * A settings field definition
 */
export interface SettingsField<T = any> {
  key: string;
  type: 'string' | 'number' | 'boolean' | 'select' | 'range' | 'password' | 'custom';
  label: string;
  description?: string;
  default: T;
  options?: { value: T; label: string }[]; // For 'select' type
  min?: number; // For 'number' and 'range'
  max?: number;
  step?: number;
  validate?: (value: T) => string | null; // Returns error message or null
  sensitive?: boolean; // If true, stored in SettingsStore (encrypted, local-only)
}

/**
 * A settings section registered by a module
 */
export interface SettingsSection {
  /** Unique section ID (e.g., 'tts', 'stt', 'chat', 'ai') */
  id: string;

  /** Display name for UI */
  name: string;

  /** Optional icon name or component */
  icon?: string | ComponentType;

  /** Module that registered this section */
  module: string;

  /** Sort order in settings UI (lower = higher) */
  order?: number;

  /** Fields in this section */
  fields: SettingsField[];

  /** Optional custom component to render this section */
  component?: ComponentType<SettingsSectionProps>;
}

/**
 * Props passed to custom section components
 */
export interface SettingsSectionProps {
  section: SettingsSection;
  values: Record<string, any>;
  onChange: (key: string, value: any) => void;
}

/**
 * Settings values for a section
 */
export type SectionValues = Record<string, any>;

/**
 * All settings values keyed by section ID
 */
export type AllSettings = Record<string, SectionValues>;

type RegistryListener = (sections: SettingsSection[]) => void;

/**
 * Registry for dynamic settings sections
 */
class SettingsRegistryImpl {
  private sections: Map<string, SettingsSection> = new Map();
  private listeners: Set<RegistryListener> = new Set();

  /**
   * Register a settings section from a module
   */
  registerSection(section: SettingsSection): void {
    if (this.sections.has(section.id)) {
      console.warn(`[SettingsRegistry] Section '${section.id}' already registered, overwriting`);
    }

    this.sections.set(section.id, section);
    console.log(`[SettingsRegistry] Registered section '${section.id}' from ${section.module}`);
    this.notifyListeners();
  }

  /**
   * Unregister a section
   */
  unregisterSection(id: string): void {
    if (this.sections.delete(id)) {
      console.log(`[SettingsRegistry] Unregistered section '${id}'`);
      this.notifyListeners();
    }
  }

  /**
   * Get all registered sections, sorted by order
   */
  getSections(): SettingsSection[] {
    return Array.from(this.sections.values()).sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  /**
   * Get a specific section by ID
   */
  getSection(id: string): SettingsSection | null {
    return this.sections.get(id) ?? null;
  }

  /**
   * Check if a section is registered
   */
  hasSection(id: string): boolean {
    return this.sections.has(id);
  }

  /**
   * Get default values for all sections
   */
  getDefaults(): AllSettings {
    const defaults: AllSettings = {};
    for (const section of this.sections.values()) {
      defaults[section.id] = this.getSectionDefaults(section);
    }
    return defaults;
  }

  /**
   * Get default values for a specific section
   */
  getSectionDefaults(section: SettingsSection): SectionValues {
    const values: SectionValues = {};
    for (const field of section.fields) {
      values[field.key] = field.default;
    }
    return values;
  }

  /**
   * Validate values for a section
   */
  validateSection(sectionId: string, values: SectionValues): Map<string, string> {
    const errors = new Map<string, string>();
    const section = this.sections.get(sectionId);
    if (!section) return errors;

    for (const field of section.fields) {
      if (field.validate) {
        const error = field.validate(values[field.key]);
        if (error) {
          errors.set(field.key, error);
        }
      }
    }

    return errors;
  }

  /**
   * Get all sensitive field keys (for separate storage)
   */
  getSensitiveFields(): { sectionId: string; key: string }[] {
    const sensitive: { sectionId: string; key: string }[] = [];
    for (const section of this.sections.values()) {
      for (const field of section.fields) {
        if (field.sensitive) {
          sensitive.push({ sectionId: section.id, key: field.key });
        }
      }
    }
    return sensitive;
  }

  /**
   * Subscribe to registry changes
   */
  subscribe(listener: RegistryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    const sections = this.getSections();
    for (const listener of this.listeners) {
      try {
        listener(sections);
      } catch (error) {
        console.error('[SettingsRegistry] Listener error:', error);
      }
    }
  }
}

// Singleton instance
export const SettingsRegistry = new SettingsRegistryImpl();

// Helper to create a section with type safety
export function defineSection(section: SettingsSection): SettingsSection {
  return section;
}

// Helper to create a field with type inference
export function defineField<T>(field: SettingsField<T>): SettingsField<T> {
  return field;
}
