/* eslint-disable @typescript-eslint/no-empty-interface */

/**
 * LAMA-specific type declarations for ONE.core objects
 * This extends the @OneObjectInterfaces module with our custom types
 */

// Import assembly.core types (Plan, Assembly, Story are defined there)
import type { Plan, Assembly, Story } from '@refinio/assembly.core';
// Import memory.core types
import type { Memory } from '@refinio/memory.core/types/Memory.js';

declare module '@OneObjectInterfaces' {
    // Certificate interfaces needed for trust operations
    // These are normally augmented by one.models certificate files, but those are excluded
    // from lama.core's build-time compilation, so we declare them here explicitly
    export interface OneCertificateInterfaces {
        TrustKeysCertificate: TrustKeysCertificate;
        AffirmationCertificate: AffirmationCertificate;
    }

    // TrustKeysCertificate - certifies that keys in a profile are trusted
    export interface TrustKeysCertificate {
        $type$: 'TrustKeysCertificate';
        profile: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash<import('@refinio/one.models/lib/recipes/Leute/Profile.js').Profile>;
        license: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash<License>;
    }

    // AffirmationCertificate - affirms/vouches for data
    export interface AffirmationCertificate {
        $type$: 'AffirmationCertificate';
        data: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash;
        license: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash<License>;
    }

    // License interface for certificates
    export interface License {
        $type$: 'License';
        name: string;
        certificateType: string;
        validDurationInMs: number;
    }

    // Add our custom versioned object types
    export interface OneVersionedObjectInterfaces {
        GlobalLLMSettings: GlobalLLMSettings;
        AISettings: AISettings;
        AppSettings: AppSettings;
        AI: AI;
        AIList: AIList;
        LLM: LLM;
        TTS: TTS;
        STT: STT;
        Subject: Subject; // Topic analysis
        SubjectDescription: SubjectDescription; // Context-scoped provenance
        Keyword: Keyword;
        ProposalConfig: ProposalConfig;
        Proposal: Proposal;
        ProposalInteractionPlan: ProposalInteractionPlan;
        ProposalInteractionResponse: ProposalInteractionResponse;
        GlueContentProposal: GlueContentProposal;
        // Assembly.core types (imported above)
        Plan: Plan;
        Assembly: Assembly;
        Story: Story;
        // Memory.core types
        Memory: Memory;
    }

    // Add our custom ID object types
    export interface OneIdObjectInterfaces {
        LLM: LLM;
        TTS: TTS;
        STT: STT;
    }

    // Define our custom object interfaces
    /**
     * Ollama server configuration for multi-server support
     */
    export interface OllamaServerConfig {
        id: string;              // Unique ID for this server
        name: string;            // Display name ("Local", "Home Server", etc.)
        baseUrl: string;         // Server URL (e.g., "http://localhost:11434")
        authType?: 'none' | 'bearer';
        enabled: boolean;        // Can disable without deleting
    }

    export interface GlobalLLMSettings {
        $type$: 'GlobalLLMSettings';
        creator: string; // Person ID hash - this is the ID field (enables direct lookup)
        created: number;
        modified: number;
        defaultModelId?: string;
        temperature: number;
        maxTokens: number;
        enableAutoSummary: boolean;
        enableAutoResponse: boolean;
        defaultPrompt: string;
        ollamaServers?: OllamaServerConfig[];  // Multi-server support
    }

    export interface AISettings {
        $type$: 'AISettings';
        name: string; // Instance name - this is the ID field
        defaultProvider: string;
        autoSelectBestModel: boolean;
        preferredModelIds: string[];
        defaultModelId?: string;
        temperature: number;
        maxTokens: number;
        systemPrompt?: string;
        streamResponses: boolean;
        autoSummarize: boolean;
        enableMCP: boolean;
    }

    export interface AppSettings {
        $type$: 'AppSettings';
        owner: string; // Instance owner ID hash - this is the ID field
        // App Settings
        theme: string;
        language: string;
        notifications: boolean;
        soundEnabled: boolean;
        vibrationEnabled: boolean;
        compactMode: boolean;
        showTimestamps: boolean;
        dateFormat: string;
        // Device Settings
        discoveryEnabled: boolean;
        discoveryPort: number;
        autoConnect: boolean;
        addOnlyConnectedDevices: boolean;
        showOfflineDevices: boolean;
        discoveryTimeout: number;
        // Network Settings
        commServerUrl: string;
        autoReconnect: boolean;
        connectionTimeout: number;
        enableWebSocket: boolean;
        enableQUIC: boolean;
        enableBluetooth: boolean;
        // AI Settings
        aiEnabled: boolean;
        aiProvider: string;
        aiModel: string;
        aiTemperature: number;
        aiMaxTokens: number;
        aiStreamResponses: boolean;
        aiAutoSummarize: boolean;
        aiKeywordExtraction: boolean;
        // Privacy Settings
        encryptStorage: boolean;
        requirePINOnStartup: boolean;
        autoLockTimeout: number;
        sendAnalytics: boolean;
        sendCrashReports: boolean;
        // Chat Settings
        enterToSend: boolean;
        showReadReceipts: boolean;
        groupMessagesBy: string;
        maxHistoryDays: number;
        autoDownloadMedia: boolean;
        maxMediaSize: number;
    }

