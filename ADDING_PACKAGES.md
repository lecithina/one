# Adding New Packages to the Monorepo

This guide explains how to add a new package to the `one-experimental` monorepo while preserving git history and properly configuring all necessary files.

## Overview

Adding a package involves:
1. Merging the git history from the source repository
2. Moving files to the correct monorepo location
3. Updating package configuration
4. Updating build and publish workflows
5. Updating documentation

## Step 1: Merge Git History

To preserve the complete git history of the package being added, use git's subtree merge strategy.

### 1.1 Add the Source Repository as a Remote

```bash
# Navigate to the monorepo root
cd one-experimental

# Add the source repo as a remote
git remote add package-name-temp https://github.com/username/package-name.git

# Fetch the history
git fetch package-name-temp
```

### 1.2 Create a Merge Commit with History Preservation

```bash
# Create a merge commit that brings in the history
git merge --allow-unrelated-histories package-name-temp/main -m "Merge package-name repository history"
```

**Note:** Replace `main` with the appropriate branch name (could be `master`, `develop`, etc.).

### 1.3 Move Files to Monorepo Structure

```bash
# Create the package directory
mkdir -p packages/package-name

# Move all files to the new location
git mv [all-root-files] packages/package-name/

# Commit the restructuring
git commit -m "Move package-name to packages/package-name"
```

**Alternative approach** (if you want to move files in the same commit as the merge):

```bash
# Use git merge with --no-commit to stage changes without committing
git merge --allow-unrelated-histories --no-commit package-name-temp/main

# Create the package directory
mkdir -p packages/package-name

# Move everything to the new location
git mv * packages/package-name/ 2>/dev/null || true
git mv .* packages/package-name/ 2>/dev/null || true

# Fix any conflicts with existing files (.gitignore, etc.)
# Then commit
git commit -m "feat: merge package-name with history preservation

Merged from https://github.com/username/package-name
All git history has been preserved."
```

### 1.4 Clean Up

```bash
# Remove the temporary remote
git remote remove package-name-temp
```

## Step 2: Update Package Configuration

### 2.1 Update `package.json`

Edit `packages/package-name/package.json`:

```json
{
  "name": "@refinio/package-name-exp",
  "version": "1.0.0-beta-1",
  "publishConfig": {
    "registry": "https://npm.pkg.github.com/",
    "access": "restricted"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/package-name"
  },
  "scripts": {
    "build": "tsc --build",
    "test": "mocha --exit test/**/*-test.js"
  }
}
```

**Important changes:**
- Package name: `@refinio/package-name-exp` (add `-exp` suffix)
- Add `publishConfig` for GitHub Packages
- Update `repository.url` to point to `one-experimental`
- Add `repository.directory` to specify package location
- Ensure build/test scripts are compatible with Turborepo

### 2.2 Handle Workspace Dependencies

If the new package depends on other packages in the monorepo, remove them from `dependencies` and add them as `peerDependencies` and `devDependencies`:

```json
{
  "peerDependencies": {
    "@refinio/one.core-exp": "*",
    "@refinio/one.models-exp": "*"
  },
  "devDependencies": {
    "@refinio/one.core-exp": "workspace:*",
    "@refinio/one.models-exp": "workspace:*"
  }
}
```

The `workspace:*` protocol tells pnpm to link to the local workspace version during development.
By marking them as peer dependencies, you ensure that consumers of the package can install any compatible version.

### 2.3 Update Import Paths (Critical!)

Since the package name (and that of dependencies) changed (e.g., `@refinio/one.core` → `@refinio/one.core-exp`), you must update all imports:

**In TypeScript/JavaScript files:**
```typescript
// Before
import { Instance } from '@refinio/one.core';

// After
import { Instance } from '@refinio/one.core-exp';
```

**Search and replace:**
```bash
cd packages/package-name

# Find all imports that need updating
grep -r "from '@refinio/one.core'" src/

# Use your editor's find-and-replace or sed:
find src/ -type f -name "*.ts" -exec sed -i "s/@refinio\/one.core/@refinio\/one.core-exp/g" {} +
find test/ -type f -name "*.ts" -exec sed -i "s/@refinio\/one.core/@refinio\/one.core-exp/g" {} +
```

**Don't forget:**
- Update imports in test files
- Update imports in example/demo code
- Update README examples
- Update package.json peer dependencies

## Step 3: Update Monorepo Configuration

### 3.1 Verify `pnpm-workspace.yaml`

The workspace configuration should already include all packages:

```yaml
packages:
  - 'packages/*'
```

This glob pattern automatically includes your new package. No changes needed unless you're using explicit package paths.

