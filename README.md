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

This monorepo uses Changesets for version management and automated publishing to GitHub Packages.

### Creating a Changeset

When you make changes to a package, create a changeset:

```bash
pnpm changeset
```

This will prompt you to:
1. Select which packages have changed
2. Choose the bump type (patch/minor/major)
3. Write a summary of the changes

The changeset file will be committed with your changes.

### Publishing Process

When commits are pushed to `main`:

1. GitHub Actions runs the publish workflow
2. If there are changesets, a "Version Packages" PR is created/updated
3. The PR includes version bumps and changelog updates
4. When the PR is merged, packages are automatically published to GitHub Packages

### Installing Published Packages

To use these packages in other projects:

1. Create or update `.npmrc` in your project:
```
@refinio:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

2. Install the package:
```bash
npm install @refinio/one.core-exp
npm install @refinio/one.models-exp
```

### Snapshot Versions (Alternative)

If using the snapshot publishing workflow instead, every commit to `main` publishes a snapshot version (e.g., `0.0.0-a1b2c3d`) for changed packages only.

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
- `https://github.com/juergengeck/one.core` → `packages/core-exp`
- `https://github.com/juergengeck/one.models` → `packages/models-exp`
