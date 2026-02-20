/**
 * MemoryPlan Interface
 *
 * Platform-agnostic interface for memory operations.
 * This is the UI contract that implementations must satisfy.
 * Maps to memory.core's MemoryPlan and ChatMemoryPlan functionality.
 */
export interface MemoryPlanInterface {
  /** Get memory status for a topic */
  getStatus(params: { topicId: string }): Promise<{
    enabled: boolean
    config?: any
  }>

  /** Toggle memory extraction for a topic */
  toggle(params: { topicId: string }): Promise<{
    enabled: boolean
  }>

  /** Enable memory extraction for a topic */
  enable(params: {
    topicId: string
    autoExtract?: boolean
    keywords?: string[]
  }): Promise<{
    enabled: boolean
    config?: any
  }>

  /** Disable memory extraction for a topic */
  disable(params: { topicId: string }): Promise<{
    enabled: boolean
  }>

  /** Extract subjects from chat history */
  extract(params: {
    topicId: string
    limit?: number
  }): Promise<{
    subjects: Array<{
      id: string
      description: string
      keywords: string[]
      createdAt?: number
      lastSeenAt?: number
    }>
    totalMessages: number
    processingTime: number
  }>

  /** Find related memories by keywords */
  find(params: {
    topicId?: string
    keywords: string[]
    limit?: number
  }): Promise<{
    memories: Array<{
      id: string
      idHash?: string
      description: string
      keywords: string[]
      sources?: Array<{
        type: string
        id: string
        extractedAt: number
      }>
      relevanceScore?: number
    }>
    searchKeywords: string[]
    totalFound: number
  }>

  /** List all journal entries (subjects) */
  listJournal(params?: { limit?: number }): Promise<{
    entries: Array<{
      idHash: string
      id: string
      name?: string
      description?: string
      created?: number
      modified?: number
      metadata?: Record<string, any>
    }>
    total: number
  }>

  /** Get a single journal entry with HTML content */
  getJournalEntry(params: { idHash: string }): Promise<{
    idHash: string
    id: string
    name?: string
    description?: string
    created?: number
    modified?: number
    metadata?: Record<string, any>
    filePath?: string
    html?: string
  } | null>

  /** Get knowledge graph data for 3D visualization */
  getKnowledgeGraph(): Promise<{
    success: boolean
    data?: {
      nodes: Array<{
        id: string
        label: string
        type: 'topic' | 'subject' | 'keyword'
        metadata?: Record<string, any>
      }>
      edges: Array<{
        source: string
        target: string
        type: string
        weight?: number
      }>
    }
    error?: string
  }>

  // ===== Portable Memory Import/Export =====

  /**
   * Export a memory as a portable HTML document.
   * Creates self-contained HTML with signature, profile, and certificate chain.
   */
  exportMemory(params: {
    /** Hash of the memory/subject to export */
    hash: string
    /** Export options */
    options?: {
      /** Sign the document (default: true) */
      sign?: boolean
      /** Include signer profile (default: true) */
      embedProfile?: boolean
      /** Include certificate chain (default: true) */
      embedCertificateChain?: boolean
      /** Convert file:// URLs to embedded BLOBs (default: false) */
      resolveExternalUrls?: boolean
    }
  }): Promise<{
    success: boolean
    /** The portable HTML document */
    html?: string
    /** Suggested filename */
    filename?: string
    error?: string
  }>

  /**
   * Import a portable memory HTML document.
   * Verifies signature, evaluates trust, and restores the memory.
   */
  importMemory(params: {
    /** The portable HTML document content */
    html: string
  }): Promise<{
    success: boolean
    /** Hash of the imported memory */
    memoryHash?: string
    /** ID hash of the imported memory */
    memoryIdHash?: string
    /** Signature verification result */
    signatureValid?: boolean
    /** Whether the signer was already known/trusted */
    signerTrusted?: boolean
    /** Signer info (if signature present) */
    signer?: {
      personId: string
      name?: string
      isNew: boolean
    }
    error?: string
  }>

  /**
   * Preview a portable memory before importing.
   * Extracts metadata without storing anything.
   */
  previewImport(params: {
    /** The portable HTML document content */
    html: string
  }): Promise<{
    success: boolean
    /** Memory title/description */
    title?: string
    /** Memory author (from content) */
    author?: string
    /** Signer info (from signature) */
    signer?: {
      personId: string
      name?: string
      signingKey: string
      signedAt: number
    }
    /** Signature status */
    signatureValid?: boolean
    /** Trust status of signer */
    signerTrusted?: boolean
    /** Trust reason */
    trustReason?: string
    error?: string
  }>

  // ===== Memory Object CRUD =====

  /**
   * List all Memory objects.
   * Returns constructed memory documents for display in UI.
   */
  listMemories(params?: { limit?: number }): Promise<{
    memories: Array<{
      idHash: string
      title: string
      summary?: string
      factsCount: number
      entitiesCount: number
      sourceSubjects: string[]
      createdAt?: number
    }>
    total: number
  }>
}
