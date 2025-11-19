# Implementation Plan: one-experimental Monorepo

This plan creates a monorepo called `one-experimental` containing experimental versions of `one.core` and `one.models` packages, preserving their git histories, renaming them to `core-exp` and `models-exp`, and setting up automated publishing to GitHub Packages on every commit that changes a package.

---

## Phase 1: Initial Monorepo Setup

### Task 1.1: Install Required Tools

**Description**: Install git-filter-repo, pnpm, and verify git installation.

**Prerequisites**: None

**Commands**:
```bash
# Install git-filter-repo using uv
uv tool install git-filter-repo

# Install pnpm globally (if not already installed)
npm install -g pnpm

# Verify installations
git --version
uv tool run git-filter-repo --version
pnpm --version
```

**Verification**: All commands should output version numbers without errors.

---

### Task 1.2: Create Base Monorepo Structure

**Description**: Create the initial one-experimental repository with basic monorepo structure.

**Prerequisites**: Task 1.1 completed

**Status**: ✅ COMPLETED - All base files have been created.

**Verification**: Directory structure exists with all configuration files.

---

## Phase 2: Merge Repositories with History Preservation

### Task 2.1: Clone and Prepare one.core Repository

**Description**: Clone one.core and rewrite its history to move all files into packages/core-exp subdirectory.

**Prerequisites**: Task 1.2 completed

**Commands**:
```bash
# Navigate to a temporary directory
cd C:\Users\Arne\Documents\work\refinio

# Clone one.core repository
git clone https://github.com/juergengeck/one.core one-core-temp

# Enter the cloned repository
cd one-core-temp

# Rewrite history to move all files into packages/core-exp
uv tool run git-filter-repo --to-subdirectory-filter packages/core-exp --force

# Verify the structure
git log --oneline --graph --all
```

**Verification**:
- Repository cloned successfully
- All files are now under `packages/core-exp/` in the git history
- Git log shows all original commits preserved

**Notes**:
- `git-filter-repo` rewrites the entire history
- The `--force` flag is needed as this is a fresh clone
- After this operation, the remote is removed for safety

---

### Task 2.2: Merge one.core into Monorepo

**Description**: Add the rewritten one.core repository as a remote and merge it into the monorepo.

**Prerequisites**: Task 2.1 completed

**Commands**:
```bash
# Navigate to the monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Add one.core as a remote
git remote add one-core-temp ../one-core-temp

# Fetch the history
git fetch one-core-temp --no-tags

# Create initial commit if needed
git add .
git commit -m "Initial monorepo structure"

# Merge the one.core history
git merge one-core-temp/main --allow-unrelated-histories --no-edit

# Remove the temporary remote
git remote remove one-core-temp
```

**Verification**:
- `packages/core-exp/` directory exists in the monorepo
- Git log shows history from both repositories
- No merge conflicts

---

### Task 2.3: Clone and Prepare one.models Repository

**Description**: Clone one.models and rewrite its history to move all files into packages/models-exp subdirectory.

**Prerequisites**: Task 2.2 completed

**Commands**:
```bash
# Navigate to temporary directory
cd C:\Users\Arne\Documents\work\refinio

# Clone one.models repository
git clone https://github.com/juergengeck/one.models one-models-temp

# Enter the cloned repository
cd one-models-temp

# Rewrite history to move all files into packages/models-exp
uv tool run git-filter-repo --to-subdirectory-filter packages/models-exp --force

# Verify the structure
git log --oneline --graph --all
```

**Verification**:
- Repository cloned successfully
- All files are now under `packages/models-exp/` in the git history
- Git log shows all original commits preserved

---

### Task 2.4: Merge one.models into Monorepo

**Description**: Add the rewritten one.models repository as a remote and merge it into the monorepo.

**Prerequisites**: Task 2.3 completed

