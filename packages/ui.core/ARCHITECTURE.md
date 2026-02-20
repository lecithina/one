# UI Architecture: Plan Facade Pattern

## Executive Summary

**Problem**: Platform-specific implementations (lama.cube, lama.browser) were duplicating UI components and diverging in behavior, leading to bugs like incorrect AI title rendering.

**Solution**: Single source of truth for UI components. Platform-specific logic abstracted behind Plan interfaces. React components import from lama.browser/lama.ui, platforms provide Plan implementations.

**Status**: ✅ Architecture designed and implemented in lama.browser | ❌ lama.cube has regressed and violated architecture

---

## The Three Layers

### 1. UI Components (lama.ui + lama.browser/browser-ui)
**Location**: `lama.ui/src/components/` and `lama.browser/browser-ui/src/components/`

**Role**: Pure presentational components. NO data fetching, NO platform-specific code.

**Exports**: React components that accept data and callbacks as props.

**Example**:
```typescript
// lama.ui/src/components/chat/ChatHeader.tsx
export interface ChatHeaderProps {
  conversationName: string
  participants: Array<{ id: string; name: string; isAI: boolean }>
  onSendMessage: (content: string) => void
}

export function ChatHeader({ conversationName, participants, onSendMessage }: ChatHeaderProps) {
  // Pure UI - renders props, calls callbacks
}
```

### 2. Plan Interfaces (ui.core)
**Location**: `ui.core/src/types/plans.ts`

**Role**: TypeScript interfaces defining platform-agnostic business logic APIs.

**Key Interface**: `LAMAPlans` groups all plan interfaces:
```typescript
export interface LAMAPlans {
  chat: ChatPlan           // From @chat/core
  contacts: ContactsPlan   // From @chat/core
  ai: AIPlan              // From @lama/core
  llmConfig: LLMConfigPlan // From @lama/core
  // ... etc
}
```

**Plan Example**:
```typescript
// From @chat/core/plans/ContactsPlan.ts
export interface ContactsPlan {
  getContacts(): Promise<{
    success: boolean
    contacts: Array<{
      personId: string
      name: string
      isAI: boolean
    }>
  }>
}
```

### 3. Platform Implementations
Platforms provide `LAMAPlans` implementations via dependency injection.

#### lama.browser (Direct Plan Usage)
**Architecture**: Plans run directly in browser, no IPC needed.

**Implementation**:
```typescript
// lama.browser/browser-ui/src/App.tsx
import { PlansProvider } from '@lama/ui'
import { useModel } from './model'

function App() {
  const model = useModel() // Model has all Plans as properties

  const plans: LAMAPlans = {
    chat: model.chatPlan,
    contacts: model.contactsPlan,
    ai: model.aiPlan,
    llmConfig: model.llmConfigPlan,
    // ... etc - direct references
  }

  return (
    <PlansProvider plans={plans}>
      <ChatLayout />  {/* Imported from lama.browser/browser-ui */}
    </PlansProvider>
  )
}
```

**Components**:
```typescript
// lama.browser/browser-ui/src/components/ChatLayout.tsx
import { usePlans } from '@lama/ui'

export function ChatLayout() {
  const { contacts, chat } = usePlans()

  // Load contacts on mount
  useEffect(() => {
    contacts.getContacts().then(response => {
      // Build contactsMap for participant enrichment
      const map = new Map()
      for (const contact of response.contacts) {
        map.set(contact.personId, {
          name: contact.name,
          isAI: contact.isAI,
          color: contact.color
        })
      }
      setContactsMap(map)
    })
  }, [contacts])

  // Enrich participants with contact info
  const enrichedParticipants = topic.participants.map(participantId => {
    const contactInfo = contactsMap.get(participantId)
    return {
      id: participantId,
      name: contactInfo?.name || `Contact ${participantId.substring(0, 8)}`,
      isAI: contactInfo?.isAI || false,
      color: contactInfo?.color
    }
  })

  return <ChatHeader participants={enrichedParticipants} />
}
```

#### lama.cube (IPC Wrappers)
**Architecture**: Main process has Plans, renderer wraps IPC calls to match Plan interfaces.

