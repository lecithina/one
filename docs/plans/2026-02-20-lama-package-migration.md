# Lama Package Migration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Migrate 32 packages from the lama monorepo into one-experimental, following dependency order with proper pnpm workspace configuration.

**Architecture:** Bottom-up migration by dependency layer. Foundation packages (one.core-exp, one.models-exp) are rebased first, then packages are copied in dependency order. Each package gets proper peer+dev dependency pattern, pnpm catalog references, and a separate commit.

**Tech Stack:** pnpm 8.15.0, Turborepo, TypeScript (ESNext/NodeNext), ESM-only

**Source repo:** `/home/arne/Documents/repos/github/refinio/lama/`
**Target repo:** `/home/arne/Documents/repos/github/one-experimental/`

---

## Key Rules

1. **Internal dependency pattern:** ALL internal references use `peerDependencies: { "@refinio/pkg": "*" }` + `devDependencies: { "@refinio/pkg": "workspace:*" }`
2. **Naming:** New packages keep original `@refinio/` names. Only one.core-exp and one.models-exp have `-exp` suffix.
3. **Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`, `@refinio/one.models` → `@refinio/one.models-exp` in all source files and package.json
4. **All new packages:** `"private": true` (no publish workflow changes)
5. **Copy exclusions:** `node_modules/`, `dist/`, `lib/`, `build/`, `.turbo/`, `*.tgz`, `.DS_Store`

---

### Task 1: Set up pnpm catalog and update CLAUDE.md

**Files:**
- Modify: `pnpm-workspace.yaml`
- Modify: `CLAUDE.md`

**Step 1: Update pnpm-workspace.yaml with catalog**

Add catalog section matching lama's shared dependency versions:

```yaml
packages:
  - 'packages/*'

catalog:
  typescript: ^5.7.2
  esbuild: ^0.25.10
  vitest: ^3.2.4
  "@vitest/ui": ^3.2.4
  mocha: ^10.2.0
  chai: ^4.3.0
  jest: ^29.7.0
  ts-jest: ^29.1.0
  eslint: ^8.57.0
  "@typescript-eslint/eslint-plugin": ^8.0.0
  "@typescript-eslint/parser": ^8.0.0
  eslint-config-prettier: ^10.0.0
  prettier: ^3.4.0
  ws: ^8.18.3
  node-fetch: ^2.7.0
  react: 19.1.0
  react-dom: 19.1.0
  "@modelcontextprotocol/sdk": ^1.25.2
  "@anthropic-ai/sdk": ^0.65.0
  "@types/node": ^22.0.0
  "@types/ws": ^8.18.1
  "@types/node-fetch": ^2.6.13
  "@types/chai": ^4.3.0
  "@types/mocha": ^10.0.0
  "@types/react": 19.1.10
  "@types/react-dom": 19.1.10
  tweetnacl: ^1.0.3
  electron: ^32.3.3
  vite: ^6.0.0
  "@vitejs/plugin-react": ^4.3.0
  three: ^0.170.0
  "@react-three/fiber": ^9.5.0
  "@react-three/drei": ^10.7.7
  qrcode: ^1.5.4
  debug: ^4.4.3
  source-map-support: ^0.5.21
  glob: ^11.0.3
```

**Step 2: Add internal dependency rule to CLAUDE.md**

Add this section after "## Architecture Relationships":

```markdown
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
```

**Step 3: Verify pnpm install works**

Run: `cd /home/arne/Documents/repos/github/one-experimental && pnpm install`
Expected: Success, no errors

**Step 4: Commit**

```bash
git add pnpm-workspace.yaml CLAUDE.md
git commit -m "chore: add pnpm catalog and internal dependency rule to CLAUDE.md"
```

---

### Task 2: Update one.core-exp from lama submodule

**Files:**
- Modify: `packages/one.core-exp/` (many files via file copy)
- Preserve: `packages/one.core-exp/package.json` (keep -exp name and monorepo-specific changes)

**Step 1: Copy updated source files from lama's one.core submodule**

```bash
# From one-experimental root
# Copy all source files except build artifacts and node_modules
rsync -av --delete \
  --exclude='node_modules' --exclude='dist' --exclude='lib' --exclude='build' \
  --exclude='.turbo' --exclude='*.tgz' --exclude='.DS_Store' \
  --exclude='package.json' --exclude='.git' \
  /home/arne/Documents/repos/github/refinio/lama/packages/one.core/ \
  packages/one.core-exp/
