# Using one-experimental as a Git Submodule

This guide explains how to use the `one-experimental` monorepo as a git submodule inside another pnpm monorepo. This is the recommended approach when you are actively developing both your application and the shared packages simultaneously.

For consuming published packages via the npm registry instead, see the "Installing Published Packages" section in [CLAUDE.md](./CLAUDE.md).

## When to Use This Approach

Use the submodule approach when:
- You need to make changes to one-experimental packages alongside your application
- You want immediate feedback without waiting for a publish cycle
- Multiple team members need to stay in sync on shared package changes

## Prerequisites

- Your parent project is a **pnpm monorepo** with a `pnpm-workspace.yaml`
- Git 2.20+ (for submodule support)
- Node.js >= 18.0.0
- pnpm >= 9.5.0 (required for `catalog:` protocol used by one-experimental)

## Step 1: Add the Submodule

From your parent monorepo root:

```bash
git submodule add https://github.com/refinio/one-experimental.git submodules/one-experimental
git commit -m "Add one-experimental as submodule"
```

Verify it initialized correctly:

```bash
git submodule update --init --recursive
```

## Step 2: Install Submodule Dependencies

The submodule has its own `pnpm-workspace.yaml` and dependency tree. Install its dependencies separately:

```bash
cd submodules/one-experimental
pnpm install
cd ../..
```

## Step 3: Reference Submodule Packages with `link:`

In each parent package that needs shared packages, add `link:` dependencies pointing into the submodule. The `link:` protocol creates symlinks so changes are reflected immediately.

Edit `packages/my-app/package.json`:

```json
{
  "name": "@myorg/my-app",
  "dependencies": {
    "@refinio/one.core-exp": "link:../../submodules/one-experimental/packages/one.core-exp",
    "@refinio/one.models-exp": "link:../../submodules/one-experimental/packages/one.models-exp",
    "@refinio/chat.core": "link:../../submodules/one-experimental/packages/chat.core",
    "@refinio/lama.core": "link:../../submodules/one-experimental/packages/lama.core"
  }
}
```