**Commands**:
```bash
# Navigate to the monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Add one.models as a remote
git remote add one-models-temp ../one-models-temp

# Fetch the history
git fetch one-models-temp --no-tags

# Merge the one.models history
git merge one-models-temp/main --allow-unrelated-histories --no-edit

# Remove the temporary remote
git remote remove one-models-temp
```

**Verification**:
- `packages/models-exp/` directory exists in the monorepo
- Git log shows history from all three sources
- No merge conflicts
- Both packages are present in the monorepo

---

### Task 2.5: Cleanup Temporary Repositories

**Description**: Remove the temporary cloned repositories.

**Prerequisites**: Task 2.4 completed

**Commands**:
```bash
# Navigate to work directory
cd C:\Users\Arne\Documents\work\refinio

# Remove temporary repositories
rm -rf one-core-temp
rm -rf one-models-temp
```

**Verification**: Temporary directories no longer exist.

---

## Phase 3: Package Renaming and Configuration

### Task 3.1: Update core-exp Package Configuration

**Description**: Rename the package to @refinio/one.core-exp and configure for GitHub Packages.

**Prerequisites**: Task 2.5 completed

**File to Edit**: `C:\Users\Arne\Documents\work\refinio\one-experimental\packages\core-exp\package.json`

**Changes**:
1. Update the `name` field to `"@refinio/one.core-exp"`
2. Add `publishConfig` section:
```json
"publishConfig": {
  "registry": "https://npm.pkg.github.com/",
  "access": "restricted"
}
```
3. Add or update `repository` field:
```json
"repository": {
  "type": "git",
  "url": "git+https://github.com/refinio/one-experimental.git",
  "directory": "packages/core-exp"
}
```

**Example Complete package.json Structure** (adapt to existing fields):
```json
{
  "name": "@refinio/one.core-exp",
  "version": "0.1.0",
  "description": "Experimental version of one.core",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "test": "jest --run",
    "clean": "rm -rf dist"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/core-exp"
  },
  "publishConfig": {
    "registry": "https://npm.pkg.github.com/",
    "access": "restricted"
  },
  "files": [
    "dist"
  ]
}
```

**Verification**: Package name is `@refinio/one.core-exp` and publishConfig is set correctly.

---

### Task 3.2: Update models-exp Package Configuration

**Description**: Rename the package to @refinio/one.models-exp and configure for GitHub Packages.

**Prerequisites**: Task 3.1 completed

**File to Edit**: `C:\Users\Arne\Documents\work\refinio\one-experimental\packages\models-exp\package.json`

**Changes**:
1. Update the `name` field to `"@refinio/one.models-exp"`
2. Add `publishConfig` section:
```json
"publishConfig": {
  "registry": "https://npm.pkg.github.com/",
  "access": "restricted"
}
```
3. Add or update `repository` field:
```json
"repository": {
  "type": "git",
  "url": "git+https://github.com/refinio/one-experimental.git",
  "directory": "packages/models-exp"
}
```
4. **If models-exp depends on core-exp**, update the dependency:
```json
"dependencies": {
  "@refinio/one.core-exp": "workspace:*"
}
```

**Example Complete package.json Structure** (adapt to existing fields):
```json
{
  "name": "@refinio/one.models-exp",
  "version": "0.1.0",
  "description": "Experimental version of one.models",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": {
    "build": "tsc",
    "test": "jest --run",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@refinio/one.core-exp": "workspace:*"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/models-exp"
  },
  "publishConfig": {
    "registry": "https://npm.pkg.github.com/",
    "access": "restricted"
  },
  "files": [
    "dist"
  ]
}
```

**Verification**: Package name is `@refinio/one.models-exp`, publishConfig is set, and internal dependencies use workspace protocol.

---

### Task 3.3: Update Internal Package References

**Description**: Search for and update any references to the old package names throughout the codebase.