```

Note: We exclude `package.json` to preserve the monorepo-specific version (name: `@refinio/one.core-exp`, simplified build scripts, etc.).

**Step 2: Manually update package.json if needed**

Check if lama's one.core has new dependencies or scripts that need to be added to the existing one.core-exp/package.json. Key things to check:
- New dependencies added in lama
- New/changed scripts
- New files entries

Keep: name (`@refinio/one.core-exp`), publishConfig, repository, simplified build script (`tsc --build`).

**Step 3: Verify build**

```bash
cd /home/arne/Documents/repos/github/one-experimental && pnpm install && pnpm build
```

Expected: Successful build of one.core-exp

**Step 4: Commit**

```bash
git add packages/one.core-exp/
git commit -m "feat: update one.core-exp to latest lama one.core (6a51fa54)"
```

---

### Task 3: Update one.models-exp from lama submodule

**Files:**
- Modify: `packages/one.models-exp/` (many files via file copy)
- Preserve: `packages/one.models-exp/package.json` (keep -exp name and monorepo-specific changes)

**Step 1: Copy updated source files**

```bash
rsync -av --delete \
  --exclude='node_modules' --exclude='dist' --exclude='lib' --exclude='build' \
  --exclude='.turbo' --exclude='*.tgz' --exclude='.DS_Store' \
  --exclude='package.json' --exclude='.git' \
  /home/arne/Documents/repos/github/refinio/lama/packages/one.models/ \
  packages/one.models-exp/
```

**Step 2: Update package.json if needed**

Check for new deps in lama's one.models. Keep -exp name, monorepo config, peer+dev pattern for one.core-exp reference.

**Step 3: Update imports in source files**

Search for `@refinio/one.core` imports in one.models-exp source and ensure they reference `@refinio/one.core-exp`.

```bash
grep -r "@refinio/one.core" packages/one.models-exp/src/ --include="*.ts" -l
```

Replace all occurrences: `@refinio/one.core` → `@refinio/one.core-exp` (but NOT `@refinio/one.core-exp-exp`).

**Step 4: Verify build**

```bash
pnpm install && pnpm build
```

**Step 5: Commit**

```bash
git add packages/one.models-exp/
git commit -m "feat: update one.models-exp to latest lama one.models (7125cca4)"
```

---

### Task 4-33: Migrate packages (one per task)

Each task below follows the same pattern. For brevity, I'll specify what's unique per package.

**Standard migration procedure for each package:**

```bash
# 1. Copy source (replace PKGNAME with actual name)
rsync -av \
  --exclude='node_modules' --exclude='dist' --exclude='lib' --exclude='build' \
  --exclude='.turbo' --exclude='*.tgz' --exclude='.DS_Store' \
  /home/arne/Documents/repos/github/refinio/lama/packages/PKGNAME/ \
  packages/PKGNAME/

# 2. Update package.json (see per-package details below)

# 3. Rewrite imports in all .ts/.js files:
#    @refinio/one.core → @refinio/one.core-exp
#    @refinio/one.models → @refinio/one.models-exp

# 4. Update turbo.json if needed

# 5. pnpm install && pnpm build

