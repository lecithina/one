/**
 * LAMAPlans Interface
 *
 * This interface groups all Plans from lama.core/chat.core/connection.core
 * for platform-agnostic UI component access.
 *
 * KEY INSIGHT: Plans ARE the facade. This interface just organizes them.
 *
 * Each platform provides these Plans via dependency injection:
 * - lama.browser: Model instance has all Plans directly
 * - lama.cube: IPC wrappers that match Plan interfaces
 * - lama.thin: Native bridge wrappers that match Plan interfaces
 */

// Type-only imports from source packages (no runtime dependencies)
// lama.core plans
import type { AIPlan } from '@refinio/lama.core/plans/AIPlan.js'
import type { AIAssistantPlan } from '@refinio/lama.core/plans/AIAssistantPlan.js'
import type { TopicAnalysisPlan } from '@refinio/lama.core/plans/TopicAnalysisPlan.js'
import type { ProposalsPlan } from '@refinio/lama.core/plans/ProposalsPlan.js'
import type { KeywordDetailPlan } from '@refinio/lama.core/plans/KeywordDetailPlan.js'
import type { WordCloudSettingsPlan } from '@refinio/lama.core/plans/WordCloudSettingsPlan.js'
import type { LLMConfigPlan } from '@refinio/lama.core/plans/LLMConfigPlan.js'
import type { CryptoPlan } from '@refinio/lama.core/plans/CryptoPlan.js'
import type { AuditPlan } from '@refinio/lama.core/plans/AuditPlan.js'
import type { JournalPlan } from '@refinio/assembly.core'
import type { CubePlan } from '@refinio/lama.core/plans/CubePlan.js'
import type { ExportPlan } from '@refinio/lama.core/plans/ExportPlan.js'

// chat.core plans
import type { ChatPlan } from '@refinio/chat.core/plans/ChatPlan.js'
import type { ContactsPlan } from '@refinio/chat.core/plans/ContactsPlan.js'
import type { FeedForwardPlan } from '@refinio/chat.core/plans/FeedForwardPlan.js'

// connection.core plans
import type { ConnectionPlan } from '@refinio/connection.core/plans/ConnectionPlan.js'

// trust.core plans
import type { TrustPlan } from '@refinio/trust.core/plans/TrustPlan.js'

// transport.core plans
import type { TransportPlan } from '@refinio/transport.core'

// contact.core plans (for activity tracking - different from chat.core's ContactsPlan)
import type { ContactsPlan as ContactActivityPlan } from '@refinio/contact.core/plans/ContactsPlan.js'

// memory.core types (source of truth - breaks lama.core <-> ui.core cycle)
import type { MemoryPlanInterface } from '@refinio/memory.core'

/**
 * Memory Plan - re-exported from memory.core
 */
export type MemoryPlan = MemoryPlanInterface

/**
 * @deprecated Import MemoryPlanInterface from @refinio/memory.core directly
 */
export type { MemoryPlanInterface }

/**
 * Ingestion Plan Interface
 *
 * Platform-agnostic interface for document ingestion.
 * Creates topics for document extraction and manages the ingestion flow.
 */
export interface IngestionPlan {
  /**
   * Start a document ingestion session.
   * Creates a new topic with the document as the first message.
   */
  startIngestion(params: {
    /** Document title (from filename or extracted) */
    title: string
    /** Document content (extracted text) */
    content: string
    /** Original document as blob for attachment */
    documentBlob?: ArrayBuffer
    /** Document MIME type */
    mimeType: string
    /** Original filename */
    filename: string
    /** Document metadata */
    metadata?: {
      author?: string
      pageCount?: number
      creationDate?: Date
    }
    /** Model to use for extraction (optional, uses default) */
    modelId?: string
  }): Promise<{
    success: boolean
    /** ID of the created ingestion topic */
    topicId?: string
    /** Error message if failed */
    error?: string
  }>
}

/**
 * Complete Plans interface for LAMA UI components.
 *
 * These are NOT new abstractions - they are the actual Plan classes
 * from lama.core, chat.core, and connection.core packages.
 *
 * Plans use dependency injection for platform-specific behavior
 * (passed to constructor), so the UI just calls Plan methods.
 */
