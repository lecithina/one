# UI.core Migration Progress

## Completed ✅

### 1. Extended Plans Facade with Platform Context
**File**: `ui.core/src/contexts/PlansContext.tsx`

Added `LAMAPlansContext` interface that extends `LAMAPlans` with:
- `ownerId?: string | null` - Current user's person ID
- `isTopicLoading?: (topicId: string) => boolean` - Check if topic is generating welcome message

### 2. Platform-Agnostic Hooks
**Files**:
- `ui.core/src/hooks/useTopics.ts`
- `ui.core/src/hooks/usePastIdentities.ts`

Created React hooks that use the Plans facade instead of platform-specific Model:
- Work on both Browser and Electron
- Use `usePlans()` from context instead of `useModel()`
- Eliminate dependency on platform-specific initialization checks

### 3. Updated ElectronPlansProvider
**File**: `lama.cube/electron-ui/src/providers/ElectronPlansProvider.tsx`

Extended to provide:
- All IPC-wrapped Plans (already done)
- `ownerId` - fetched via `onecore:getOwnerId` IPC call
- `isTopicLoading()` - stub implementation (returns false)

### 4. Added IPC Handler for Owner ID ✅
**Files**:
- `lama.cube/main/ipc/plans/one-core.ts` - Added `getOwnerId()` method
- `lama.cube/main/ipc/controller.ts` - Registered `onecore:getOwnerId` handler

IPC handler returns owner ID from NodeOneCore instance, properly checking for initialization.

## Next Steps 📋

### 5. Copy ChatLayout to ui.core
**Target**: `ui.core/src/components/ChatLayout.tsx`

Modifications needed:
1. Import hooks from ui.core instead of lama.browser:
   ```typescript
   import { useTopics, usePastIdentities } from '@lama/ui'
   ```

2. Replace `useModel()` with `usePlans()`:
   ```typescript
   const plans = usePlans()
   const { ownerId, isTopicLoading } = plans
   ```

3. Remove `model.initialized` checks (Plans are always available once provider is set up)

4. Update LLM operations to use `llmConfig` plan:
   ```typescript
   const models = await plans.llmConfig.getAvailableModels()
   await plans.llmConfig.switchTopicModel(topicId, modelId)
   ```

### 6. Update lama.browser to Use Shared ChatLayout
**File**: `lama.browser/browser-ui/src/App.tsx`

1. Update Model to provide extended context:
   ```typescript
   const plansWithContext: LAMAPlansContext = {
     ...model, // All plans
     ownerId: model.ownerId,
     isTopicLoading: (topicId) => model.aiAssistantModel?.topicManager?.isTopicLoading?.(topicId) || false
   }

   <PlansProvider plans={plansWithContext}>
   ```

2. Import ChatLayout from ui.core:
   ```typescript
   import { ChatLayout } from '@lama/ui'
   ```

### 7. Update lama.cube to Use Shared ChatLayout
**File**: `lama.cube/electron-ui/src/App.tsx`

1. Wrap app with ElectronPlansProvider (if not already done)

2. Import ChatLayout from ui.core:
   ```typescript
   import { ChatLayout } from '@lama/ui'
   ```


## Architecture Benefits

### Before (Duplicated Components)
```
lama.browser/ChatLayout.tsx  →  useModel() → Browser Model
lama.cube/ChatLayout.tsx     →  window.electronAPI → IPC → Node Model
```

**Problems**:
- Code duplication
- Different behaviors
- Hard to keep in sync
- AI titles missing in Electron

### After (Shared via Plans Facade)
```
ui.core/ChatLayout.tsx  →  usePlans() → LAMAPlansContext
                                        ↓
                              Browser: Model.plans + context
                              Electron: IPC wrappers + context
```

**Benefits**:
- Single source of truth
- Identical behavior
- Easy maintenance
- AI titles work everywhere

## Testing Plan

1. **Build ui.core**: Verify hooks and context compile correctly
2. **Update lama.browser**: Test that extended context works with browser Model
3. **Add IPC handler**: Implement `onecore:getOwnerId` in lama.cube
4. **Copy ChatLayout**: Move to ui.core with modifications
5. **Test both platforms**: Verify AI titles show correctly in both browser and Electron

## Rollback Plan

If issues arise:
1. Both platforms keep their existing ChatLayout in `.deprecated/` folders
2. Can revert imports to use local versions
3. ElectronPlansProvider is additive (doesn't break existing code)

## Success Criteria

- ✅ ChatLayout imports from `@lama/ui` work in both platforms
- ✅ AI participants show proper names (not "started-as-...")
- ✅ Contact enrichment works identically
- ✅ No platform-specific code in ChatLayout
- ✅ Build passes on both platforms
