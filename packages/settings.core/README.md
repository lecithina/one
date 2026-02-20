# settings.core

Dynamic settings framework for LAMA. Modules register their settings sections, and settings.core provides storage and UI structure.

## Overview

`settings.core` is a **framework** that modules extend. Instead of hardcoded settings categories, modules dynamically register their own settings sections at runtime.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    settings.core (Framework)                    │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  SettingsRegistry - modules register sections here        │  │
│  └───────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  DynamicSettingsStorage - ONE.core backed storage         │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              ▲
                    register at init
                              │
    ┌─────────────────────────┼─────────────────────────┐
    │                         │                         │
┌─────────┐           ┌─────────────┐           ┌─────────────┐
│local.core│          │  chat.core  │           │  lama.core  │
│ TTS, STT │          │    Chat     │           │ AI, WordCloud│
└─────────┘           └─────────────┘           └─────────────┘
```

## Installation

```bash
npm install
npm run build
```

## Quick Start

### 1. Register Settings (Module Side)

```typescript
// In your module (e.g., local.core)
import { SettingsRegistry, defineSection, defineField } from '@settings/core';

SettingsRegistry.registerSection({
  id: 'tts',
  name: 'Text to Speech',
  module: 'local.core',
  order: 50,
  fields: [
    defineField({
      key: 'defaultModel',
      type: 'select',
      label: 'Default Model',
      default: 'chatterbox',
      options: [{ value: 'chatterbox', label: 'Chatterbox' }],
    }),
    defineField({
      key: 'speed',
      type: 'range',
      label: 'Speed',
      default: 1.0,
      min: 0.5,
      max: 2.0,
    }),
  ],
});
```

### 2. Use Storage

```typescript
import { DynamicSettingsStorage } from '@settings/core';

const storage = new DynamicSettingsStorage({ userEmail: 'user@example.com' });

// Get all settings
const settings = await storage.get();

// Update a section
await storage.updateSection('tts', { speed: 1.5 });

// Subscribe to changes
storage.subscribe((settings) => console.log('Changed:', settings));
```

### 3. Use in React

```typescript
function SettingsScreen() {
  const sections = SettingsRegistry.getSections();
  const [values, setValues] = useState({});

  return sections.map(section => (
    <Section key={section.id} section={section} values={values[section.id]} />
  ));
}
```

## Field Types

| Type | Description | Props |
|------|-------------|-------|
| `string` | Text input | - |
| `number` | Number input | `min`, `max`, `step` |
| `boolean` | Toggle | - |
| `select` | Dropdown | `options` |
| `range` | Slider | `min`, `max`, `step` |
| `password` | Password | `sensitive` |

## Sensitive Fields

Fields with `sensitive: true` are stored encrypted and not synced:

```typescript
defineField({
  key: 'apiKey',
  type: 'password',
  label: 'API Key',
  default: '',
  sensitive: true,
})
```

## Storage

| Data | Location | Synced |
|------|----------|--------|
| Regular settings | ONE.core | Yes (CHUM) |
| Sensitive fields | SettingsStore | No |

## API

```typescript
// Registry
SettingsRegistry.registerSection(section)
SettingsRegistry.getSections()
SettingsRegistry.getDefaults()
SettingsRegistry.validateSection(id, values)

// Storage
storage.get()
storage.getSection(id)
storage.updateSection(id, values)
storage.updateField(sectionId, key, value)
storage.resetSection(id)
storage.resetAll()
storage.subscribe(listener)
```

## Documentation

See [CLAUDE.md](./CLAUDE.md) for detailed documentation.
