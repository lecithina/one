# @refinio/one.core-expo

Expo/React Native platform adapter for `@refinio/one.core`.

> **Note:** This package replaces the older `@refinio/one.core.expo` package. The old package was a full copy of one.core with Expo-specific modifications. This new package is a minimal platform adapter that only contains the Expo-specific implementations and reuses browser implementations where possible.

## Overview

This package provides platform-specific implementations for running `@refinio/one.core` on Expo/React Native. It implements:

- **Crypto helpers** - Uses `expo-crypto` for secure random generation and hashing
- **Storage** - Uses `expo-file-system` for file-based storage
- **Settings store** - Uses `expo-secure-store` for encrypted settings storage
- **WebSocket** - Uses React Native's built-in WebSocket

It reuses browser implementations for:
- Scrypt key derivation (`crypto-scrypt`)
- HTTP fetch (`fetch-file`)
- HTTP POST (`post-json`)

## Installation

```bash
npm install @refinio/one.core @refinio/one.core-expo
# or
pnpm add @refinio/one.core @refinio/one.core-expo
```

### Peer Dependencies

Make sure you have the following Expo packages installed:

```bash
npx expo install expo-crypto expo-file-system expo-secure-store
```

## Usage

Import the platform loader **before** using any one.core functionality:

```typescript
// Import the platform loader first
import '@refinio/one.core-expo/load-expo';

// Then import and use one.core as normal
import { Instance } from '@refinio/one.core';

await Instance.init({
    email: 'user@example.com',
    name: 'my-instance',
    secret: 'password',
    directory: '/path/to/storage',
    initialRecipes: [...],
});
```

## Architecture

This package follows the **Provider Injection Pattern** used by one.core:

1. **one.core** exports provider interfaces and setter functions
2. **one.core-expo** implements these interfaces for Expo
3. **load-expo.ts** registers the implementations at startup

### Package Structure

```
one.core-expo/
├── src/
│   ├── load-expo.ts              # Platform loader entry point
│   └── system/
│       ├── crypto-helpers.ts     # expo-crypto implementation
│       ├── settings-store.ts     # expo-secure-store implementation
│       ├── storage-base.ts       # expo-file-system implementation
│       ├── storage-base-delete-file.ts
│       ├── storage-streams.ts    # Streaming file operations
│       └── websocket.ts          # React Native WebSocket
├── package.json
├── tsconfig.json
└── README.md
```

## Migration from one.core.expo

If you were using the old `@refinio/one.core.expo` package:

1. Remove the old package:
   ```bash
   npm uninstall @refinio/one.core.expo
   ```

2. Install the new packages:
   ```bash
   npm install @refinio/one.core @refinio/one.core-expo
   ```

3. Update your imports:
   ```typescript
   // Old (don't use)
   import '@refinio/one.core.expo/lib/system/load-expo';
   import { Instance } from '@refinio/one.core.expo';

   // New
   import '@refinio/one.core-expo/load-expo';
   import { Instance } from '@refinio/one.core';
   ```

4. Remove any Metro bundler overrides that redirected one.core to one.core.expo.

## Requirements

- Expo SDK 50+
- React Native 0.73+
- Node.js 18+

## License

CC-BY-NC-SA-2.5; portions MIT License

## Contributing

This package is part of the [REFINIO one-experimental monorepo](https://github.com/refinio/one-experimental).
