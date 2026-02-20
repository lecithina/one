# settings.core

Dynamic settings framework for LAMA. Modules register their settings sections, and settings.core provides UI structure and ONE.core-native storage.

## Key Design: IoM Remote Management

Settings are stored as **proper ONE.core versioned objects** (not JSON blobs) to enable:
- **Remote management** via IoM (Internet of Machines)
- **Fine-grained CHUM sync** per module
- **Orchestration** of multiple instances
- **Access control** per settings category

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Instance                                │
│                            │                                    │
│                            ▼                                    │
│                    InstanceSettings ◄─── IoM can access/manage  │
│                     (compound ref)                              │
│           ┌────────────┼────────────┐                          │
│           ▼            ▼            ▼                          │
│    ModuleSettings  ModuleSettings  ModuleSettings              │
│       (tts)          (stt)         (chat)                      │
│    [versioned]     [versioned]   [versioned]                   │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    settings.core (Framework)                    │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  SettingsRegistry - modules register sections dynamically │  │
│  └───────────────────────────────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  InstanceSettingsStorage - ONE.core native objects        │  │
│  │    - InstanceSettings: compound with module refs          │  │
│  │    - ModuleSettings: per-module versioned objects         │  │
│  │    - Sensitive fields → SettingsStore (local, encrypted)  │  │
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

## ONE.core Data Model

```
Instance (existing)
    └─→ InstanceSettings
          ├─ instance: SHA256IdHash<Instance>  [ID]
          ├─ modules: Map<moduleId, SHA256IdHash<ModuleSettings>>
          └─ updatedAt: number

ModuleSettings (per module)
    ├─ moduleId: string  [ID] (e.g., "tts", "stt", "chat")
    ├─ instance: SHA256IdHash<Instance>  [ID]
    ├─ data: Record<string, any>  (settings values)
    ├─ schemaVersion: number
    └─ updatedAt: number
```

This structure allows:
- Each module's settings versioned independently
- Remote instance can request/update specific module settings
- CHUM syncs only changed modules
- Access control per module (share TTS settings but not API keys)

## IoM Usage

### Remote Settings Access

```typescript
// From orchestrating instance (IoM controller)
import { getObjectByIdHash } from '@refinio/one.core';

// Get remote instance's settings
const instanceSettings = await getObjectByIdHash(remoteInstanceSettingsIdHash);

// Get specific module settings
const ttsSettingsIdHash = instanceSettings.obj.modules.get('tts');
const ttsSettings = await getObjectByIdHash(ttsSettingsIdHash);

console.log('Remote TTS model:', ttsSettings.obj.data.defaultModel);
```

### Remote Settings Update

```typescript
// Update remote instance's TTS settings
const updatedTTS: ModuleSettings = {
  $type$: 'ModuleSettings',
  moduleId: 'tts',
  instance: remoteInstanceIdHash,
  data: { defaultModel: 'whisper-large', speed: 1.2 },
  schemaVersion: 1,
  updatedAt: Date.now(),
};

await storeVersionedObject(updatedTTS);
// CHUM will sync to remote instance
```

### Recipes Registration

```typescript
// During instance initialization
import { SettingsRecipes } from '@settings/core';

await initInstance({
  initialRecipes: [
    ...otherRecipes,
    ...SettingsRecipes,  // InstanceSettingsRecipe, ModuleSettingsRecipe
  ],
});
```

## refinio.api Integration

SettingsPlan exposes settings operations via PlanRegistry for remote orchestration over QUIC/REST/MCP.

### SettingsPlan Operations

| Operation | Description |
|-----------|-------------|
| `settings:getAll` | Get all settings for the instance |
| `settings:getSection` | Get settings for a specific module |
| `settings:updateSection` | Update settings for a module |
| `settings:updateField` | Update a single field |
| `settings:resetSection` | Reset module to defaults |
| `settings:listModules` | List all registered settings modules |
| `settings:getModuleSchema` | Get field schema for UI generation |
| `settings:invalidateCache` | Force reload from storage |