    /**
     * LLM capability information for prompt adaptation
     */
    export interface LLMCapabilities {
        /** Context window size in tokens */
        contextWindow: number;
        /** Can process images */
        supportsVision?: boolean;
        /** Supports extended thinking/reasoning (Claude 3.5+, o1) */
        supportsThinking?: boolean;
        /** Supports function/tool calling */
        supportsTools?: boolean;
        /** Supports streaming responses */
        supportsStreaming?: boolean;
        /** Suggested response style based on model characteristics */
        responseStyle?: 'concise' | 'detailed' | 'balanced';
    }

    export interface LLM {
        $type$: 'LLM';
        name: string; // ID field - model name
        server: string; // ID field - server URL (mandatory, defaults to http://localhost:11434)
        modelId: string; // Primary model identifier (e.g., "claude-sonnet-4-5")
        filename: string;
        modelType: 'local' | 'remote';
        provider?: string; // Provider name (e.g., "anthropic", "ollama") - optional for backward compat
        inferenceType?: 'ondevice' | 'server' | 'cloud'; // Where model runs: ondevice=transformers.js, server=Ollama/LMStudio, cloud=Claude/OpenAI
        active: boolean;
        deleted: boolean;
        creator?: string;
        created: number;
        modified: number;
        createdAt: string;
        lastUsed: string;
        lastInitialized?: number;
        usageCount?: number;
        size?: number;
        personId?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<import('@refinio/one.core/lib/recipes.js').Person>;
        owner?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<import('@refinio/one.core/lib/recipes.js').Person>;
        capabilities?: LLMCapabilities | Array<'chat' | 'inference'>; // Support both forms
        // Model parameters
        temperature?: number;
        maxTokens?: number;
        contextSize?: number;
        batchSize?: number;
        threads?: number;
        mirostat?: number;
        topK?: number;
        topP?: number;
        // Optional properties
        architecture?: string;
        contextLength?: number;
        quantization?: string;
        checksum?: string;
        downloadUrl?: string;
        systemPrompt?: string;
        // Network configuration (for remote Ollama)
        baseUrl?: string;
        authType?: 'none' | 'bearer';
        encryptedAuthToken?: string;
        // Model role for dual-model architecture
        role?: 'reasoning' | 'response' | 'both';
    }

    /**
     * TTS (Text-to-Speech) model configuration
     * Model weights are stored as blobs and referenced here
     */
    export interface TTS {
        $type$: 'TTS';
        name: string; // ID field - model identifier (e.g., 'chatterbox')
        huggingFaceRepo: string; // HuggingFace repo (e.g., 'onnx-community/chatterbox-ONNX')
        displayName?: string; // Human-readable name for UI
        modelType: 'local' | 'remote';
        sampleRate: number; // Audio output sample rate (e.g., 24000)
        requiresReferenceAudio?: boolean; // Voice cloning needs reference
        defaultVoiceUrl?: string; // Default voice audio URL
        status: 'not_installed' | 'downloading' | 'installed' | 'loading' | 'ready' | 'error';
        sizeBytes?: number; // Total model size
        downloadProgress?: number; // 0-100 during download
        errorMessage?: string; // Error details if status is 'error'
        // Blob references for model files
        modelBlobs?: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash<import('@refinio/one.core/lib/recipes.js').BLOB>[];
        blobMetadata?: string; // JSON mapping filename -> blob hash
        provider?: string; // e.g., 'transformers.js', 'onnx-runtime'
        architecture?: string; // e.g., 'chatterbox', 'vits'
        capabilities?: Array<'voice-cloning' | 'multilingual' | 'streaming'>;
        owner?: string; // Person/Instance ID hash
        created: number;
        modified: number;
        lastUsed?: number;
        usageCount?: number;
        deleted?: boolean;
    }