**CRITICAL**: lama.cube should IMPORT ChatLayout from lama.browser, NOT duplicate it.

**Implementation** (REQUIRED but MISSING):
```typescript
// lama.cube/electron-ui/src/providers/ElectronPlansProvider.tsx
import { PlansProvider, type LAMAPlans } from '@lama/ui'
import type { ContactsPlan, ChatPlan } from '@chat/core'
import type { AIPlan, LLMConfigPlan } from '@lama/core'

/**
 * IPC Wrapper for ContactsPlan
 * Matches ContactsPlan interface from @chat/core
 */
const contactsPlan: ContactsPlan = {
  async getContacts() {
    return await window.electronAPI.invoke('contacts:list')
  },
  async createContact(params) {
    return await window.electronAPI.invoke('contacts:create', params)
  },
  // ... wrap all ContactsPlan methods
}

/**
 * IPC Wrapper for ChatPlan
 * Matches ChatPlan interface from @chat/core
 */
const chatPlan: ChatPlan = {
  async sendMessage(params) {
    return await window.electronAPI.invoke('chat:sendMessage', params)
  },
  async getConversations() {
    return await window.electronAPI.invoke('chat:getConversations')
  },
  // ... wrap all ChatPlan methods
}

// Complete LAMAPlans implementation for Electron
export const electronPlans: LAMAPlans = {
  contacts: contactsPlan,
  chat: chatPlan,
  ai: aiPlan,              // IPC wrapper for AIPlan
  llmConfig: llmConfigPlan, // IPC wrapper for LLMConfigPlan
  // ... etc - wrap ALL plans
}

/**
 * ElectronPlansProvider - Wraps app with Electron IPC-based plans
 */
export function ElectronPlansProvider({ children }: { children: ReactNode }) {
  return (
    <PlansProvider plans={electronPlans}>
      {children}
    </PlansProvider>
  )
}
```

**App.tsx** (REQUIRED but MISSING):
```typescript
// lama.cube/electron-ui/src/App.tsx
import { ElectronPlansProvider } from './providers/ElectronPlansProvider'
import { ChatLayout } from '@lama/browser/browser-ui/src/components/ChatLayout' // IMPORT, don't duplicate!

function App() {
  return (
    <ElectronPlansProvider>
      <ChatLayout />  {/* Same component as browser! */}
    </ElectronPlansProvider>
  )
}
```

---

## Current Architectural Violations in lama.cube

### ❌ Violation 1: No PlansProvider Setup
**Problem**: lama.cube has no `ElectronPlansProvider` or IPC wrapper objects.

**Impact**: Cannot use `usePlans()` hook, components make direct IPC calls inline.

**Evidence**:
```bash
$ grep -r "usePlans\|PlansProvider" lama.cube/electron-ui/src/
# Returns: No matches
```

### ❌ Violation 2: Duplicated UI Components
**Problem**: lama.cube has its own copy of `ChatLayout.tsx`, `ChatHeader.tsx`, etc.

**Impact**:
- Divergent behavior (e.g., lama.cube's ChatLayout doesn't enrich participants with contact info)
- Bugs like missing AI names in chat headers
- Maintenance burden - fixes must be applied twice

**Evidence**:
```
lama.cube/electron-ui/src/components/ChatLayout.tsx     # ❌ Duplicate
lama.browser/browser-ui/src/components/ChatLayout.tsx   # ✅ Source of truth
```

**Specific Bug**: lama.cube's ChatLayout lines 98-103:
```typescript
participants: (conv.participants || []).map((p: any) => ({
  id: typeof p === 'string' ? p : p.id,
  name: typeof p === 'string' ? p : (p.name || p.id),  // ❌ No contact lookup!
  isLLM: typeof p === 'string' ? false : (p.isLLM || false),
  color: typeof p === 'string' ? undefined : p.color
})),
```

