# one-experimental

Experimental versions of ONE packages.

## Packages

- `@refinio/one.core-exp` - Experimental version of one.core
- `@refinio/one.models-exp` - Experimental version of one.models

## Development

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Run linting
pnpm lint
```

## Publishing Workflow

This monorepo automatically publishes packages to GitHub Packages on pushes to `main` and pull requests targeting `main`.

### How It Works

- **Version Format**: `base-version-commitHash` (e.g., `0.6.1-beta-3-a1b2c3d`)
- **Branch Tags**: Each branch gets a dist-tag (e.g., `main`, `pr-123`)
- **Smart Publishing**: Only changed packages are published
- **No Git Tags**: Versions are ephemeral and tied to commits, not git tags

### Publishing Trigger

On every push to `main` or PR to `main`:
1. GitHub Actions detects which packages changed
2. Builds all packages using Turborepo
3. Publishes only changed packages with `base-sha` version
4. Tags with normalized branch name

### Installing Published Packages

**Prerequisites**: Create or update `.npmrc` in your project:
```
@refinio:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

**Install from a branch** (always gets latest build from that branch):
```bash
npm install @refinio/one.core-exp@main
npm install @refinio/one.models-exp@feature-foo
```

**Install specific commit version**:
```bash
npm install @refinio/one.core-exp@0.6.1-beta-3-a1b2c3d
npm install @refinio/one.models-exp@14.1.0-beta-5-a1b2c3d
```

### Version Bumping

To bump the base version (the part before `-sha`):
1. Edit `package.json` in the respective package
2. Update the `version` field (e.g., `0.6.1-beta-3` → `0.6.2-beta-1`)
3. Commit and push

The next build will use the new base version with the commit hash appended.

## Repository Structure

```
one-experimental/
├── .changeset/           # Changeset files for version management
├── .github/
│   └── workflows/        # GitHub Actions workflows
├── packages/
│   ├── core-exp/        # @refinio/one.core-exp
│   └── models-exp/      # @refinio/one.models-exp
├── package.json          # Root package.json
├── pnpm-workspace.yaml   # pnpm workspace configuration
├── turbo.json           # Turborepo configuration
└── README.md
```

## History Preservation

This monorepo was created by merging the following repositories while preserving their git histories:
- `https://github.com/juergengeck/one.core` → `packages/one.core-exp`
- `https://github.com/juergengeck/one.models` → `packages/one.models-exp`

## Adding New Packages

To add additional packages to this monorepo while preserving their git history, see [ADDING_PACKAGES.md](./ADDING_PACKAGES.md) for a complete step-by-step guide.