    /**
     * STT (Speech-to-Text) model configuration (Whisper, etc.)
     * Model weights are stored as blobs and referenced here
     */
    export interface STT {
        $type$: 'STT';
        name: string; // ID field - model identifier (e.g., 'whisper-tiny')
        huggingFaceRepo: string; // HuggingFace repo (e.g., 'onnx-community/whisper-tiny')
        displayName?: string; // Human-readable name for UI
        modelType: 'local' | 'remote';
        sampleRate: number; // Expected input sample rate (e.g., 16000)
        languages?: string[]; // Supported languages (ISO 639-1 codes)
        supportsTranslation?: boolean;
        status: 'not_installed' | 'downloading' | 'installed' | 'loading' | 'ready' | 'error';
        sizeBytes?: number; // Total model size
        downloadProgress?: number; // 0-100 during download
        errorMessage?: string; // Error details if status is 'error'
        // Blob references for model files
        modelBlobs?: import('@refinio/one.core/lib/util/type-checks.js').SHA256Hash<import('@refinio/one.core/lib/recipes.js').BLOB>[];
        blobMetadata?: string; // JSON mapping filename -> blob hash
        provider?: string; // e.g., 'transformers.js', 'onnx-runtime'
        architecture?: string; // e.g., 'whisper', 'wav2vec2'
        sizeVariant?: string; // e.g., 'tiny', 'base', 'small', 'medium', 'large'
        capabilities?: Array<'multilingual' | 'translation' | 'timestamps' | 'streaming'>;
        owner?: string; // Person/Instance ID hash
        created: number;
        modified: number;
        lastUsed?: number;
        usageCount?: number;
        deleted?: boolean;
    }

    /**
     * AI personality configuration
     * Combines creation context (auto-generated) with user customization
     */
    export interface AIPersonality {
        /** Context from AI creation (device, locale, time, app) */
        creationContext?: {
            device: string;
            locale: string;
            time: number;
            app: string;
        };
        /** Personality traits (e.g., ["curious", "concise"]) */
        traits?: string[];
        /** Knowledge work plugin skills (e.g., ["sales", "productivity"]) */
        skills?: string[];
        /** User-defined prompt addition */
        systemPromptAddition?: string;
    }

    export interface AI {
        $type$: 'AI';
        aiId: string; // ID field - AI identifier (e.g., "dreizehn" from AI creation email prefix)
        displayName: string;
        personId: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<import('@refinio/one.core/lib/recipes.js').Person>; // AI Person ID
        llmId?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<LLM>; // Optional LLM ID hash; undefined = use app default
        modelId: string; // Model identifier (e.g., "gpt-oss:20b")
        owner: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<import('@refinio/one.core/lib/recipes.js').Person> | import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<import('@refinio/one.core/lib/recipes.js').Instance>; // Owner Person/Instance ID
        created: number;
        modified: number;
        active: boolean;
        deleted: boolean;
        // AI behavior flags (global defaults, can be overridden per-topic)
        analyse?: boolean; // Run analytics extraction (default: true)
        respond?: boolean; // Generate AI responses (default: true)
        ignore?: boolean; // Skip entirely (default: false)
        personality?: AIPersonality;
    }

    export interface AIList {
        $type$: 'AIList';
        id: string; // ID field - fixed value 'ai-list' (singleton per user)
        aiIds: Set<import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<AI>>; // Set of AI IdHashes for easy enumeration
        modified: number;
    }

    /**
     * SubjectSource - tracks where a subject was mentioned
     */
    export interface SubjectSource {
        type: 'chat' | 'manual' | 'import';
        id: string;                    // topicId for chat, userId for manual, etc.
        extractedAt: number;
        confidence?: number;
    }

    /**
     * Keyword - extracted term from conversations
     * Stored as ONE.core versioned object with `term` as the ID property.
     */
    export interface Keyword {
        $type$: 'Keyword';
        term: string;              // The keyword text (isId: true in recipe)
        frequency: number;         // How often it appears
        subjects: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Subject>[];  // Associated subject IDs
        score?: number;            // Relevance score 0-1
        createdAt: number;         // First extraction time
        lastSeen: number;          // Most recent occurrence
    }

    /**
     * Subject - distinct theme identified by keyword combination
     * Stored as ONE.core versioned object with `keywords` as the ID property.
     * Subjects with identical keywords get the same ID hash (automatic deduplication).
     *
     * NOTE: Subject does NOT store metadata (timeRanges, createdAt, lastSeenAt, messageCount).
     * These are COMPUTED from Story objects via SubjectMetadataService.
     * Why: Content-addressed DB - metadata updates would create new versions.
     */
    export interface Subject {
        $type$: 'Subject';
        id?: string;                    // Legacy identifier (optional)
        topic?: string;                 // Associated topic (backward compat)
        keywords?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Keyword>[];  // ID property - determines identity
        description?: string;           // LLM-generated description
        abstractionLevel?: number;      // 1-42 scale for hierarchy
        summary?: string;               // LLM-generated summary (knowledge, not metadata)