**Prerequisites**: Task 3.2 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Search for old package name references
grep -r "one\.core" packages/
grep -r "one\.models" packages/
```

**Manual Steps**:
1. Review each file found in the grep results
2. Update import statements from old package names to new ones
3. Update any documentation or comments referencing old names

**Common Patterns to Replace**:
- Import statements: `import { X } from 'one.core'` → `import { X } from '@refinio/one.core-exp'`
- Import statements: `import { Y } from 'one.models'` → `import { Y } from '@refinio/one.models-exp'`
- Package.json dependencies: Update to use `@refinio/one.core-exp` and `@refinio/one.models-exp`

**Verification**: No references to old package names remain in the code.

---

### Task 3.4: Install Dependencies

**Description**: Install all dependencies using pnpm to set up the workspace.

**Prerequisites**: Task 3.3 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Install dependencies
pnpm install

# Verify workspace setup
pnpm list --depth 0
```

**Verification**:
- `node_modules` created
- Workspace symlinks established between packages
- No installation errors

---

### Task 3.5: Test Build Process

**Description**: Build all packages to ensure everything works correctly.

**Prerequisites**: Task 3.4 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Build all packages
pnpm build

# Run tests
pnpm test
```

**Verification**:
- All packages build successfully
- Tests pass (or existing test failures are documented)
- Build artifacts are created in expected locations

---

## Phase 4: GitHub Packages Registry Setup

### Task 4.1: Create .npmrc for GitHub Packages

**Description**: Configure npm to use GitHub Packages registry for @refinio scoped packages.

**Prerequisites**: Task 3.5 completed

**File to Create**: `C:\Users\Arne\Documents\work\refinio\one-experimental\.npmrc`
```
@refinio:registry=https://npm.pkg.github.com/
//npm.pkg.github.com/:_authToken=${NPM_TOKEN}
```

**Note**: The `${NPM_TOKEN}` will be replaced by the CI environment variable. The `.npmrc.example` file has already been created.

**Verification**: `.npmrc` is git-ignored (already configured) and `.npmrc.example` is tracked.

---

### Task 4.2: Create GitHub Repository

**Description**: Create the GitHub repository for the monorepo.

**Prerequisites**: Task 4.1 completed

**Manual Steps**:
1. Go to https://github.com/refinio
2. Click "New repository"
3. Name: `one-experimental`
4. Description: "Experimental versions of ONE packages"
5. Visibility: Private (since packages are private)
6. Do NOT initialize with README (we already have one)
7. Click "Create repository"

**Commands** (after creating repository):
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Add remote
git remote add origin https://github.com/refinio/one-experimental.git

# Push to GitHub
git add .
git commit -m "Setup monorepo with core-exp and models-exp packages"
git branch -M main
git push -u origin main
```

**Verification**: Repository exists on GitHub with all code and history.

---

### Task 4.3: Create GitHub Personal Access Token

**Description**: Create a Personal Access Token (PAT) with package write permissions.

**Prerequisites**: Task 4.2 completed

**Manual Steps**:
1. Go to https://github.com/settings/tokens
2. Click "Generate new token" → "Generate new token (classic)"
3. Name: "one-experimental-packages"
4. Expiration: Choose appropriate duration
5. Select scopes:
   - `write:packages` (includes read:packages)
   - `repo` (for private repositories)