### Setup with ModuleRegistry

```typescript
import { ModuleRegistry, PlanRegistry } from '@refinio/refinio.api';
import { SettingsModule, registerSettingsPlan } from '@settings/core';
import { getInstanceIdHash } from '@refinio/one.core';

// Create registries
const moduleRegistry = new ModuleRegistry();
const planRegistry = new PlanRegistry();

// Supply core dependencies
moduleRegistry.supply('InstanceIdHash', getInstanceIdHash());

// Register settings module
moduleRegistry.register(new SettingsModule());

// Initialize (handles dependency order)
await moduleRegistry.initAll();

// Register with PlanRegistry for transport access
const settingsModule = moduleRegistry.getModule<SettingsModule>('SettingsModule');
registerSettingsPlan(planRegistry, settingsModule!.getPlan()!);
```

### Remote Invocation

```typescript
// Via PlanRegistry (any transport)
const result = await planRegistry.execute('settings', 'getSection', {
  moduleId: 'tts'
});
console.log(result.product.values);
// { defaultModel: 'chatterbox', speed: 1.0 }

// Update remote instance settings
await planRegistry.execute('settings', 'updateSection', {
  moduleId: 'tts',
  values: { speed: 1.5 }
});
```

### IoM Orchestration Flow

```
IoM Controller (browser/phone)
        │
        ▼ (QUIC/REST via refinio.api)
   PlanRegistry.execute('settings', 'updateSection', {
     moduleId: 'tts',
     values: { voice: 'en-US', speed: 1.2 }
   })
        │
        ▼
   SettingsPlan.updateSection()
        │
        ▼
   InstanceSettingsStorage.updateSection()
        │
        ▼ (CHUM sync)
   ModuleSettings stored + replicated to other instances
```

### Direct Access (without ModuleRegistry)

```typescript
import { InstanceSettingsStorage, SettingsPlan } from '@settings/core';
import { getInstanceIdHash } from '@refinio/one.core';

// Create storage directly
const storage = new InstanceSettingsStorage({
  instanceIdHash: getInstanceIdHash()
});

// Create plan
const settingsPlan = new SettingsPlan(storage);

// Use directly
const all = await settingsPlan.getAll();
await settingsPlan.updateField({ moduleId: 'tts', key: 'speed', value: 1.5 });
```

## Core Concepts

### SettingsRegistry

Singleton that holds all registered settings sections:

```typescript
import { SettingsRegistry, defineSection, defineField } from '@settings/core';

// Register a section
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

// Get all sections (sorted by order)
const sections = SettingsRegistry.getSections();

// Get defaults for all sections
const defaults = SettingsRegistry.getDefaults();
```

### DynamicSettingsStorage

ONE.core-backed storage that works with the registry:

```typescript
import { DynamicSettingsStorage } from '@settings/core';

const storage = new DynamicSettingsStorage({ userEmail: 'user@example.com' });

// Get all settings
const settings = await storage.get();

// Update a section
await storage.updateSection('tts', { speed: 1.5 });

// Update a single field
await storage.updateField('tts', 'defaultModel', 'whisper');

// Subscribe to changes
const unsubscribe = storage.subscribe((settings) => {
  console.log('Settings changed:', settings);
});
```

### Field Types

| Type | Description | Extra Props |
|------|-------------|-------------|
| `string` | Text input | - |
| `number` | Number input | `min`, `max`, `step` |
| `boolean` | Toggle switch | - |
| `select` | Dropdown | `options: { value, label }[]` |
| `range` | Slider | `min`, `max`, `step` |
| `password` | Password input | `sensitive: true` |
| `custom` | Custom component | `component` |

### Sensitive Fields

Fields marked `sensitive: true` are stored in SettingsStore (encrypted, local-only) instead of ONE.core (which syncs via CHUM):

```typescript
defineField({
  key: 'apiKey',
  type: 'password',
  label: 'API Key',
  default: '',
  sensitive: true,  // Stored encrypted, not synced
}),
```

## Module Integration

### Registering Settings (Module Side)

