# Lama Package Migration Design

**Date:** 2026-02-20
**Status:** Approved

## Goal

Migrate 32 packages from the lama monorepo (`/home/arne/Documents/repos/github/refinio/lama/`) into the one-experimental monorepo, following dependency order with proper pnpm workspace configuration.

## Key Decisions

1. **Naming:** Keep original `@refinio/` names for all new packages. Only `one.core-exp` and `one.models-exp` retain their `-exp` suffix.
2. **Internal dependencies:** All internal references use `peerDependencies: { "@refinio/pkg": "*" }` + `devDependencies: { "@refinio/pkg": "workspace:*" }`. This rule applies to ALL packages in the repo.
3. **one.core/one.models references:** New packages referencing one.core or one.models must use `@refinio/one.core-exp` and `@refinio/one.models-exp`.
4. **Publishing:** New packages are `"private": true`. No publish workflow changes.
5. **Catalogs:** Set up pnpm catalog for shared dependency versions (typescript, vitest, etc.).
6. **Foundation update:** Rebase one.core-exp and one.models-exp on latest lama submodule content, auto-resolving conflicts preferring lama.
7. **One commit per package.**

## Migration Order

### Phase 0: Setup
- Set up pnpm catalog in `pnpm-workspace.yaml`
- Update CLAUDE.md with internal dependency rule

### Phase 1: Foundation Rebase
- Rebase `one.core-exp` on latest lama `one.core` submodule
- Rebase `one.models-exp` on latest lama `one.models` submodule
- Verify `pnpm install && pnpm build`

### Phase 2: Layer 0 (no internal deps)
- `quicvc-protocol`
- `transport.core`
- `connection.btle`

### Phase 3: Layer 1 (depends on one.core-exp only)
- `meaning.core`
- `cube.space`
- `cube.time`
- `contact.core`

### Phase 4: Layer 2 (depends on one.core-exp + one.models-exp)
- `trust.core`
- `policy.core`
- `chat.media`
- `one.discovery`
- `one.knowledge`
- `settings.core`

### Phase 5: Layer 3 (depends on Layer 2)
- `trust.abac` (trust.core)
- `sync.core` (trust.core)
- `transport.browser` (transport.core)
- `cube.core` (meaning.core)
- `api` (trust.core, trust.abac)
- `local.core` (settings.core)
- `device.core` (one.discovery, trust.core)

### Phase 6: Layer 4 (depends on Layer 3)
- `memory.core` (meaning.core, api)
- `connection.core` (transport.core, api, trust.core)
- `assembly.core` (cube.core)
- `chat.core` (api)
- `orchestration.core` (api)
- `transport.node` (connection.core, transport.core)

### Phase 7: Layer 5 (top-level)
- `mcp.core` (api, memory.core)
- `lama.core` (many deps)
- `ui.core` (many deps)
- `lama.ui` (almost everything)

## Per-Package Migration Steps

For each package:
1. Copy source files (exclude node_modules, dist, lib, build, .turbo)
2. Update `package.json`:
   - Keep `@refinio/` scope, original name
   - Set `"private": true`
   - Add `publishConfig` with GitHub Packages registry
   - Update `repository.directory`
   - Convert internal deps to peer+dev pattern
   - Replace `@refinio/one.core` → `@refinio/one.core-exp`
   - Replace `@refinio/one.models` → `@refinio/one.models-exp`
   - Resolve `catalog:` references to concrete versions
   - Ensure proper `exports` field
3. Update `turbo.json` to include any package-specific build tasks
4. Run `pnpm install && pnpm build`
5. Commit: `feat: migrate @refinio/<package-name> from lama`

## Files to Ignore During Copy

- `node_modules/`
- `dist/`
- `lib/`
- `build/`
- `.turbo/`
- `*.tgz`
- `.DS_Store`

## Catalog Setup

Add to `pnpm-workspace.yaml`:
```yaml
catalog:
  typescript: ^5.7.2
  vitest: ^3.2.4
  mocha: ^10.2.0
  chai: ^4.3.0
  eslint: ^8.57.0
  prettier: ^3.4.0
  ws: ^8.18.0
  node-fetch: ^3.3.2
  react: 19.1.0
  react-dom: 19.1.0
  "@modelcontextprotocol/sdk": ^1.0.0
  "@anthropic-ai/sdk": ^0.30.0
```