### 3.2 Update `turbo.json` (Optional)

The default configuration works for most packages:

```json
{
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", "build/**", "lib/**"]
    }
  }
}
```

**Only modify if your package:**
- Outputs to a different directory (add to `outputs`)
- Has special build dependencies (modify `dependsOn`)
- Needs different caching behavior

### 3.3 Install Dependencies

```bash
# From monorepo root
pnpm install

# This will:
# - Install all dependencies for the new package
# - Link workspace dependencies
# - Update pnpm-lock.yaml
```

### 3.4 Test the Build

```bash
# Build just the new package
pnpm --filter package-name build

# Or build everything (Turborepo handles order)
pnpm build

# Run tests
pnpm --filter package-name test
```

## Step 4: Update Publish Workflows

### 4.1 Add to Auto-Publish Workflow

Edit `.github/workflows/publish-on-push.yml`:

**Add change detection:**
```yaml
- name: Detect changed packages
  run: |
    # ... existing code ...

    if grep -q "^packages/package-name/" <<< "$CHANGED_FILES"; then
      PACKAGE_NAME_CHANGED=true
      echo "Changes detected in package-name"
    fi

    echo "package_name_changed=$PACKAGE_NAME_CHANGED" >> "$GITHUB_OUTPUT"
```

**Add publish step:**
```yaml
- name: Publish @refinio/package-name-exp
  if: steps.changed.outputs.package_name_changed == 'true'
  shell: bash
  working-directory: packages/package-name
  env:
    NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  run: |
    set -e
    BASE=$(node -p "require('./package.json').version")
    NEW="$BASE-${{ steps.meta.outputs.sha }}"
    echo "Publishing @refinio/package-name-exp version: $NEW with tag: ${{ steps.meta.outputs.tag }}"
    npm version "$NEW" --no-git-tag-version
    npm publish --ignore-scripts --access restricted --tag "${{ steps.meta.outputs.tag }}"
```

**Add to summary:**
```yaml
- name: Summary
  run: |
    # ... existing code ...

    if [ "${{ steps.changed.outputs.package_name_changed }}" == "true" ]; then
      BASE=$(node -p "require('./packages/package-name/package.json').version")
      echo "- ✅ @refinio/package-name-exp@$BASE-${{ steps.meta.outputs.sha }}" >> $GITHUB_STEP_SUMMARY
    else
      echo "- ⏭️ @refinio/package-name-exp (no changes)" >> $GITHUB_STEP_SUMMARY
    fi
```

### 4.2 Add to Manual Publish Workflow

Edit `.github/workflows/publish-manual.yml`:

**Add input:**
```yaml
on:
  workflow_dispatch:
    inputs:
      publish_package_name:
        description: 'Publish @refinio/package-name-exp'
        required: true
        type: boolean
        default: true
```

**Add publish step:**
```yaml
- name: Publish @refinio/package-name-exp
  if: github.event.inputs.publish_package_name == 'true'
  shell: bash
  working-directory: packages/package-name
  env:
    NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
  run: |
    set -e
    BASE=$(node -p "require('./package.json').version")
    NEW="$BASE-${{ steps.meta.outputs.sha }}"
    echo "Publishing @refinio/package-name-exp version: $NEW with tag: ${{ steps.meta.outputs.tag }}"
    npm version "$NEW" --no-git-tag-version
    npm publish --ignore-scripts --access restricted --tag "${{ steps.meta.outputs.tag }}"
```

**Add to summary:**
```yaml
- name: Summary
  run: |
    # ... existing code ...

    if [ "${{ github.event.inputs.publish_package_name }}" == "true" ]; then
      BASE=$(node -p "require('./packages/package-name/package.json').version")
      echo "- ✅ @refinio/package-name-exp@$BASE-${{ steps.meta.outputs.sha }}" >> $GITHUB_STEP_SUMMARY
    else
      echo "- ⏭️ @refinio/package-name-exp (skipped)" >> $GITHUB_STEP_SUMMARY
    fi
```

## Step 5: Update Documentation

### 5.1 Create Package-Specific CLAUDE.md

Create `packages/package-name/CLAUDE.md` with:
- Development commands (build, test, lint)
- Architecture overview
- Key file locations
- Common development workflows
- Important caveats or gotchas

See `packages/one.core-exp/CLAUDE.md` as a reference.

### 5.2 Update Root CLAUDE.md

Edit `CLAUDE.md` to add your package:

**In "Monorepo Overview" section:**
```markdown
- `@refinio/package-name-exp` (packages/package-name) - Brief description
```

