// UI Primitives
export * from './components/ui/alert-dialog'
export * from './components/ui/alert'
export * from './components/ui/avatar'
export * from './components/ui/badge'
export * from './components/ui/button'
export * from './components/ui/card'
export * from './components/ui/checkbox'
export * from './components/ui/dialog'
export * from './components/ui/dropdown-menu'
export * from './components/ui/input'
export * from './components/ui/label'
export * from './components/ui/progress'
export * from './components/ui/scroll-area'
export * from './components/ui/separator'
export * from './components/ui/slider'
export * from './components/ui/switch'
export * from './components/ui/tabs'
export * from './components/ui/textarea'
export * from './components/ui/horizontal-tree'
export * from './components/ui/hash-display'
export * from './components/ui/activity-heatmap'
export * from './components/ui/milestone-tags'
export * from './components/ui/InferenceStatus'

// Card primitives
export * from './components/ui/card-primitives'

// Card components
export * from './components/cards'

// Chat Components
export * from './components/chat/ChatContext'
export * from './components/chat/ChatHeader'
export * from './components/chat/MessageBubble'
export * from './components/chat/EnhancedMessageInput'
export * from './components/chat/FormattedMessageContent'
export * from './components/chat/KeywordDisplay'
export * from './components/chat/KeywordLine'
export * from './components/chat/LLMErrorRecovery'
export * from './components/chat/MessageContextMenu'
export * from './components/chat/MessageHistory'
export * from './components/chat/SubjectDetailPanel'

// Shared Platform Components
export { ChatLayout } from './components/ChatLayout'
export { ChatView } from './components/ChatView'
export type { ChatViewProps, LLMIdentityInfo } from './components/ChatView'
export { MessageView } from './components/MessageView'
export { TypingIndicator } from './components/TypingIndicator'
export type { ComposingUser } from './components/TypingIndicator'

// Layout Components
export { AppHeader } from './components/layout/AppHeader'
export type { AppHeaderProps, MobileContext } from './components/layout/AppHeader'
export { MobileBottomNav, MOBILE_NAV_HEIGHT } from './components/layout/MobileBottomNav'
export type { NavTab, MobileBottomNavProps } from './components/layout/MobileBottomNav'

// Attachment Components
export * from './components/attachments/AttachmentViewFactory'
export * from './components/attachments/ImageAttachmentView'
export * from './components/attachments/VideoAttachmentView'
export * from './components/attachments/AudioAttachmentView'
export * from './components/attachments/DocumentAttachmentView'
export * from './components/attachments/UnknownAttachmentView'

// Audit Components
export * from './components/audit/AuditPanel'
export * from './components/audit/AuditorBadge'
export * from './components/audit/AttestationStatus'
export * from './components/audit/QRCodeDisplay'

// MCP Components
export * from './components/mcp'

// Journal Components
export * from './components/journal/ConversationCard'
export * from './components/journal/ConversationList'
export * from './components/journal/JournalEntryCard'
export * from './components/journal/JournalDetailView'
export * from './components/journal/JournalView'

// Device Components
export * from './components/device/DevicesView'
export * from './components/device/TransportBadges'
export * from './components/device/DiscoveryHistory'
export * from './components/device/AssemblySupplyView'
export * from './components/device/ChainOfTrustView'
export * from './components/device/SyncActivityIndicator'
export * from './components/device/SyncTimeline'

// Presentational Components
export * from './components/ParticipantAvatars'
export * from './components/ProposalCard'
export * from './components/ExpandableProposalCard'
export * from './components/ProposalCarousel'
export * from './components/LoginDeploy'
export * from './components/ModelSelectionDialog'
export * from './components/StatusBar'

// Dialog Components
export * from './components/InputDialog'
export * from './components/UserSelectionDialog'
export * from './components/GroupChatDialog'
export * from './components/AIConversationCard'

// Contact Components
export * from './components/contacts/AddContactDialog'
export * from './components/contacts/ProfileEditor'
export * from './components/contacts/ContactsView'

