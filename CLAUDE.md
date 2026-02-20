# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Monorepo Overview

This is a **pnpm + Turborepo monorepo** containing experimental versions of ONE packages. The monorepo was created by merging git histories from separate repositories:
- `@refinio/one.core-exp` (packages/one.core-exp) - Decentralized object storage and synchronization
- `@refinio/one.models-exp` (packages/one.models-exp) - Domain models and infrastructure built on one.core

**Package Manager:** pnpm 9.15.0 (required for catalog: protocol)
**Build Tool:** Turborepo
**Node Version:** >=18.0.0

**Adding new packages:** See [ADDING_PACKAGES.md](./ADDING_PACKAGES.md) for a complete guide on merging package history, updating configurations, and integrating with the publish workflows.

**Using as a submodule:** See [SUBMODULE_SETUP.md](./SUBMODULE_SETUP.md) for how to use this monorepo as a git submodule inside another pnpm monorepo for active co-development.

## Development Commands

All commands run from the **monorepo root** and execute across all packages via Turborepo:

```bash
# Install dependencies (use pnpm, not npm)
pnpm install

# Build all packages (respects dependency order)
pnpm build

# Run tests across all packages
pnpm test

# Run linting across all packages
pnpm lint

# Clean build artifacts
pnpm clean
```

### Running Commands in Individual Packages

To work on a specific package:
```bash
cd packages/core-exp
npm run build        # Build just this package
npm test             # Run tests for this package

cd packages/models-exp
npm run build:src    # Build source only
npm run build:test   # Build tests only
```

### Important Testing Note

Per user configuration (`.claude/CLAUDE.md`):
```bash
pnpm test          # Run tests once (--run flag is automatically added)
turbo run test     # Same as above
```

Without the `--run` flag, tests run in watch mode. The root `package.json` already includes this flag.

## Turborepo Configuration

Defined in `turbo.json`:
- **build** - Depends on upstream packages being built first (`^build`)
- **test** - Depends on local build completing, not cached
- **lint** - No dependencies, not cached
- **clean** - Not cached

Build outputs: `dist/**`, `build/**`, `lib/**`

## Publishing Workflow

### Automatic Publishing
**Automatic publishing** on every push to `main` or PR to `main` via GitHub Actions.

**Smart Publishing:**
- Detects which packages changed using git diff
- Only publishes packages with actual changes
- Publishes to GitHub Packages registry (`@refinio` scope)

### Manual Publishing
**Trigger:** GitHub Actions > "Manual Publish (GH Packages)" > Run workflow

**Options:**
- Choose which packages to publish (one.core-exp, one.models-exp, or both)
- Specify custom dist-tag (or leave empty to use branch name)
- Publishes even if no changes detected

**Use cases:**
- Republish packages without code changes
- Create packages with custom dist-tags
- Force publish after fixing GitHub Packages issues

### Version Format
`base-version-commitHash` (e.g., `0.6.1-beta-3-a1b2c3d`)
- Base version from `package.json` in each package
- Short commit SHA automatically appended
- Branch becomes npm dist-tag (normalized: `feature/foo` → `feature--foo`)

### Installing Published Packages