6. Click "Generate token"
7. **Copy the token immediately** (you won't see it again)

**Verification**: Token is copied and stored securely.

---

### Task 4.4: Add GitHub Secrets

**Description**: Add the GitHub token and NPM token as repository secrets.

**Prerequisites**: Task 4.3 completed

**Manual Steps**:
1. Go to https://github.com/refinio/one-experimental/settings/secrets/actions
2. Click "New repository secret"
3. Name: `NPM_TOKEN`
4. Value: Paste the Personal Access Token from Task 4.3
5. Click "Add secret"

**Verification**: Secret `NPM_TOKEN` appears in the repository secrets list.

---

## Phase 5: Changesets and CI/CD Configuration

### Task 5.1: Initialize Changesets

**Description**: Initialize Changesets for version management.

**Prerequisites**: Task 4.4 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Initialize changesets
pnpm exec changeset init
```

**File to Edit**: `C:\Users\Arne\Documents\work\refinio\one-experimental\.changeset\config.json`

**Complete Configuration**:
```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "restricted",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "ignore": []
}
```

**Verification**: `.changeset` directory created with config.json.

---

### Task 5.2: GitHub Actions Workflow for Publishing

**Description**: GitHub Actions workflow that publishes packages using Changesets.

**Prerequisites**: Task 5.1 completed

**Status**: ✅ COMPLETED - Workflow file created at `.github/workflows/publish.yml`

**Note**: This workflow creates a "Version Packages" PR when changesets are pushed, and publishes when that PR is merged.

---

### Task 5.3: Alternative Workflow for Per-Commit Publishing

**Description**: Alternative workflow that publishes snapshot versions on every commit.

**Prerequisites**: Task 5.2 completed

**Status**: ✅ COMPLETED - Workflow file created at `.github/workflows/snapshot-publish.yml`

**Note**: This workflow is an alternative approach. You should choose either Task 5.2 (Changesets with version PRs) OR Task 5.3 (snapshot publishing on every commit), not both. To disable one, either delete the workflow file or rename it with a `.disabled` extension.

---

### Task 5.4: Workflow Scripts

**Description**: npm scripts for local testing and version management.

**Prerequisites**: Task 5.3 completed

**Status**: ✅ COMPLETED - Scripts already added to root package.json

---

## Phase 6: Testing and Documentation

### Task 6.1: Create Test Changeset

**Description**: Create a test changeset to verify the workflow.

**Prerequisites**: Task 5.4 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Create a changeset
pnpm changeset
```

**Interactive Steps**:
1. Select packages that have changed (use spacebar to select)
2. Choose bump type (patch, minor, major)
3. Write a summary of changes
4. Confirm

**Manual File Creation Alternative**:

**File to Create**: `C:\Users\Arne\Documents\work\refinio\one-experimental\.changeset\test-setup.md`
```markdown
---
"@refinio/one.core-exp": patch
"@refinio/one.models-exp": patch
---

Initial monorepo setup with experimental packages
```

**Verification**: Changeset file created in `.changeset` directory.

---

### Task 6.2: Test Local Build and Publish

**Description**: Test the build process locally before pushing to CI.

**Prerequisites**: Task 6.1 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Clean previous builds
pnpm clean

# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Dry-run version bump
pnpm version-packages

# Check the version changes
git status
git diff
```

**Verification**:
- Build completes successfully
- Tests pass
- Version files are updated correctly
- No unexpected file changes

**Note**: Do NOT commit the version changes yet - this is just a test. Reset with `git reset --hard` after verification.

---

### Task 6.3: Documentation

**Description**: Documentation files for the monorepo.

**Prerequisites**: Task 6.2 completed

**Status**: ✅ COMPLETED - README.md and CONTRIBUTING.md have been created.

---

### Task 6.4: Commit and Push Monorepo Setup

**Description**: Commit all changes and push to GitHub to trigger the first workflow run.

**Prerequisites**: Task 6.3 completed

**Commands**:
```bash
# Navigate to monorepo
cd C:\Users\Arne\Documents\work\refinio\one-experimental

# Add all changes
git add .

# Commit
git commit -m "feat: setup monorepo with Changesets and GitHub Actions publishing

- Merged one.core and one.models with full git history
- Renamed packages to @refinio/one.core-exp and @refinio/one.models-exp
- Configured pnpm workspaces and Turborepo
- Set up Changesets for version management
- Added GitHub Actions workflow for automated publishing
- Configured GitHub Packages registry"