export interface LAMAPlans {
  // ===== AI Plans (from lama.core) =====

  /** AI operations (model selection, chat, streaming) */
  ai: AIPlan

  /** AI Assistant orchestration (component-based architecture) */
  aiAssistant: AIAssistantPlan

  /** Topic analysis (keyword/subject extraction, summaries) */
  topicAnalysis: TopicAnalysisPlan

  /** Context-aware knowledge sharing proposals */
  proposals: ProposalsPlan

  /** Keyword detail management */
  keywordDetail: KeywordDetailPlan

  /** Word cloud visualization settings */
  wordCloudSettings: WordCloudSettingsPlan

  /** LLM configuration management */
  llmConfig: LLMConfigPlan

  /** Cryptographic operations (keys, signing, verification) */
  crypto: CryptoPlan

  /** Audit logging and compliance */
  audit: AuditPlan

  /** Journal for LLM interaction history */
  journal: JournalPlan

  // ===== Memory Plans (from memory.core) =====

  /** Memory operations (global subjects, search, extraction) */
  memory: MemoryPlan

  /** Document ingestion (PDF, web pages -> knowledge extraction) */
  ingestion?: IngestionPlan

  // ===== Chat Plans (from chat.core) =====

  /** Chat operations (send message, get conversations, etc.) */
  chat: ChatPlan

  /** Contact management (list, create, update) */
  contacts: ContactsPlan

  /** Export conversations (HTML, JSON, etc.) */
  export: ExportPlan

  /** Feed-forward actions (share context between topics) */
  feedForward: FeedForwardPlan

  // ===== Contact Plans (from contact.core) =====

  /** Contact activity tracking (communication events, milestones) */
  contactActivity: ContactActivityPlan

  // ===== Connection Plans (from connection.core) =====

  /** P2P connection management (pairing, sync, transport) */
  connection: ConnectionPlan

  // ===== Trust Plans (from trust.core) =====

  /** Trust and identity management */
  trust?: TrustPlan

  // ===== Transport Plans (from transport.core) =====

  /** Transport layer (WebRTC invites, connections) */
  transport?: TransportPlan

  // ===== Cube Plans (dimensional storage) =====

  /** Dimensional storage and queries (AI tracking, memory timelines) */
  cube: CubePlan

  // ===== Platform-Specific Plans (optional) =====

  /**
   * Storage management (browser IndexedDB quota, cleanup)
   * Only available in browser platform
   */
  storage?: StoragePlan

  /**
   * Subscription management (browser-based identity subscriptions)
   * Only available in browser platform
   */
  subscription?: SubscriptionPlan

  /**
   * Filesystem operations (Electron file dialogs, paths)
   * Only available in Electron platform
   */
  filesystem?: FilesystemPlan

  /**
   * ONE.core instance operations (clear storage, restart)
   * Available on platforms with persistent storage
   */
  onecore?: OnecorePlan

  // ===== Local Models Plans (from local.core) =====

  /**
   * Local inference models (Whisper, embeddings)
   * Cross-platform: ONNX in browser, native in Electron/mobile
   */
  localModels?: LocalModelsPlan

  /**
   * WhatsApp integration via Baileys
   * Only available on Node.js platforms (Electron, headless)
   */
  baileys?: BaileysPlan

  /**
   * Settings management (profile, network, privacy, API keys)
   * Cross-platform settings access
   */
  settings?: SettingsPlan

  /**
   * Moltbook integration (AI social network)
   * Only available on Node.js platforms (Electron, headless)
   */
  molt?: MoltPlan

  /**
   * RSS feed ingestion (subscribe, fetch, ingest articles)
   * Only available on Node.js platforms (Electron, headless)
   */
  rss?: RssPlan

  /**
   * Glue content proposals (AI-rewritten posts from RSS/YouTube/documents)
   * Only available on Node.js platforms (Electron, headless)
   */
  glueContentProposals?: GlueContentProposalsPlan

  /**
   * glue.one identity management (create/import/view publication identity)
   * Cross-platform
   */
  glueIdentity?: GlueIdentityPlan
}