**Prerequisites:** Create `.npmrc` in your consuming project:
```
@refinio:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

**Install latest from a branch:**
```bash
npm install @refinio/one.core-exp@main
npm install @refinio/one.models-exp@feature--foo
```

**Install specific commit version:**
```bash
npm install @refinio/one.core-exp@0.6.1-beta-3-a1b2c3d
```

### Bumping Base Versions

To change the base version (e.g., `0.6.1-beta-3` → `0.6.2-beta-1`):
1. Edit `version` field in `packages/[package]/package.json`
2. Commit and push
3. Next build automatically appends new commit hash

## Package-Specific Documentation

Each package has its own CLAUDE.md with detailed architecture and development instructions:

- **packages/core-exp/CLAUDE.md** - Comprehensive guide to ONE.core architecture:
  - Object model (content-addressable storage, SHA-256 hashing)
  - Versioned objects & ID hashes
  - CHUM synchronization protocol
  - Storage layers and reverse maps
  - CRDTs for conflict resolution
  - Cryptography and keychain management

- **packages/models-exp/CLAUDE.md** - Models and infrastructure guide:
  - Domain models (health, chat, documents)
  - API layer architecture
  - FileSystem implementations
  - Connection establishment protocols
  - **CRITICAL**: Pairing and access rights requirements
  - Authenticator strategies

## Common Workflows

### Making Changes to one.core-exp

```bash
cd packages/core-exp
# Make changes to src/
npm run build                              # Build TypeScript
npx mocha test/build/instance-test.js --exit  # Run specific test
```

**Important**: Tests run against compiled files in `test/build/`, not source. Always build before testing.

### Making Changes to one.models-exp

```bash
cd packages/models-exp
# Make changes to src/
npm run build:src                          # Build source
npm run build:test                         # Build tests
npx mocha --exit test/ChannelManager-test.js  # Run specific test
```

### Cross-Package Changes

If you modify one.core-exp and need to test in one.models-exp:
```bash
pnpm build    # Build all packages (Turborepo handles dependency order)
cd packages/models-exp
npm test      # Tests will use newly built one.core-exp
```

The workspace dependency `"@refinio/one.core-exp": "workspace:*"` in models-exp ensures it uses the local version.

## Architecture Relationships

**Dependency flow**: `one.core-exp` ← `one.models-exp`

- **one.core-exp** is the foundation layer:
  - Content-addressable object storage
  - Microdata serialization (HTML-like format)
  - Recipe system for object schemas
  - CHUM sync protocol
  - Version tracking and merging
  - Platform-agnostic storage (Node.js/Browser)

- **one.models-exp** builds on one.core:
  - Domain-specific models (Person, Chat, Health data)
  - High-level API abstractions
  - Virtual filesystem layer
  - Connection management with plugins
  - Pairing and access control
  - Authenticator strategies

**Key Integration Points**:
- Models define recipes that extend one.core's recipe system
- Models use one.core's storage APIs for persistence
- Models implement CHUM sync with domain-specific filtering
- Models use one.core's crypto APIs for encryption/signing

## Internal Dependency Rule

**ALL** inter-package references within this monorepo MUST follow this pattern:

```json
{
  "peerDependencies": {
    "@refinio/package-name": "*"
  },
  "devDependencies": {
    "@refinio/package-name": "workspace:*"
  }
}
```

This means:
- Packages declare each other as **peer dependencies** with `"*"` (any version)
- During development, pnpm resolves them via **workspace** protocol in devDependencies
- Consumers of these packages can install any compatible version
- Never put internal packages in regular `dependencies` — always peer + dev

**Important:** `one.core` and `one.models` use the `-exp` suffix in this repo:
- `@refinio/one.core-exp` (not `@refinio/one.core`)
- `@refinio/one.models-exp` (not `@refinio/one.models`)

All other packages keep their original `@refinio/` names.

## TypeScript Configuration

Both packages use:
- **ESNext target** with NodeNext modules
- **Strict mode enabled**
- **Composite project** structure
- **Import extensions required** - use `.js` in imports even for `.ts` files
- **Verbatim module syntax**

Both are ESM-only (`"type": "module"` in package.json).

## Git History Preservation

This monorepo preserves the complete git history from the original repositories:
- Commits prior to monorepo setup reference original repo structures
- Current structure: all packages under `packages/` directory
- Original repos: `juergengeck/one.core` and `juergengeck/one.models`

## Important Caveats

### one.core-exp Specific
- Microdata format is VERY strict (no spaces/newlines, exact property order)
- Recipe property order affects hash computation
- Version maps track object versions, reverse maps track references UP the tree
- Plans control ALL object creation (ensures idempotency)
- Platform-specific code selected at build time

### one.models-exp Specific
- **Pairing alone does NOT sync contacts** - must grant access rights after pairing
- Multiple ChannelManager implementations exist (verify which is active)
- Known race condition in ChannelManager cache updates
- Connection plugin architecture provides layered functionality

### Testing Gotchas
- **one.core-exp**: Tests run from `test/build/`, must build before testing
- **one.models-exp**: Tests also require build step before execution
- Both packages use Mocha with Chai for testing
- Source maps enabled for debugging compiled tests