Each module creates a settings file:

```typescript
// local.core/src/settings/tts-settings.ts
import { SettingsRegistry, defineSection, defineField } from '@settings/core';

export const TTSSettingsSection = defineSection({
  id: 'tts',
  name: 'Text to Speech',
  module: 'local.core',
  order: 50,
  fields: [
    // ... field definitions
  ],
});

export function registerTTSSettings(): void {
  SettingsRegistry.registerSection(TTSSettingsSection);
}
```

### Registration Entry Point

```typescript
// local.core/src/settings/index.ts
export function registerLocalCoreSettings(): void {
  registerTTSSettings();
  registerSTTSettings();
}
```

### App Initialization

```typescript
// App startup
import { registerLocalCoreSettings } from '@local/core/settings';
import { registerChatCoreSettings } from '@chat/core/settings';

registerLocalCoreSettings();
registerChatCoreSettings();
// ... other modules

// Now SettingsRegistry has all sections
```

## UI Integration

### React Hook

```typescript
import { useSettings } from '@settings/core';

function SettingsScreen() {
  const { sections, values, updateField, loading } = useSettings();

  if (loading) return <Loading />;

  return (
    <>
      {sections.map(section => (
        <SettingsSection
          key={section.id}
          section={section}
          values={values[section.id]}
          onChange={(key, value) => updateField(section.id, key, value)}
        />
      ))}
    </>
  );
}
```

### Auto-Generated UI

The registry provides enough metadata to auto-generate settings UI:

```typescript
function SettingsField({ field, value, onChange }) {
  switch (field.type) {
    case 'boolean':
      return <Switch value={value} onValueChange={onChange} />;
    case 'select':
      return <Select options={field.options} value={value} onChange={onChange} />;
    case 'range':
      return <Slider min={field.min} max={field.max} value={value} onChange={onChange} />;
    // ...
  }
}
```

## Storage Strategy

| Data Type | Storage | Synced via CHUM |
|-----------|---------|-----------------|
| Regular settings | ONE.core (DynamicSettings object) | Yes |
| Sensitive fields | SettingsStore (encrypted) | No |

## File Structure

```
settings.core/
├── src/
│   ├── index.ts                    # Main exports
│   ├── registry/
│   │   └── SettingsRegistry.ts     # Dynamic registration
│   ├── storage/
│   │   ├── InstanceSettingsStorage.ts # ONE.core native storage (IoM)
│   │   ├── DynamicSettingsStorage.ts  # ONE.core storage
│   │   └── OneCoreSettingsStorage.ts  # Legacy storage
│   ├── plans/
│   │   ├── index.ts                # Plan exports
│   │   ├── SettingsPlan.ts         # refinio.api Plan
│   │   └── SettingsModule.ts       # ModuleRegistry integration
│   ├── recipes/
│   │   ├── InstanceSettingsRecipe.ts  # ONE.core recipes
│   │   └── UserSettingsRecipe.ts      # Legacy recipe
│   ├── hooks/
│   │   ├── SettingsProvider.tsx    # React context
│   │   └── useSettings.ts          # React hook
│   ├── types/
│   │   └── settings.ts             # Legacy types
│   └── utils/
│       └── defaults.ts             # Legacy defaults
```

## Migration from Legacy

The old hardcoded `UserSettings` type is still exported for compatibility. New code should use the dynamic registry:

```typescript
// Old (hardcoded categories)
import { UserSettings, AISettings } from '@settings/core';

// New (dynamic sections)
import { SettingsRegistry, AllSettings } from '@settings/core';
```

## Best Practices

1. **Register early**: Call registration functions before app UI renders
2. **Use defineSection/defineField**: Type-safe helpers for section definitions
3. **Set order**: Use `order` to control section placement in UI
4. **Mark sensitive**: API keys, tokens should have `sensitive: true`
5. **Provide defaults**: Every field must have a `default` value
6. **Add validation**: Use `validate` function for complex validation

## Commands

```bash
pnpm build    # Compile TypeScript
pnpm clean    # Remove compiled files
```