The relative path pattern is `../../submodules/one-experimental/packages/<package-dir>` (adjust the number of `../` based on your package's depth).

## Step 4: Install Parent Dependencies

```bash
# From parent monorepo root
pnpm install
```

Verify the symlinks are created:

```bash
ls -la node_modules/@refinio
# Should show symlinks pointing into submodules/one-experimental/packages/*
```

## Step 5: Configure Build Scripts

The shared packages must be built before your application packages can use them. Set this up with a `build:shared` script in the parent root `package.json` and per-package build scripts that build shared deps first.

### Parent root `package.json`

```json
{
  "scripts": {
    "build:shared": "cd submodules/one-experimental && pnpm turbo build",
    "build": "pnpm run build:shared && pnpm turbo build",
    "clean:shared": "cd submodules/one-experimental && pnpm turbo clean",
    "clean": "pnpm run clean:shared && pnpm turbo clean"
  }
}
```

### Per-package build scripts

Each package in your parent monorepo should build shared dependencies first, then build itself:

```json
{
  "name": "@myorg/my-app",
  "scripts": {
    "build": "pnpm run build:shared && pnpm turbo build --filter=@myorg/my-app",
    "build:shared": "cd ../../submodules/one-experimental && pnpm turbo build",
    "dev": "pnpm run build:shared && your-dev-command"
  }
}
```

This ensures the shared `dist/` directories are populated before TypeScript tries to resolve imports from the linked packages.

### Turborepo configuration

If your parent project uses Turborepo, you may want to exclude the submodule from its task graph since it has its own Turborepo setup. Add to your parent `turbo.json`:

```json
{
  "globalPassThroughEnv": ["*"],
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    }
  }
}
```

The `link:` packages are external to Turborepo's dependency graph, so Turborepo won't try to build them. The `build:shared` script handles that explicitly.

## Available Packages

All packages use the `@refinio/` scope. Reference them by their directory name under `packages/`:

| Package | Directory | Description |
|---------|-----------|-------------|
| `@refinio/one.core-exp` | `one.core-exp` | Decentralized object storage and synchronization |
| `@refinio/one.models-exp` | `one.models-exp` | Domain models and infrastructure |
| `@refinio/api` | `refinio.api` | Instance-based API server with QUICVC transport |
| `@refinio/assembly.core` | `assembly.core` | Assembly/story tracking |
| `@refinio/chat.baileys` | `chat.baileys` | WhatsApp integration via Baileys |
| `@refinio/chat.core` | `chat.core` | Chat and messaging |
| `@refinio/chat.media` | `chat.media` | Media handling for chat |
| `@refinio/connection.btle` | `connection.btle` | Bluetooth LE connections |
| `@refinio/connection.core` | `connection.core` | P2P connection management |
| `@refinio/contact.core` | `contact.core` | Contact management |
| `@refinio/cube.core` | `cube.core` | OLAP cube operations |
| `@refinio/cube.space` | `cube.space` | Spatial cube dimensions |
| `@refinio/cube.time` | `cube.time` | Time-based cube dimensions |
| `@refinio/device.core` | `device.core` | Device management and discovery |
| `@refinio/lama.core` | `lama.core` | LAMA shared business logic |
| `@refinio/lama.ui` | `lama.ui` | LAMA React UI components (source-delivered) |
| `@refinio/local.core` | `local.core` | Local inference and services |
| `@refinio/mcp.core` | `mcp.core` | Model Context Protocol integration |
| `@refinio/meaning.core` | `meaning.core` | Semantic meaning extraction |
| `@refinio/memory.core` | `memory.core` | Memory and knowledge management |
| `@refinio/one.discovery` | `one.discovery` | Network discovery |
| `@refinio/one.knowledge` | `one.knowledge` | Knowledge graph operations |
| `@refinio/orchestration.core` | `orchestration.core` | Task orchestration |
| `@refinio/policy.core` | `policy.core` | Policy management |
| `@refinio/quicvc-protocol` | `quicvc-protocol` | QUIC with verifiable credentials |
| `@refinio/rss.core` | `rss.core` | RSS feed ingestion |
| `@refinio/settings.core` | `settings.core` | Dynamic settings registry |
| `@refinio/sync.core` | `sync.core` | Synchronization primitives |
| `@refinio/transport.browser` | `transport.browser` | Browser transport layer |
| `@refinio/transport.core` | `transport.core` | Transport abstractions |
| `@refinio/transport.node` | `transport.node` | Node.js transport (WebRTC) |
| `@refinio/trust.abac` | `trust.abac` | Attribute-based access control |
| `@refinio/trust.core` | `trust.core` | Trust and identity system |
| `@refinio/ui.core` | `ui.core` | Platform-agnostic UI infrastructure |

## Day-to-Day Workflow

### Pulling submodule updates

When the shared monorepo has new commits:

```bash
cd submodules/one-experimental
git pull origin main
cd ../..
git add submodules/one-experimental
git commit -m "Update one-experimental submodule"
```

### Making changes to shared packages

Edit files directly in `submodules/one-experimental/`. Rebuild and test:

```bash
# Rebuild just the shared packages
pnpm run build:shared

# Or rebuild everything
pnpm run build
```

When ready, commit and push from inside the submodule:

```bash
cd submodules/one-experimental
git add -A && git commit -m "feat: my change"
git push origin main
cd ../..

# Update the submodule reference in the parent
git add submodules/one-experimental
git commit -m "Update one-experimental submodule"
```

### Cloning a project that uses the submodule

New team members need to initialize the submodule after cloning:

```bash
git clone --recurse-submodules https://github.com/your-org/your-project.git

# Or if already cloned without --recurse-submodules:
git submodule update --init --recursive
```

Then install dependencies for both repos:

```bash
# Install submodule deps
cd submodules/one-experimental && pnpm install && cd ../..

# Install parent deps
pnpm install

# Build everything
pnpm run build
```

## Troubleshooting

### TypeScript can't find types from linked packages

Make sure the shared packages are built first. The `dist/` directories must exist for TypeScript to resolve type declarations:

```bash
pnpm run build:shared
```

### `ERR_PNPM_FETCH_404` for @refinio packages

This means pnpm is trying to fetch from the npm registry instead of using the local link. Check that:
1. The `link:` path in your package.json is correct
2. You ran `pnpm install` after adding the link dependency
3. The path resolves to an actual package directory with a `package.json`

### Submodule shows as dirty / modified

The submodule has its own `.git` and tracks changes independently. If `git status` shows the submodule as modified, either:
- Commit changes inside the submodule, or
- Discard with `cd submodules/one-experimental && git checkout .`

### Build order issues

If you see errors about missing exports or types during build, the shared packages may not have been built yet. Always run `pnpm run build:shared` before building parent packages.