# 6. git add packages/PKGNAME/ turbo.json && git commit -m "feat: migrate @refinio/PKGNAME from lama"
```

**Package.json template for all migrated packages:**

```json
{
  "name": "@refinio/PKGNAME",
  "version": "<from-lama>",
  "private": true,
  "type": "module",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/PKGNAME"
  },
  "peerDependencies": {
    // ALL internal @refinio/* deps go here with "*"
  },
  "devDependencies": {
    // ALL internal @refinio/* deps go here with "workspace:*"
    // Plus dev tools (typescript, vitest, etc.) using "catalog:"
  },
  "dependencies": {
    // ONLY external (non-@refinio) runtime deps
  }
}
```

---

### Task 4: Migrate quicvc-protocol (Layer 0 - no internal deps)

**Source:** `lama/packages/quicvc-protocol`
**Target:** `packages/quicvc-protocol`

**package.json:**
```json
{
  "name": "@refinio/quicvc-protocol",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/quicvc-protocol"
  },
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist"
  },
  "devDependencies": {
    "@types/node": "catalog:",
    "typescript": "catalog:"
  }
}
```

No internal deps. No import rewrites needed.

---

### Task 5: Migrate transport.core (Layer 0)

**Source:** `lama/packages/transport.core`
**Target:** `packages/transport.core`

**package.json:**
```json
{
  "name": "@refinio/transport.core",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/refinio/one-experimental.git",
    "directory": "packages/transport.core"
  },
  "scripts": {
    "build": "tsc",
    "clean": "rm -rf dist"
  },
  "devDependencies": {
    "@types/node": "catalog:",
    "typescript": "catalog:"
  }
}
```

No internal deps.

---

### Task 6: Migrate connection.btle (Layer 0)

**Source:** `lama/packages/connection.btle`
**Target:** `packages/connection.btle`

**package.json:** Keep exports map from lama. No internal deps. Optional peerDependencies for noble/bleno/react-native-ble-plx.

---

### Task 7: Migrate meaning.core (Layer 1 - depends on one.core-exp)

**Source:** `lama/packages/meaning.core`
**Target:** `packages/meaning.core`

**Internal deps (peer+dev):** `@refinio/one.core-exp`

**Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`

---

### Task 8: Migrate cube.space (Layer 1)

**Internal deps (peer+dev):** `@refinio/one.core-exp`
**Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`

---

### Task 9: Migrate cube.time (Layer 1)

**Internal deps (peer+dev):** `@refinio/one.core-exp`
**Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`
**Note:** Uses `src/` for exports (not dist). Check tsconfig output dir.

---

### Task 10: Migrate contact.core (Layer 1)

**Internal deps (peer+dev):** `@refinio/one.core-exp`
**Dev-only deps:** `@refinio/api` (for tests, will be added later - skip for now or mark optional)
**Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`

---

### Task 11: Migrate trust.core (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** `@refinio/one.core` → `@refinio/one.core-exp`, `@refinio/one.models` → `@refinio/one.models-exp`

---

### Task 12: Migrate policy.core (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** Same as trust.core

---

### Task 13: Migrate chat.media (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** Same as trust.core

---

### Task 14: Migrate one.discovery (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** Same as trust.core

---

### Task 15: Migrate one.knowledge (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** Same as trust.core

---

### Task 16: Migrate settings.core (Layer 2)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`
**External peer deps:** `react: >=17.0.0`
**Import rewrites:** Same as trust.core

---

### Task 17: Migrate trust.abac (Layer 3)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/trust.core`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 18: Migrate sync.core (Layer 3)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/trust.core`
**Import rewrites:** one.core → one.core-exp

---

### Task 19: Migrate transport.browser (Layer 3)

**Internal deps (peer+dev):** `@refinio/transport.core`
No one.core/one.models references.

---

### Task 20: Migrate cube.core (Layer 3)

