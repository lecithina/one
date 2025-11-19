# Contributing to one-experimental

## Prerequisites

- Node.js >= 18.0.0
- pnpm >= 8.0.0
- Git

## Initial Setup

1. Clone the repository:
```bash
git clone https://github.com/refinio/one-experimental.git
cd one-experimental
```

2. Install dependencies:
```bash
pnpm install
```

3. Build all packages:
```bash
pnpm build
```

4. Run tests:
```bash
pnpm test
```

## Development Workflow

### Making Changes

1. Create a feature branch:
```bash
git checkout -b feature/your-feature-name
```

2. Make your changes to the relevant package(s) in `packages/`

3. Build and test:
```bash
pnpm build
pnpm test
```

4. Create a changeset:
```bash
pnpm changeset
```

Follow the prompts to document your changes.

5. Commit your changes:
```bash
git add .
git commit -m "feat: your feature description"
```

6. Push and create a PR:
```bash
git push origin feature/your-feature-name
```

### Working with Packages

#### Building a Specific Package

```bash
cd packages/core-exp
pnpm build
```

#### Testing a Specific Package

```bash
cd packages/core-exp
pnpm test
```

#### Adding Dependencies

For package-specific dependencies:
```bash
cd packages/core-exp
pnpm add some-package
```

For workspace dependencies:
```bash
cd packages/models-exp
pnpm add @refinio/one.core-exp@workspace:*
```

## Turborepo Commands

Turborepo caches build outputs for faster rebuilds.

```bash
# Build only changed packages
pnpm build

# Force rebuild (ignore cache)
pnpm build --force

# Run tests only for changed packages
pnpm test

# Clear Turborepo cache
rm -rf .turbo
```

## Publishing

Packages are published automatically via GitHub Actions when changesets are merged to `main`. Do not manually publish packages.

## Troubleshooting

### Clear all caches and rebuild

```bash
# Clean build artifacts
pnpm clean

# Remove node_modules
rm -rf node_modules packages/*/node_modules

# Clear pnpm cache
pnpm store prune

# Reinstall and rebuild
pnpm install
pnpm build
```

### Workspace dependency issues

If you see errors about workspace dependencies not found:

```bash
# Reinstall dependencies
pnpm install --force
```