**In "Package-Specific Documentation" section:**
```markdown
- **packages/package-name/CLAUDE.md** - Package-name guide:
  - Key architecture points
  - Important features
  - Development considerations
```

### 5.3 Update Root README.md

Edit `README.md`:

**In "Packages" section:**
```markdown
- `@refinio/package-name-exp` - Description of what this package does
```

**In "Repository Structure" section:**
```
packages/
  ├── package-name/      # @refinio/package-name-exp
```

## Step 6: Verify Everything Works

### 6.1 Verify Build

```bash
# Clean build of everything
pnpm clean
pnpm build

# Should build in correct order if there are dependencies
```

### 6.2 Verify Tests

```bash
pnpm test
```

### 6.3 Verify Publishing (Dry Run)

```bash
cd packages/package-name
npm publish --dry-run --ignore-scripts
```

This shows what files would be published without actually publishing.

### 6.4 Verify Workflows

Create a test branch and push to verify the workflows detect changes:

```bash
git checkout -b test-package-name-workflow
git push -u origin test-package-name-workflow

# Check GitHub Actions to see if:
# 1. Change detection works
# 2. Build runs successfully
# 3. Publish would work (but won't actually publish on PR)
```

## Common Issues and Solutions

### Issue: Import Paths Not Updated

**Symptom:** Build fails with module not found errors after renaming package.

**Solution:** Search and replace all import statements:
```bash
grep -r "@refinio/old-name" packages/package-name/
# Then update each occurrence
```

### Issue: Workspace Dependencies Not Resolving

**Symptom:** Package can't find other monorepo packages.

**Solution:**
1. Check `package.json` uses `workspace:*`
2. Run `pnpm install` from root
3. Verify `node_modules` has symlinks to other packages

### Issue: Build Order Wrong

**Symptom:** Package builds before its dependencies.

**Solution:**
1. Ensure `package.json` declares dependencies correctly
2. Turborepo uses `^build` in `turbo.json` to handle order automatically
3. Verify with `pnpm build --dry-run` to see build order

### Issue: Git History Lost

**Symptom:** `git log` doesn't show commits from original repo.

**Solution:**
Use `git log --follow` to trace history across renames:
```bash
git log --follow packages/package-name/src/main.ts
```

### Issue: Publish Fails with 401

**Symptom:** GitHub Actions can't publish package.

**Solution:**
1. Verify `publishConfig.registry` is set to GitHub Packages
2. Ensure workflow uses `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`
3. Check repository permissions allow package publishing

## Complete Checklist

- [ ] Git history merged using `--allow-unrelated-histories`
- [ ] Files moved to `packages/package-name/`
- [ ] `package.json` updated with `-exp` suffix and publishConfig
- [ ] All import paths updated to use new package names
- [ ] Workspace dependencies use `workspace:*` protocol
- [ ] `pnpm install` runs successfully
- [ ] `pnpm build` completes without errors
- [ ] `pnpm test` passes
- [ ] Auto-publish workflow updated (detect changes, publish, summary)
- [ ] Manual publish workflow updated (input, publish, summary)
- [ ] Package-specific `CLAUDE.md` created
- [ ] Root `CLAUDE.md` updated
- [ ] Root `README.md` updated
- [ ] Workflows tested on a test branch
- [ ] Dry-run publish successful
- [ ] First actual publish successful
- [ ] Package installable via `npm install @refinio/package-name-exp@main`

## Example: Adding `one.tools-exp`

Here's a complete example of adding a hypothetical `one.tools` package:

```bash
# 1. Merge history
git remote add tools-temp https://github.com/refinio/one.tools.git
git fetch tools-temp
git merge --allow-unrelated-histories --no-commit tools-temp/main
mkdir -p packages/one.tools-exp
git mv * packages/one.tools-exp/ 2>/dev/null || true
git commit -m "feat: merge one.tools with history preservation"
git remote remove tools-temp

# 2. Update package.json
cd packages/one.tools-exp
# Edit package.json: name -> @refinio/one.tools-exp, add publishConfig, etc.

# 3. Update imports
find src/ test/ -type f -name "*.ts" -exec sed -i 's/@refinio\/one\.core/@refinio\/one.core-exp/g' {} +

# 4. Install and build
cd ../..
pnpm install
pnpm build

# 5. Update workflows (manually edit the YAML files as shown above)

# 6. Update documentation (manually edit CLAUDE.md and README.md)

# 7. Test
git checkout -b add-one-tools
git push -u origin add-one-tools
# Verify workflows in GitHub Actions
```

After verifying everything works, merge to main and the package will be automatically published!