// Activity Components
export * from './components/activity/ContactActivityCard'

// Connections Components
export * from './components/connections'

// Settings Components
export { SettingsSection, type SettingsSectionProps } from './components/settings/SettingsSection'
export { SettingsPage, type SettingsPageProps } from './components/settings/SettingsPage'
export {
  ProfileSection,
  AISection,
  DevicesSection,
  NetworkSection,
  PrivacySection,
  StorageSection,
  AccountSection,
} from './components/settings/sections'
export * from './components/settings/DarkModeSwitch'
export * from './components/settings/AICreationLoader'
export * from './components/settings/LLMSettings'
export * from './components/settings/LocalModelsSection'
export * from './components/settings/ModelOnboarding'
export * from './components/settings/OllamaCorsHelp'
export * from './components/settings/OllamaServersSection'
export * from './components/settings/TopicPrioritySettings'
export * from './components/settings/AISettingsView'

// Hooks
export * from './hooks/useTheme'
export * from './hooks/useChat'
export * from './hooks/useMemory'
export * from './hooks/useContactAvatar'
export * from './hooks/useLocalModels'
export * from './hooks/useProposals'
export * from './hooks/useProposalDetails'
export * from './hooks/useContactActivity'
export { useKnowledgeGraph } from './hooks/useKnowledgeGraph'
export * from './hooks/useTTS'
export * from './hooks/useUnreadMessages'
export * from './hooks/useAlerts'
export * from './hooks/useWhatsAppSync'

// Types
export * from './types/proposals'
export * from './types/knowledge-graph'

// Avatar Components
export * from './components/avatar'

// Memory Components
export * from './components/MemoryView'
// TEMPORARILY DISABLED: KnowledgeGraph3D pulls in @react-three which causes React version conflicts
// export { KnowledgeGraph3D } from './components/KnowledgeGraph3D'
export { MemoryImportDialog } from './components/memory/MemoryImportDialog'

// Re-export from ui.core (selectively to avoid Node.js-only exports)
export type {
  LLMConfig,
  LLMConfigOperations,
  AIOperations,
  OllamaModelInfo,
  ModelOption,
  DownloadProgress,
  LAMAPlans,
  LAMAPlansContext,
  LAMABridge,
  Message as BridgeMessage,
  Peer as BridgePeer
} from '@refinio/ui.core'

export {
  useLamaMessages,
  useLamaAuth,
  useLamaPeers,
  useTopics,
  PlansProvider,
  usePlans,
  BridgeProvider,
  useBridge
} from '@refinio/ui.core'

// Routing
export type {
  RouterAdapter,
  RouteLocation,
  RouteParams,
  QueryParams,
  NavigationOptions,
  RouteDefinition
} from '@refinio/ui.core/routing'

export {
  LAMA_ROUTES,
  RouterProvider,
  useRouter,
  useLocation,
  useNavigate,
  useParams,
  useQuery,
  useIsRoute,
  useNavigationActions,
  BrowserHistoryAdapter,
  NavigateHomeProvider
} from '@refinio/ui.core/routing'

// Recovery
export type { RecoveryBundle } from './utils/recovery-url'
export { parseRecoveryFragment, validateRecoveryKeys, buildRecoveryUrl } from './utils/recovery-url'
export { RecoverRoute, type RecoverRouteProps } from './components/recovery/RecoverRoute'
export { RecoveryDocument, type RecoveryDocumentProps } from './components/recovery/RecoveryDocument'

// Utilities
export * from './lib/utils'

// Message entry enhancements
export {AutocompletePopup} from './components/chat/AutocompletePopup'
export {useAutocomplete} from './hooks/useAutocomplete'
export {useInputHistory} from './hooks/useInputHistory'
export {CommandProvider, EmojiProvider, IconProvider, EmojiLRU} from './providers/index'
export {replaceShortcodes} from './utils/emoji-renderer'
