# ChatView/MessageView Migration Guide

## Status

✅ **Components copied to lama.ui**:
- `ChatView.tsx` (521 lines)
- `MessageView.tsx` (595 lines)

✅ **Infrastructure ready**:
- BridgeContext in ui.core
- Shared hooks (useLamaMessages, useLamaAuth, useLamaPeers)
- Both platforms have compatible lamaBridge implementations

## Required Changes

### 1. ChatView.tsx Import Updates

**Current imports (lines 1-15):**
```typescript
import { useLamaMessages } from '@/hooks/useLamaMessages'
import { useLamaAuth, useLamaPeers } from '@/hooks/useLama'
import { lamaBridge } from '@/bridge/lama-bridge'
import { topicAnalysisService } from '@/services/topic-analysis-service'
import { useChatSubjects } from '@/hooks/useChatSubjects'
import { useChatKeywords } from '@/hooks/useChatKeywords'
```

**Change to:**
```typescript
// Shared hooks from ui.core
import { useLamaMessages, useLamaAuth, useLamaPeers, useBridge } from '@lama/ui'

// Platform-specific hooks (remain as props or keep platform-specific)
// Option A: Accept as props
interface ChatViewProps {
  // ... existing props
  useChatSubjects: typeof useChatSubjects
  useChatKeywords: typeof useChatKeywords
}

// Option B: Keep platform-specific imports (requires build config)
// These use window.electronAPI directly, can't be fully abstracted yet
```

**Change lamaBridge usage:**
```typescript
// Line 8: Remove
- import { lamaBridge } from '@/bridge/lama-bridge'

// Add in component:
const ChatView = memo(function ChatView({ ... }) {
  const bridge = useBridge() // Get bridge from context

  // Replace all lamaBridge usages with bridge:
  - const models = await lamaBridge.getAvailableModels()
  + const models = await bridge.getAvailableModels()

  - await lamaBridge.switchTopicModel(conversationId, newModelId)
  + await bridge.switchTopicModel(conversationId, newModelId)

  - await lamaBridge.clearConversation(conversationId)
  + await bridge.clearConversation(conversationId)

  // Event subscriptions:
  - const unsubSubjects = lamaBridge.on('subjects:updated', handleSubjectsUpdated)
  + const unsubSubjects = bridge.on('subjects:updated', handleSubjectsUpdated)
})
```

### 2. MessageView.tsx Import Updates

**Current imports (lines 1-20):**
```typescript
import { type Message, lamaBridge } from '@/bridge/lama-bridge'
import { attachmentService } from '@/services/attachments/AttachmentService'
import { createAttachmentView } from '@lama/ui'
```

**Change to:**
```typescript
// Use BridgeContext instead
import { useBridge, type BridgeMessage as Message } from '@lama/ui'

// Attachment service - needs to be abstracted or passed as prop
interface MessageViewProps {
  // ... existing props
  attachmentService?: AttachmentService // Pass from platform
}
```

**Change lamaBridge usage in MessageView:**
```typescript
// Add at top of component:
const bridge = useBridge()

// Replace lamaBridge with bridge throughout
```

### 3. Resolve Platform-Specific Dependencies

**Topic Analysis Hooks** (`useChatSubjects`, `useChatKeywords`):
- Use `window.electronAPI` directly
- Cannot be fully abstracted without IPC handlers in browser
- **Options**:
  1. Pass as props from platform
  2. Create stub implementations for browser
  3. Add IPC handlers to browser platform

**Attachment Service**:
- Platform-specific file handling
- **Solution**: Pass as prop or via context

**KeywordDetailPanel, topicAnalysisService**:
- Check if these exist in lama.ui
- If not, may need to stay platform-specific

### 4. UI Component Imports

**Already in lama.ui** (can use relative imports):
- `./chat/ChatHeader`
- `./chat/ChatContext`
- `./chat/KeywordLine`
- `./chat/EnhancedMessageBubble`
- `./chat/EnhancedMessageInput`

**Need to check**:
- `./KeywordDetail/KeywordDetailPanel` - may be platform-specific
- `./ProposalCarousel` - check if in lama.ui
- `useProposals` hook - check if platform-specific

### 5. shadcn/ui Imports

**Current**: `@/components/ui/*`
**Change to**: Relative imports or configure path alias in lama.ui

```typescript
- import { Card, CardContent } from '@/components/ui/card'
+ import { Card, CardContent } from './ui/card'
```

## Platform Integration

### Browser App.tsx

```typescript
import { BridgeProvider } from '@lama/ui'
import { lamaBridge } from './bridge/lama-bridge'
import { ChatView } from '@lama/ui' // Import shared ChatView

function App() {
  return (
    <PlansProvider plans={plans}>
      <BridgeProvider bridge={lamaBridge}>
        <ChatView
          // ... props
          // Pass platform-specific hooks if needed
        />
      </BridgeProvider>
    </PlansProvider>
  )
}
```

### Electron App.tsx

```typescript
import { BridgeProvider } from '@lama/ui'
import { lamaBridge } from './bridge/lama-bridge'
import { ChatView } from '@lama/ui' // Import shared ChatView

// Same pattern as browser
```

## Testing Checklist

- [ ] ChatView renders in browser
- [ ] ChatView renders in Electron
- [ ] Messages load and display
- [ ] Sending messages works
- [ ] AI streaming works
- [ ] Topic analysis features work (subjects, keywords)
- [ ] Attachments work
- [ ] Event subscriptions work

## Next Steps

1. Fix imports in ChatView.tsx (lines 1-15)
2. Fix imports in MessageView.tsx (lines 1-20)
3. Add useBridge() calls in both components
4. Replace all lamaBridge references with bridge
5. Resolve platform-specific dependencies (props or context)
6. Update both App.tsx files with BridgeProvider
7. Test in both platforms
8. Export from lama.ui/index.ts

## Notes

- Both lamaBridge implementations are compatible with LAMABridge interface
- Plans are already available via PlansContext
- BridgeContext provides lamaBridge via dependency injection
- Platform-specific features can be passed as props or kept as separate imports