vs lama.browser's ChatLayout lines 95-109:
```typescript
const enrichedParticipants = (topic.participants || []).map(participant => {
  const participantId = typeof participant === 'string'
    ? participant
    : (participant?.id || participant?.personId || String(participant))

  const contactInfo = contactsMap.get(participantId)  // ✅ Lookup contact!
  return {
    id: participantId,
    name: contactInfo?.name || `Contact ${participantId.substring(0, 8)}`, // ✅ Use contact name
    isLLM: contactInfo?.isLLM || false,
    color: contactInfo?.color
  }
})
```

### ❌ Violation 3: Direct Inline IPC Calls
**Problem**: Components call `window.electronAPI.invoke()` directly instead of using plans.

**Impact**:
- Tight coupling to Electron IPC
- Components cannot be reused across platforms
- No type safety from Plan interfaces

**Evidence**: lama.cube ChatLayout.tsx line 86:
```typescript
const result = await window.electronAPI.invoke('chat:getConversations')  // ❌ Direct IPC
```

vs correct pattern:
```typescript
const { chat } = usePlans()
const result = await chat.getConversations()  // ✅ Uses plan
```

---

## Migration Plan for lama.cube

### Phase 1: Create IPC Wrapper Layer
**Goal**: Implement `electronPlans` object matching `LAMAPlans` interface.

**Steps**:

1. **Create ElectronPlansProvider.tsx**
   ```bash
   touch lama.cube/electron-ui/src/providers/ElectronPlansProvider.tsx
   ```

2. **Implement IPC wrappers for each Plan**:
   - Start with ContactsPlan (needed for AI title fix)
   - Add ChatPlan, AIPlan, LLMConfigPlan
   - Continue until all plans from `ui.core/types/plans.ts` are wrapped

3. **Pattern for each Plan**:
   ```typescript
   const contactsPlan: ContactsPlan = {
     // For each method in ContactsPlan interface:
     async methodName(params) {
       return await window.electronAPI.invoke('contacts:methodName', params)
     }
   }
   ```

### Phase 2: Replace Duplicated Components
**Goal**: Delete lama.cube copies, import from lama.browser.

**Components to replace**:
- ❌ Delete: `lama.cube/electron-ui/src/components/ChatLayout.tsx`
- ❌ Delete: `lama.cube/electron-ui/src/components/chat/ChatHeader.tsx`
- ❌ Delete: `lama.cube/electron-ui/src/components/ParticipantAvatars.tsx`
- ✅ Import: `from '@lama/browser/browser-ui/src/components/ChatLayout'`

**Steps**:
1. Update `lama.cube/electron-ui/src/App.tsx` to import ChatLayout from lama.browser
2. Verify lama.browser components work with Electron (they should - they use `usePlans()`)
3. Delete duplicated files
4. Update all imports

### Phase 3: Wrap App with ElectronPlansProvider
**Goal**: Make `usePlans()` work in lama.cube.

**Steps**:
1. Update `App.tsx` to wrap entire app:
   ```typescript
   import { ElectronPlansProvider } from './providers/ElectronPlansProvider'

   function App() {
     return (
       <ElectronPlansProvider>
         {/* All components can now use usePlans() */}
       </ElectronPlansProvider>
     )
   }
   ```

2. Test that `usePlans()` works in any component:
   ```typescript
   function MyComponent() {
     const { contacts } = usePlans()
     // This now works!
   }
   ```

### Phase 4: Verify AI Title Fix
**Goal**: Confirm AI names display correctly in chat headers.

**Expected behavior**:
- Contact names load via `contactsPlan.getContacts()`
- Participants enriched with contact info (name, isAI flag, color)
- AI assistant name displays in chat header (not ID or "Contact xyz...")

**Test**:
1. Open chat with AI assistant
2. Verify chat header shows AI name (e.g., "Claude", "GPT-4")
3. Verify participant avatars show correct names on hover

---

## Enforcement

### Code Review Checklist
- [ ] No new UI components in platform packages (lama.cube, lama.browser/browser-ui is OK)
- [ ] All components use `usePlans()` instead of direct IPC/Model access
- [ ] New plans added to `ui.core/types/plans.ts` LAMAPlans interface
- [ ] Platform implementations provide complete LAMAPlans object