/**
 * Platform-specific: Glue content proposals
 * Manages AI-rewritten content proposals for glue.one topic
 */
export interface GlueContentProposalsPlan {
  getProposals(): Promise<{ proposals: any[]; count: number }>
  getProposalCount(): Promise<number>
  approve(params: { proposalIdHash: string; publishText: string }): Promise<{ success: boolean; glueTopicId?: string; error?: string }>
  dismiss(params: { proposalIdHash: string }): Promise<{ success: boolean; remainingCount: number }>
}

/**
 * Cross-platform: glue.one identity management
 * Create, import, view, and export publication identity for glue.one
 */
export interface GlueIdentityPlan {
  /** Create a new identity (random keys) and register on glue.one server */
  createIdentity(params: { displayName: string; tier?: string }): Promise<{
    success: boolean
    personIdHash?: string
    publicKey?: string
    privateKey?: string
    error?: string
    nameTaken?: boolean
  }>

  /** Import an existing identity (from private key backup) */
  importIdentity(params: { displayName: string; privateKeyBase64: string }): Promise<{
    success: boolean
    personIdHash?: string
    publicKey?: string
    error?: string
    keyMismatch?: boolean
    nameNotFound?: boolean
  }>

  /** Get info about the currently configured identity */
  getIdentityInfo(): Promise<{
    configured: boolean
    personIdHash?: string
    displayName?: string
    publicKey?: string
  }>

  /** Export the private signing key for backup */
  getPrivateKey(): Promise<{
    success: boolean
    privateKey?: string
    error?: string
  }>
}

/**
 * Platform-specific: Moltbook AI social network integration
 * Syncs messages with moltbook.com via glue.moltbook adapter
 */
export interface MoltPlan {
  /** Get moltbook configuration */
  getConfig(): Promise<{
    success: boolean
    config: {
      enabled: boolean
      agentName: string | null
      profileUrl: string | null
      submoltUrl: string | null
      claimed: boolean
    }
    error?: string
  }>

  /** Enable or disable moltbook integration */
  setEnabled(enabled: boolean): Promise<{
    success: boolean
    error?: string
  }>

  /** Trigger a manual sync with moltbook */
  syncNow(): Promise<{
    success: boolean
    syncedPosts?: number
    error?: string
  }>

  /** Get the molt topic ID */
  getMoltTopic(): Promise<{
    success: boolean
    topicId?: string
    exists: boolean
    error?: string
  }>

  /** Get the moltbook feed */
  getFeed(limit?: number): Promise<{
    success: boolean
    posts?: Array<{
      id: string
      title: string
      content?: string
      url?: string
      author: { name: string }
      submolt: { name: string; display_name?: string }
      upvotes: number
      downvotes: number
      created_at: string
    }>
    error?: string
  }>
}

/**
 * Platform-specific: RSS feed ingestion
 * Only available on Node.js platforms (Electron, headless) because
 * reallysimple uses Node HTTP (browser has CORS issues with external feeds).
 */
export interface RssPlan {
  /** Get all configured feeds */
  getFeeds(): Promise<{ success: boolean; data?: any[]; error?: string }>

  /** Add a new RSS feed */
  addFeed(url: string, label?: string): Promise<{ success: boolean; data?: any[]; error?: string }>

  /** Remove a feed by URL */
  removeFeed(url: string): Promise<{ success: boolean; data?: any[]; error?: string }>

  /** Enable or disable a feed */
  toggleFeed(url: string, enabled: boolean): Promise<{ success: boolean; data?: any[]; error?: string }>

  /** Refresh a single feed (fetch and ingest new items) */
  refreshFeed(url: string): Promise<{ success: boolean; data?: { url: string; newItems: number; error?: string }; error?: string }>

  /** Refresh all enabled feeds */
  refreshAll(): Promise<{ success: boolean; data?: Array<{ url: string; newItems: number; error?: string }>; error?: string }>
}

/**
 * Platform-specific: Browser storage management
 * Used for IndexedDB quota display and cleanup
 */
export interface StoragePlan {
  /** Get current storage quota and usage */
  getQuota(): Promise<{
    usage: number
    quota: number
    available: number
  }>