# Push to GitHub
git push origin main
```

**Verification**:
- Commit is created with all files
- Push succeeds
- GitHub Actions workflow is triggered (check Actions tab)

---

### Task 6.5: Monitor First Workflow Run

**Description**: Monitor the GitHub Actions workflow to ensure it completes successfully.

**Prerequisites**: Task 6.4 completed

**Manual Steps**:
1. Go to https://github.com/refinio/one-experimental/actions
2. Find the running workflow
3. Monitor the progress
4. Check for any errors

**Expected Outcomes**:
- If using Changesets workflow (Task 5.2): A "Version Packages" PR should be created
- If using snapshot workflow (Task 5.3): Packages should be published if any changes are detected
- Workflow completes successfully (green checkmark)

**Verification**: Workflow completes without errors.

---

### Task 6.6: Verify Published Packages

**Description**: Verify that packages are published to GitHub Packages registry.

**Prerequisites**: Task 6.5 completed (only if snapshot workflow is used or Version PR is merged)

**Manual Steps**:
1. Go to https://github.com/orgs/refinio/packages
2. Look for `core-exp` and `models-exp` packages
3. Click on each package to view versions

**Alternative Verification**:
```bash
# List packages (requires authentication)
npm view @refinio/one.core-exp --registry=https://npm.pkg.github.com/
npm view @refinio/one.models-exp --registry=https://npm.pkg.github.com/
```

**Verification**: Packages appear in GitHub Packages registry.

---

### Task 6.7: Implementation Plan Documentation

**Description**: Create implementation plan documentation.

**Prerequisites**: Task 6.6 completed

**Status**: ✅ COMPLETED - This file (IMPLEMENTATION_PLAN.md)

---

## Summary

This implementation plan creates a complete monorepo setup with:

✅ **Git History Preservation**: Full commit history from both source repositories
✅ **Monorepo Structure**: pnpm workspaces + Turborepo for fast builds
✅ **Package Renaming**: `one.core` → `@refinio/one.core-exp`, `one.models` → `@refinio/one.models-exp`
✅ **GitHub Packages**: Configured for private package publishing
✅ **Automated Publishing**: Two workflow options (Changesets or snapshot per-commit)
✅ **Dependency Management**: Internal workspace dependencies properly configured
✅ **Documentation**: Comprehensive README and CONTRIBUTING guides

## Next Steps After Completion

1. **Choose Publishing Strategy**: Decide between Changesets (publish.yml) or snapshot publishing (snapshot-publish.yml)
   - To disable one workflow, rename it with `.disabled` extension or delete it
2. **Install git-filter-repo**: Run `uv tool install git-filter-repo`
3. **Execute Phase 2**: Begin cloning and merging repositories with history preservation
4. **Test Package Installation**: Try installing published packages in a test project
5. **Set up Branch Protection**: Configure branch protection rules on `main`
6. **Add More Packages**: Follow the same merge process for additional packages
7. **Configure Renovate/Dependabot**: Automate dependency updates

## Estimated Implementation Time

- **Phase 1**: Repository setup (~30 minutes) - ✅ COMPLETED
- **Phase 2**: Repository merging with history preservation (~2-3 hours)
- **Phase 3**: Package configuration (~1-2 hours)
- **Phase 4**: GitHub setup (~30 minutes)
- **Phase 5**: CI/CD configuration (~1 hour) - ✅ COMPLETED
- **Phase 6**: Testing and documentation (~1-2 hours)

**Total Remaining**: ~5-8 hours (depending on complexity of existing packages)

## Troubleshooting

### Git Filter-Repo Issues

If `git filter-repo` fails with permission errors on Windows:
```bash
# The uv tool run command should handle this automatically
# If issues persist, ensure git-filter-repo is installed:
uv tool install git-filter-repo --force
```

### Merge Conflicts

If merge conflicts occur during Phase 2:
1. Resolve conflicts manually
2. Run `git add .` to stage resolved files
3. Complete merge with `git commit`
4. Continue with next repository

### Build Failures

If builds fail after merging:
1. Check that all dependencies are correctly specified
2. Verify TypeScript configuration paths
3. Ensure build scripts exist in all packages
4. Run `pnpm install --force` to refresh workspace links