        // Hierarchy - parent/child relationships
        parent?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Subject>;
        children?: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Subject>[];

        // Embeddings for semantic matching (768 dims, nomic-embed-text-v1.5)
        embedding?: number[];
        embeddingModel?: string;  // Model used to generate embedding (e.g., 'nomic-embed-text-v1.5')

        // References
        topics?: string[];              // Which conversations contain this subject
        memories?: string[];            // Linked memory IDs
        messages?: string[];            // Direct ChatMessage hashes for easy text extraction
        sources?: SubjectSource[];      // Where this subject was mentioned (migration only)

        // State
        archived?: boolean;

        // === DEPRECATED METADATA (for migration compatibility) ===
        // These fields are deprecated. Use SubjectMetadataService to compute from Stories.
        // TODO: Remove after migration completes
        /** @deprecated Compute from Stories via SubjectMetadataService */
        timeRanges?: Array<{ start: number; end: number }>;
        /** @deprecated Compute from Stories via SubjectMetadataService */
        createdAt?: number;
        /** @deprecated Compute from Stories via SubjectMetadataService */
        lastSeenAt?: number;
        /** @deprecated Compute from Stories via SubjectMetadataService */
        messageCount?: number;
        /** @deprecated Use Feedback objects linked via Story */
        feedbackRefs?: string[];
    }

    /**
     * SubjectDescription - provenance for a Subject, optionally scoped to a Topic.
     * Identity: (subject + topic) if topic present, otherwise subject only.
     * Stories provide provenance: each Story.product points to any ONE object.
     *
     * - topic present: chat context (messages within a conversation)
     * - topic absent: document ingestion (content from outside chat)
     */
    export interface SubjectDescription {
        $type$: 'SubjectDescription';
        subject: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Subject>;
        topic?: string;    // Topic IdHash (optional - absent for document ingestion)
        stories: import('@refinio/one.core/lib/util/type-checks.js').SHA256IdHash<Story>[];
    }

    /**
     * Feedback - minimal user rating of content
     * Identity: target + author (one rating per person per target)
     * NO timestamp: Story provides it via reverse map
     * NO targetType: Subject understands what targets it has
     */
    export interface Feedback {
        $type$: 'Feedback';
        target: string;  // IdHash of rated thing (Message, Memory, etc.)
        author: string;  // Person IdHash who gave feedback
        rating: 'like' | 'dislike';
    }

    export interface ProposalConfig {
        $type$: 'ProposalConfig';
        userEmail: string; // ID property - user's email
        matchWeight: number; // 0.0 to 1.0 - weight given to keyword match
        recencyWeight: number; // 0.0 to 1.0 - weight given to recency
        recencyWindow: number; // milliseconds - time window for recency boost
        minJaccard: number; // 0.0 to 1.0 - minimum Jaccard similarity threshold
        minSimilarity?: number; // 0.0 to 1.0 - minimum embedding similarity threshold
        maxProposals: number; // 1-50 - maximum number of proposals to return
        updatedAt: number; // Unix timestamp of last update
    }

    export interface Proposal {
        $type$: 'Proposal';
        topicId: string; // ID property - where proposal appears
        pastSubject: string; // ID property - IdHash of past subject to share
        currentSubject?: string; // ID property - IdHash of current subject (optional for topic-level)
        matchedKeywords: string[]; // Keywords that matched
        relevanceScore: number; // Combined match + recency score
        sourceTopicId: string; // Where the past subject comes from
        pastSubjectName: string; // Display name
        createdAt: number; // Unix timestamp
    }

    export interface ProposalInteractionPlan {
        $type$: 'ProposalInteractionPlan';
        userEmail: string; // ID property - who is interacting
        proposalIdHash: string; // ID property - which proposal (IdHash)
        action: 'view' | 'dismiss' | 'share'; // ID property - what action
        topicId: string; // Context: where the interaction happened
        createdAt: number; // Unix timestamp
    }

    export interface ProposalInteractionResponse {
        $type$: 'ProposalInteractionResponse';
        plan: string; // ID property - IdHash of the plan
        success: boolean; // Did the action succeed?
        executedAt: number; // Unix timestamp
        sharedToTopicId?: string; // Optional: for 'share' actions
        viewDuration?: number; // Optional: for 'view' actions (milliseconds)
        error?: string; // Optional: if success = false
    }

    export interface GlueContentProposal {
        $type$: 'GlueContentProposal';
        sourceUrl: string;
        sourceType: string;
        sourceTitle: string;
        originalContent: string;
        rewrittenContent: string;
        memoryHash?: string;
        createdAt: number;
    }

    // AssemblyPlan and CubeAssembly removed - use Plan/Assembly/Story from @refinio/assembly.core instead
}