**Internal deps (peer+dev):** `@refinio/meaning.core`, `@refinio/one.core-exp`, `@refinio/one.models-exp`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 21: Migrate api (refinio.api) (Layer 3)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/trust.core`, `@refinio/trust.abac`
**External deps:** `@modelcontextprotocol/sdk: catalog:`, `express: ^4.21.0`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp
**Note:** Lama lists this as `@refinio/api`. Keep that name.

---

### Task 22: Migrate local.core (Layer 3)

**Internal deps (peer+dev):** `@refinio/settings.core`
**External optional peers:** `@huggingface/transformers`, `kokoro-js`

---

### Task 23: Migrate device.core (Layer 3)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/one.discovery`, `@refinio/trust.core`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 24: Migrate memory.core (Layer 4)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/meaning.core`, `@refinio/api`
**Import rewrites:** one.core → one.core-exp

---

### Task 25: Migrate connection.core (Layer 4)

**Internal deps (peer+dev):** `@refinio/transport.core`, `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/api`, `@refinio/trust.core` (optional)
**External deps:** `bonjour-service: ^1.3.0`, `debug: catalog:`
**Optional external peers:** `electron`, `ws`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 26: Migrate assembly.core (Layer 4)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/cube.core`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 27: Migrate chat.core (Layer 4)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/one.models-exp`, `@refinio/api`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp

---

### Task 28: Migrate orchestration.core (Layer 4)

**Internal deps (peer+dev):** `@refinio/api`, `@refinio/one.core-exp`
**Import rewrites:** one.core → one.core-exp

---

### Task 29: Migrate transport.node (Layer 4)

**Internal deps (peer+dev):** `@refinio/connection.core`, `@refinio/transport.core`
**External deps:** `@roamhq/wrtc: ^0.9.1`

---

### Task 30: Migrate mcp.core (Layer 5)

**Internal deps (peer+dev):** `@refinio/one.core-exp`, `@refinio/api`, `@refinio/memory.core`
**External deps:** `@modelcontextprotocol/sdk: catalog:`
**Import rewrites:** one.core → one.core-exp

---

### Task 31: Migrate lama.core (Layer 5)

**Internal deps (peer+dev):** `@refinio/api`, `@refinio/assembly.core`, `@refinio/chat.core`, `@refinio/mcp.core`, `@refinio/memory.core`, `@refinio/one.core-exp`, `@refinio/one.knowledge`, `@refinio/one.models-exp`, `@refinio/settings.core`
**External deps:** `@anthropic-ai/sdk: catalog:`, `kokoro-js: ^1.2.1`, `node-fetch: catalog:`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp
**Note:** Skip `@refinio/rss.core` dependency (not in migration list)

---

### Task 32: Migrate ui.core (Layer 5)

**Internal deps (peer+dev):** `@refinio/lama.core`, `@refinio/chat.core`, `@refinio/connection.core`, `@refinio/contact.core`, `@refinio/memory.core`, `@refinio/trust.core`, `@refinio/api`
**External peer deps:** `react: catalog:`
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp (if any)

---

### Task 33: Migrate lama.ui (Layer 5)

**Internal deps (peer+dev):** `@refinio/assembly.core`, `@refinio/chat.core`, `@refinio/chat.media`, `@refinio/connection.core`, `@refinio/lama.core`, `@refinio/local.core`, `@refinio/one.core-exp`, `@refinio/one.knowledge`, `@refinio/settings.core`, `@refinio/trust.core`, `@refinio/ui.core`
**External deps:** Radix UI components (many), plus other UI libs
**External peer deps:** `react: catalog:`, `react-dom: catalog:`, optional 3D libs
**Import rewrites:** one.core → one.core-exp, one.models → one.models-exp
**Note:** This is a React component library. It uses `typecheck` not `build` (delivers source). Ensure turbo.json handles this.

---

### Task 34: Final verification and cleanup

**Step 1: Full clean build**
```bash
pnpm clean && pnpm install && pnpm build
```

**Step 2: Verify all packages are in workspace**
```bash
pnpm ls --depth 0 -r
```

**Step 3: Check for any remaining old import references**
```bash
grep -r "@refinio/one\.core\"" packages/ --include="*.ts" -l | grep -v one.core-exp
grep -r "@refinio/one\.models\"" packages/ --include="*.ts" -l | grep -v one.models-exp
```

**Step 4: Verify turbo.json has all tasks properly configured**

**Step 5: Update root CLAUDE.md with new package references**

**Step 6: Commit**
```bash
git commit -m "chore: final migration cleanup and verification"
```