### Architecture Tests
```typescript
// ui.core/tests/architecture.test.ts
describe('Architecture enforcement', () => {
  it('lama.cube should have ElectronPlansProvider', () => {
    expect(() => require('lama.cube/electron-ui/src/providers/ElectronPlansProvider'))
      .not.toThrow()
  })

  it('lama.cube should not duplicate ChatLayout', () => {
    expect(fs.existsSync('lama.cube/electron-ui/src/components/ChatLayout.tsx'))
      .toBe(false)
  })

  it('electronPlans should match LAMAPlans interface', () => {
    const { electronPlans } = require('lama.cube/electron-ui/src/providers/ElectronPlansProvider')

    // Check all required plans exist
    expect(electronPlans.contacts).toBeDefined()
    expect(electronPlans.chat).toBeDefined()
    expect(electronPlans.ai).toBeDefined()
    // ... etc
  })
})
```

---

## Benefits

### Single Source of Truth
- UI components defined once in lama.browser/lama.ui
- Bug fixes apply to all platforms automatically
- Consistent behavior across browser and Electron

### Type Safety
- Plan interfaces provide compile-time checks
- IPC wrappers must match Plan interfaces
- Refactoring is safe (TypeScript catches breaking changes)

### Testability
- Mock plan implementations for unit tests
- Test components without IPC/networking
- Platform-independent component testing

### Maintainability
- Changes to business logic happen in plan implementations
- UI components remain stable
- Platform-specific code isolated to provider layer

---

## Anti-Patterns to Avoid

### ❌ Don't: Duplicate UI Components
```typescript
// lama.cube/electron-ui/src/components/ChatLayout.tsx  ❌ NO
export function ChatLayout() { /* ... */ }
```

### ✅ Do: Import from lama.browser
```typescript
// lama.cube/electron-ui/src/App.tsx  ✅ YES
import { ChatLayout } from '@lama/browser/browser-ui/src/components/ChatLayout'
```

### ❌ Don't: Direct IPC in Components
```typescript
// ❌ NO
function MyComponent() {
  const data = await window.electronAPI.invoke('contacts:list')
}
```

### ✅ Do: Use Plans via usePlans()
```typescript
// ✅ YES
function MyComponent() {
  const { contacts } = usePlans()
  const data = await contacts.getContacts()
}
```

### ❌ Don't: Skip PlansProvider
```typescript
// ❌ NO - App without provider
function App() {
  return <ChatLayout />  // usePlans() will throw!
}
```

### ✅ Do: Wrap with Provider
```typescript
// ✅ YES
function App() {
  return (
    <ElectronPlansProvider>
      <ChatLayout />  {/* usePlans() works! */}
    </ElectronPlansProvider>
  )
}
```

---

## References

- **Plan Facade Pattern**: `ui.core/src/contexts/PlansContext.tsx`
- **Plan Interfaces**: `ui.core/src/types/plans.ts`
- **Browser Implementation**: `lama.browser/browser-ui/src/App.tsx`
- **Architecture Docs**: `lama.browser/docs/PLAN-BASED-ARCHITECTURE.md`

---

## FAQ

### Q: Why not just use a generic transport abstraction?
**A**: Plans ARE the transport abstraction. Each plan encapsulates a specific domain (contacts, chat, AI) with clear interfaces. Generic abstractions lack domain semantics and type safety.

### Q: Can I add platform-specific methods to a plan?
**A**: Yes, but make them optional in `LAMAPlans` interface:
```typescript
export interface LAMAPlans {
  filesystem?: FilesystemPlan  // Electron only
  storage?: StoragePlan        // Browser only
}
```

### Q: What if I need to add a new plan?
**A**:
1. Define interface in the appropriate `.core` package
2. Add to `ui.core/types/plans.ts` LAMAPlans interface
3. Implement in all platforms (browser: direct, cube: IPC wrapper)
4. Use via `usePlans()` in components

### Q: Why is this better than the old approach?
**A**:
- **Old**: Each platform duplicated UI → diverged → bugs
- **New**: Single UI source → plans abstract platform → consistent behavior

---

**Last Updated**: 2025-11-20
**Status**: Architecture designed ✅ | lama.browser compliant ✅ | lama.cube non-compliant ❌