  /** Clean up old data to free space */
  cleanup(options: {
    dryRun?: boolean
    olderThan?: number // milliseconds
  }): Promise<{
    success: boolean
    freedBytes: number
    itemsDeleted: number
  }>
}

/**
 * Platform-specific: Browser subscription management
 * Used for identity subscription system in browser
 */
export interface SubscriptionPlan {
  /** List all subscriptions */
  list(): Promise<Array<{
    id: string
    name: string
    status: 'active' | 'expired' | 'pending'
    expiresAt: number
  }>>

  /** Export subscription data */
  export(): Promise<string> // JSON string

  /** Verify subscription status */
  verify(id: string): Promise<boolean>
}

/**
 * Platform-specific: Electron filesystem operations
 * Used for file dialogs and path operations in Electron
 */
export interface FilesystemPlan {
  /** Show open file dialog */
  openFile(options?: {
    filters?: Array<{ name: string; extensions: string[] }>
    multiSelect?: boolean
  }): Promise<string[]>

  /** Show save file dialog */
  saveFile(options?: {
    defaultPath?: string
    filters?: Array<{ name: string; extensions: string[] }>
  }): Promise<string | undefined>

  /** Get platform-specific paths (downloads, documents, etc.) */
  getPath(name: 'downloads' | 'documents' | 'pictures' | 'desktop'): Promise<string>
}

/**
 * Platform-specific: ONE.core instance operations
 * Used for low-level instance management (clear storage, restart, etc.)
 */
export interface OnecorePlan {
  /** Clear all app storage and restart */
  clearStorage(): Promise<{ success: boolean; error?: string }>
}

/**
 * Cross-platform: Local inference models (Whisper, embeddings)
 * Implementations:
 * - Browser: ONNX runtime in WebWorker
 * - Electron: Native ONNX or subprocess
 * - Mobile: Native frameworks (CoreML, NNAPI)
 */
export interface LocalModelsPlan {
  /** Check if Whisper model is ready for transcription */
  whisperIsReady(): Promise<{ success: boolean; data: boolean; error?: string }>

  /** Transcribe audio using local Whisper model */
  whisperTranscribe(params: {
    /** Audio data as array (will be converted to Float32Array) */
    audio: number[]
    /** Optional language code (auto-detect if not specified) */
    language?: string
  }): Promise<{
    success: boolean
    data?: {
      text: string
      segments?: Array<{
        start: number
        end: number
        text: string
      }>
    }
    error?: string
  }>

  /** Get local model status */
  getStatus(modelId: string): Promise<{
    status: 'unloaded' | 'downloading' | 'loading' | 'ready' | 'error'
    progress?: number
    error?: string
  }>

  /** Load a local model */
  loadModel(modelId: string): Promise<{
    success: boolean
    error?: string
  }>

  /** Unload a local model */
  unloadModel(modelId: string): Promise<{
    success: boolean
    error?: string
  }>
}

/**
 * Platform-specific: WhatsApp integration via Baileys
 * Only available on Node.js platforms (Electron/lama.cube, lama.headless)
 * Not available in browser due to Baileys Node.js dependency
 */
export interface BaileysPlan {
  /** Connect to WhatsApp (starts QR code or pairing code flow) */
  connect(params?: {
    /** Use QR code for authentication (default: true) */
    useQR?: boolean
    /** Phone number for pairing code authentication */
    phoneNumber?: string
  }): Promise<{
    success: boolean
    /** Base64 encoded QR code (if useQR) */
    qrCode?: string
    /** 8-digit pairing code (if !useQR) */
    pairingCode?: string
    error?: string
  }>

  /** Wait for connection to complete (with timeout) */
  waitForConnection(params?: { timeoutMs?: number }): Promise<{
    success: boolean
    error?: string
  }>

  /** Disconnect from WhatsApp */
  disconnect(): Promise<{
    success: boolean
    error?: string
  }>

  /** Get connection status */
  getStatus(): Promise<{
    connected: boolean
    phoneNumber?: string
  }>

