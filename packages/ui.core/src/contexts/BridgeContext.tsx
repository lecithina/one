/**
 * BridgeContext - Platform-agnostic bridge abstraction
 *
 * Provides access to LAMA bridge for messaging, contacts, and real-time events.
 * Platforms inject their specific bridge implementation (browser: wraps Plans, Electron: wraps IPC).
 */

import { createContext, useContext, ReactNode } from 'react'

export interface Message {
  id: string
  senderId: string
  senderName?: string
  content: string
  timestamp: Date
  encrypted: boolean
  isAI?: boolean
  isOwn?: boolean  // Server-computed flag for current user's messages
  attachments?: any[]  // Note: thinking/reasoning stored as CLOB attachment named 'thinking.txt'
  topicId?: string
  topicName?: string
  format?: 'markdown' | 'plain' | 'html'
}

export interface Peer {
  id: string
  name: string
  connected?: boolean
  address?: string
  status?: 'connected' | 'disconnected' | 'connecting'
  lastSeen?: Date
}

/**
 * Instance entry for IoM/IoP display
 * Represents a device (own or contact's)
 */
export interface InstanceEntry {
  instanceId: string
  personId: string
  name: string
  platform: 'ios' | 'cube' | 'browser' | 'headless' | 'html' | 'unknown'
  trustLevel: 'self' | 'high' | 'medium' | 'low'
  status: 'online' | 'offline' | 'syncing'
  lastSeen: number
  capabilities: string[]
  isLocal: boolean
}

/**
 * LAMABridge Interface
 *
 * Platform-agnostic interface for LAMA operations.
 * - Browser: Implemented by wrapping Plans/Model
 * - Electron: Implemented by wrapping IPC calls
 */
export interface LAMABridge {
  // Event subscription
  on(event: string, handler: Function): (() => void) | void
  off(event: string, handler: Function): void

  // Messaging
  getMessages(topicId: string, options?: { before?: number; limit?: number }): Promise<{ messages: Message[], hasMore: boolean }>
  sendMessage(topicId: string, content: string, attachments?: any[]): Promise<string>
  clearConversation(topicId: string): Promise<void>

  // Contacts & Peers
  getPeerList(): Promise<Peer[]>
  getContacts(): Promise<any[]>
  connectToPeer(peerId: string): Promise<boolean>

  // Authentication
  getCurrentUser(): Promise<{ id: string; name: string } | null>
  login(id: string, password: string): Promise<boolean>
  logout(): Promise<void>
  createIdentity(name: string, password: string): Promise<string>

  // AI / LLM
  queryLocalAI(prompt: string): Promise<string>
  getAvailableModels(): Promise<Array<{ id: string; name: string }>>
  getDefaultModel(): Promise<string | null>
  setDefaultModel(modelId: string): Promise<boolean | void>
  switchAIModel(aiPersonId: string, modelId: string): Promise<boolean | void>
  getAIPersonForTopic(topicId: string): Promise<string | null>
  setAISettings?(params: { topicId: string; aiPersonId: string; setting: 'analyse' | 'respond' | 'ignore'; enabled: boolean }): Promise<{ success: boolean; error?: string }>
  setResponseLength(maxTokens: number): Promise<void>
  getResponseLength(): Promise<number>
  stopStreaming(topicId: string): Promise<{ success: boolean }>
  getActiveStream?(topicId: string): Promise<{ success: boolean; data?: { content: string; modelId: string; modelName?: string } | null }>

  // Topic Analysis
  getSubjects(topicId: string): Promise<{ success: boolean; data?: { subjects: any[] }; error?: string }>
  getKeywords(topicId: string): Promise<{ success: boolean; data?: { keywords: string[] }; error?: string }>
  getSubjectResonance?(subject: string): Promise<{ resonance: number; momentum: 'rising' | 'falling' | 'stable' }>
  attachSubject?(subject: string, hash: string, userId: string, confidence: number, topicId: string): Promise<void>

  // LLM Identity
  getLLMIdentity?(contactId: string): Promise<{
    name: string
    topSubjects: Array<{ name: string; affinity: number }>
    uniqueSubjects: string[]
    messageCount: number
    signatureHash: string
    similarContacts: string[]
  } | null>

  // Topic Version History (from ONE.core versioning)
  getTopicHistory?(topicId: string): Promise<{ success: boolean; data?: Array<{ hash: string; name: string; isCurrent: boolean }>; error?: string }>

  // Attachments
  storeAttachment?(data: ArrayBuffer, metadata: { name: string; mimeType: string; size?: number }): Promise<{ hash: string; type: string; mimeType: string; name: string; size: number }>
  getAttachment?(hash: string): Promise<{ data: ArrayBuffer; type: string; name: string; size: number } | null>

  // Avatar Operations
  getContactAvatar?(personId: string): Promise<{ url: string | null; loading: boolean; error: string | null }>

  // Feedback (like/dislike on AI responses)
  recordFeedback?(subjectId: string, feedbackType: 'like' | 'dislike'): Promise<{ success: boolean; error?: string }>

  // Instance Management (IoM/IoP)
  getMyInstances?(): Promise<InstanceEntry[]>
  getContactInstances?(): Promise<Record<string, InstanceEntry[]>>
  getLocalInstance?(): Promise<InstanceEntry | null>
  onInstancesChanged?(handler: () => void): () => void

  // Typing Indicators (composing state)
  setComposing?(topicId: string, isComposing: boolean): Promise<{ success: boolean; error?: string }>
}

const BridgeContext = createContext<LAMABridge | null>(null)

export interface BridgeProviderProps {
  bridge: LAMABridge
  children: ReactNode
}

/**
 * BridgeProvider - Injects platform-specific bridge implementation
 *
 * Usage:
 * - Browser: <BridgeProvider bridge={browserLamaBridge}>
 * - Electron: <BridgeProvider bridge={electronLamaBridge}>
 */
export function BridgeProvider({ bridge, children }: BridgeProviderProps) {
  return (
    <BridgeContext.Provider value={bridge}>
      {children}
    </BridgeContext.Provider>
  )
}

/**
 * useBridge - Access platform bridge from React components
 *
 * @throws Error if used outside BridgeProvider
 */
export function useBridge(): LAMABridge {
  const bridge = useContext(BridgeContext)

  if (!bridge) {
    throw new Error('useBridge must be used within a BridgeProvider')
  }

  return bridge
}