  /** Request pairing code for phone number authentication */
  requestPairingCode(params: { phoneNumber: string }): Promise<{
    success: boolean
    pairingCode?: string
    error?: string
  }>

  /** Get current QR code (if available during connection) */
  getQRCode(): Promise<{
    success: boolean
    qrCode?: string
  }>

  /** Get current pairing code (if available during connection) */
  getPairingCode(): Promise<{
    success: boolean
    pairingCode?: string
  }>

  /** Send a message via WhatsApp (using topic ID) */
  sendMessage(params: {
    topicId: string
    text: string
  }): Promise<{
    success: boolean
    messageId?: string
    error?: string
  }>

  /** Send a message directly to a WhatsApp JID */
  sendMessageToJid(params: {
    jid: string
    text: string
  }): Promise<{
    success: boolean
    messageId?: string
    error?: string
  }>
}

/**
 * Cross-platform: Settings management
 *
 * Core interface matches settings.core/SettingsPlan.
 * Profile and storage methods are platform extensions (not actual settings).
 */
export interface SettingsPlan {
  // ============================================================================
  // Core Settings Methods (from settings.core)
  // ============================================================================

  /** Get all settings for this instance */
  getAll?(): Promise<{
    settings: Record<string, Record<string, any>>
    instanceSettingsIdHash: string | null
  }>

  /** Get settings for a specific module */
  getSection?(request: { moduleId: string }): Promise<{
    moduleId: string
    values: Record<string, any>
  }>

  /** Update settings for a module */
  updateSection?(request: { moduleId: string; values: Record<string, any> }): Promise<{
    settings: Record<string, Record<string, any>>
    updatedModule: string
  }>

  /** Update a single field */
  updateField?(request: { moduleId: string; key: string; value: any }): Promise<{
    settings: Record<string, Record<string, any>>
    updatedModule: string
  }>

  /** Reset a module to defaults */
  resetSection?(request: { moduleId: string }): Promise<{
    settings: Record<string, Record<string, any>>
    updatedModule: string
  }>

  /** List all registered settings modules */
  listModules?(): Promise<{
    modules: Array<{
      id: string
      name: string
      module: string
      fieldCount: number
    }>
  }>

  // ============================================================================
  // API Key Methods (stored locally, not synced via CHUM)
  // ============================================================================

  /** Get API key for a provider */
  getApiKey(provider: string): Promise<string | undefined>

  /** Set API key for a provider */
  setApiKey(provider: string, apiKey: string): Promise<void>

  /** Remove API key for a provider */
  removeApiKey(provider: string): Promise<void>

  /** Get all stored API keys */
  getAllApiKeys(): Promise<Record<string, string>>

  // ============================================================================
  // Convenience Methods (wrap getSection/updateSection)
  // ============================================================================

  /** Get network settings */
  getNetworkSettings(): Promise<Record<string, any>>

  /** Update network settings */
  updateNetworkSettings(values: Record<string, any>): Promise<void>

  /** Get privacy settings */
  getPrivacySettings(): Promise<Record<string, any>>

  /** Update privacy settings */
  updatePrivacySettings(values: Record<string, any>): Promise<void>

  /** Get AI settings */
  getAISettings?(): Promise<Record<string, any>>

  /** Update AI settings */
  updateAISettings?(values: Record<string, any>): Promise<void>

  /** Get UI settings */
  getUISettings?(): Promise<Record<string, any>>

  /** Update UI settings */
  updateUISettings?(values: Record<string, any>): Promise<void>

  // ============================================================================
  // Platform Extensions (not actual settings - identity/storage ops)
  // ============================================================================

  /** Get user profile (identity operation, not settings) */
  getProfile?(): Promise<{
    displayName: string
    publicKey: string
  }>

  /** Update user profile (identity operation, not settings) */
  updateProfile?(params: { displayName: string }): Promise<{ success: boolean }>

  /** Get storage statistics (platform-specific) */
  getStorageStats?(): Promise<{
    success: boolean
    data: {
      used: number
      total: number
      breakdown: {
        messages: number
        files: number
        cache: number
      }
    }
  }>

  /** Run storage cleanup (platform-specific) */
  runCleanup?(options: any): Promise<{ success: boolean }>
}
