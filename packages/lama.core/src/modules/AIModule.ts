// packages/lama.browser/browser-ui/src/modules/AIModule.ts
import type { Module } from '@refinio/api';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models-exp/lib/models/Chat/TopicModel.js';
import type PropertyTreeStore from '@refinio/one.models-exp/lib/models/SettingsModel.js';
import type { TrustPlan } from '@refinio/trust.core/plans/TrustPlan.js';

// ONE.core storage imports
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getIdObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { getObject, storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { getInstanceOwnerIdHash } from '@refinio/one.core-exp/lib/instance.js';

// Assembly/Story imports for journal tracking
import { StoryFactory } from '@refinio/api/plan-system';
import { getAllEntries } from '@refinio/one.core-exp/lib/reverse-map-query.js';
import { createAccess } from '@refinio/one.core-exp/lib/access.js';
import { createPersonWithDefaultKeys } from '@refinio/one.models-exp/lib/misc/person.js';

// LAMA core plans (platform-agnostic business logic - AI-related)
import { AIPlan } from '@refinio/lama.core/plans/AIPlan.js';
import { AIAssistantPlan } from '@refinio/lama.core/plans/AIAssistantPlan.js';
import { TopicAnalysisPlan } from '@refinio/lama.core/plans/TopicAnalysisPlan.js';
import { ProposalsPlan } from '@refinio/lama.core/plans/ProposalsPlan.js';
import { KeywordDetailPlan } from '@refinio/lama.core/plans/KeywordDetailPlan.js';
import { WordCloudSettingsPlan } from '@refinio/lama.core/plans/WordCloudSettingsPlan.js';
import { LLMConfigPlan } from '@refinio/lama.core/plans/LLMConfigPlan.js';
import { CryptoPlan } from '@refinio/lama.core/plans/CryptoPlan.js';
import { AuditPlan } from '@refinio/lama.core/plans/AuditPlan.js';
import { SubjectsPlan } from '@refinio/lama.core/plans/SubjectsPlan.js';
import { CubePlan } from '@refinio/lama.core/plans/CubePlan.js';

// LAMA core AI models (message listener)
import { AIMessageListener } from '@refinio/lama.core/models/ai/index.js';

// LAMA core models (LLM and AI object management)
import { LLMObjectManager } from '@refinio/lama.core/models/LLMObjectManager.js';
import { AIObjectManager } from '@refinio/lama.core/models/AIObjectManager.js';
import { GlobalLLMSettingsManager } from '@refinio/lama.core/models/settings/GlobalLLMSettingsManager.js';

// Proposal services
import { ProposalEngine } from '@refinio/lama.core/services/proposal-engine.js';
import { ProposalRanker } from '@refinio/lama.core/services/proposal-ranker.js';
import { ProposalCache } from '@refinio/lama.core/services/proposal-cache.js';

// LAMA core services
import { LLMManager } from '@refinio/lama.core/services/llm-manager.js';
import type { LLMPlatform } from '@refinio/lama.core/services/llm-platform.js';
import { AIToolExecutor, type AIToolExecutorDeps } from '@refinio/lama.core/services/AIToolExecutor.js';
import { planRegistry } from '@refinio/api/registry';

/**
 * Platform-specific LLM configuration interface
 * Platforms implement this to provide validator and config manager
 */
export interface LLMConfigAdapter {
  ollamaValidator: {
    testOllamaConnection: (server: string, authToken?: string, serviceName?: string) => Promise<any>;
    fetchOllamaModels: (server: string, authToken?: string) => Promise<any[]>;
  };
  configManager: {
    encryptToken: (token: string) => string;
    decryptToken: (encrypted: string) => string;
    computeBaseUrl: (modelType: string, baseUrl?: string) => string;
    isEncryptionAvailable: () => boolean;
  };
}

/**
 * AIModule - AI and LLM functionality
 *
 * Provides:
 * - AI Plans (AIPlan, AIAssistantPlan, etc.)
 * - LLM management
 * - Topic analysis
 * - Proposals
 *
 * Platform-agnostic - requires LLMPlatform and LLMConfigAdapter injection
 */
export class AIModule implements Module {
  readonly name = 'AIModule';

  static demands = [
    { targetType: 'LeuteModel', required: true },
    { targetType: 'ChannelManager', required: true },
    { targetType: 'TopicModel', required: true },
    { targetType: 'Settings', required: true },
    { targetType: 'TrustPlan', required: true },
    { targetType: 'JournalPlan', required: true },
    { targetType: 'OneCore', required: true },
    { targetType: 'TopicAnalysisModel', required: true },
    { targetType: 'StoryFactory', required: true },
    { targetType: 'SettingsPlan', required: true },  // Required for AI settings persistence via settings.core
    { targetType: 'LLMManager', required: false },  // Optional - platform can supply pre-initialized LLMManager
    { targetType: 'CoreMemoryPlan', required: false },  // Optional - enables AI memory persistence when available
    { targetType: 'TopicDimension', required: false },  // Optional - enables O(1) channel-to-topic lookups in AIMessageListener
    { targetType: 'ContactDimension', required: false },  // Optional - enables O(1) contact lookups in AIManager
    { targetType: 'SemanticDimension', required: false },  // Optional - enables embedding-based memory retrieval in prompts
    { targetType: 'EventRecordingPlan', required: false }  // Optional - enables journal recording for AI contact creation
  ];

  static supplies = [
    { targetType: 'AIPlan' },
    { targetType: 'AIAssistantPlan' },
    { targetType: 'TopicAnalysisPlan' },
    { targetType: 'LLMConfigPlan' },
    { targetType: 'ProposalsPlan' },
    { targetType: 'KeywordDetailPlan' },
    { targetType: 'WordCloudSettingsPlan' },
    { targetType: 'CryptoPlan' },
    { targetType: 'AuditPlan' },
    { targetType: 'SubjectsPlan' },
    { targetType: 'LLMManager' },
    { targetType: 'LLMObjectManager' },
    { targetType: 'AIObjectManager' },
    { targetType: 'GlobalLLMSettingsManager' },
    { targetType: 'AIMessageListener' }
  ];

  private deps: {
    leuteModel?: LeuteModel;
    channelManager?: ChannelManager;
    topicModel?: TopicModel;
    settings?: PropertyTreeStore;
    trustPlan?: TrustPlan;
    oneCore?: any;
    topicAnalysisModel?: any;
    storyFactory?: StoryFactory;
    settingsPlan?: any;  // Required - AI settings persistence via settings.core
    lLMManager?: LLMManager;  // Optional - platform can supply pre-initialized LLMManager with models
    coreMemoryPlan?: any;  // Optional - enables AI memory persistence when supplied
    topicDimension?: any;  // Optional - enables O(1) channel-to-topic lookups (from IndexModule)
    contactDimension?: any;  // Optional - enables O(1) contact lookups in AIManager (from IndexModule)
    semanticDimension?: any;  // Optional - enables Part 2b semantic memory injection in prompts
    eventRecordingPlan?: any;  // Optional - enables journal recording for AI events (from JournalModule)
  } = {};

  // AI Plans
  public aiPlan!: AIPlan;
  public aiAssistantPlan!: AIAssistantPlan;
  public topicAnalysisPlan!: TopicAnalysisPlan;
  public llmConfigPlan!: LLMConfigPlan;
  public proposalsPlan!: ProposalsPlan;
  public keywordDetailPlan!: KeywordDetailPlan;
  public wordCloudSettingsPlan!: WordCloudSettingsPlan;
  public cryptoPlan!: CryptoPlan;
  public auditPlan!: AuditPlan;
  public subjectsPlan!: SubjectsPlan;

  // AI Models and Services
  public llmManager!: LLMManager;
  public llmObjectManager!: LLMObjectManager;
  public aiObjectManager!: AIObjectManager;
  public globalLLMSettingsManager!: GlobalLLMSettingsManager;
  public aiMessageListener: AIMessageListener | null = null;

  // Cube storage and plan
  public cubeStorage: any = null;
  public cubePlan: CubePlan | null = null;

  // Tool executor for unified AI tool access
  public toolExecutor: AIToolExecutor | null = null;

  // Platform-specific AIPlan dependencies (set by platform code before initTopicAnalysis)
  private aiPlanPlatformDeps: {
    getApiKey?: (provider: string) => Promise<string | null>;
    setApiKeyFn?: (provider: string, apiKey: string) => Promise<void>;
    localModelProvider?: { listTextGenModels(): Promise<any[]>; getTextGenStatus(): Promise<{ modelId: string | null }> };
    progressEmitter?: (step: number, total: number, message: string, name?: string) => void;
    contextProvider?: { getDeviceName(): Promise<string>; getLocale(): string };
  } = {};

  /**
   * Constructor - inject platform-specific dependencies
   * @param llmPlatform - Platform-specific LLM event emitter (Electron, Browser, etc.)
   * @param llmConfigAdapter - Platform-specific LLM configuration (validator, encryption)
   */
  constructor(
    private llmPlatform: LLMPlatform,
    private llmConfigAdapter: LLMConfigAdapter
  ) {}

  /**
   * Set platform-specific dependencies for AIPlan.
   * Call this before initTopicAnalysis() from platform code (lama.cube, lama.headless).
   */
  setAIPlanPlatformDeps(deps: typeof AIModule.prototype.aiPlanPlatformDeps): void {
    this.aiPlanPlatformDeps = deps;
  }

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('AIModule missing required dependencies');
    }

    console.log('[AIModule] Initializing AI module...');

    const { leuteModel, channelManager, topicModel, settings, trustPlan, oneCore } = this.deps;

    // LLM management - use supplied LLMManager if available
    // Otherwise create a new one
    if (this.deps.lLMManager) {
      console.log('[AIModule] Using pre-supplied LLMManager');
      this.llmManager = this.deps.lLMManager;
    } else {
      console.log('[AIModule] Creating new LLMManager');
      this.llmManager = new LLMManager(this.llmPlatform);
    }

    // Set channelManager on llmManager for LLM storage access (legacy fallback)
    this.llmManager.channelManager = channelManager;

    // Set leuteModel for storage lookups (legacy fallback - deprecated)
    this.llmManager.setLeuteModel(leuteModel);

    // Create GlobalLLMSettingsManager for multi-server config
    // Use getInstanceOwnerIdHash() directly instead of loading from storage via leuteModel.myMainIdentity()
    // This prevents FileNotFoundError on fresh installs where Person was just created
    const ownerId = getInstanceOwnerIdHash();
    if (!ownerId) {
      throw new Error('[AIModule] getInstanceOwnerIdHash() returned undefined - ONE.core instance not initialized');
    }
    this.globalLLMSettingsManager = new GlobalLLMSettingsManager(
      {
        storeVersionedObject,
        getObjectByIdHash,
        calculateIdHashOfObj
      },
      ownerId
    );

    // Wire GlobalLLMSettingsManager to LLMManager for multi-server discovery
    this.llmManager.setGlobalSettingsManager(this.globalLLMSettingsManager);

    // Discover Ollama and local models in parallel (independent I/O)
    console.log('[AIModule] Discovering models (Ollama + local in parallel)...');

    const ollamaDiscovery = (async () => {
      try {
        let discovered = false;
        if (this.llmManager.discoverFromAllOllamaServers) {
          try {
            await this.llmManager.discoverFromAllOllamaServers();
            discovered = true;
          } catch (multiServerError) {
            console.log('[AIModule] Multi-server discovery failed, falling back to localhost');
          }
        }
        if (!discovered && this.llmManager.discoverOllamaModels) {
          await this.llmManager.discoverOllamaModels();
        }
        console.log('[AIModule] Ollama models discovered');
      } catch (error) {
        console.warn('[AIModule] Ollama discovery failed (non-fatal):', error);
      }
    })();

    const localDiscovery = (async () => {
      if (!this.llmPlatform.getInstalledTextGenModels) return;
      try {
        const installedModels = await this.llmPlatform.getInstalledTextGenModels();
        if (installedModels.length > 0) {
          await this.llmManager.discoverLocalModels(installedModels);
          console.log(`[AIModule] Registered ${installedModels.length} local models`);
        }
      } catch (error) {
        console.warn('[AIModule] Local model discovery failed (non-fatal):', error);
      }
    })();

    await Promise.all([ollamaDiscovery, localDiscovery]);

    // Capture 'this' for closures
    const that = this;

    // LLMObjectManager - platform-agnostic LLM object management using ONE.core abstractions
    this.llmObjectManager = new LLMObjectManager(
      {
        storeVersionedObject,
        createAccess: async (accessRequests: any[]) => {
          // Wrap createAccess to match expected void return type
          await createAccess(accessRequests);
        },
        queryAllLLMObjects: async function* () {
          // Query all LLM objects from storage using reverse map
          console.log('[AIModule/queryAllLLMObjects] Querying LLM objects...');
          const myId = await leuteModel!.myMainIdentity();

          const llmEntries = await getAllEntries(myId, 'LLM' as any);
          console.log(`[AIModule/queryAllLLMObjects] Found ${llmEntries.length} LLM entries`);

          // Batch-load all objects in parallel instead of sequential N+1
          const objects = await Promise.all(
            llmEntries.map(entry => {
              const objectHash = (entry as any).obj || (entry as any).hash || entry;
              return getObject(objectHash).catch(() => null);
            })
          );

          for (const llmObject of objects) {
            if (llmObject && llmObject.$type$ === 'LLM') {
              yield llmObject;
            }
          }
          console.log(`[AIModule/queryAllLLMObjects] Query complete`);
        },
        getOwnerId: async () => {
          return await leuteModel!.myMainIdentity();
        }
      }
      // No federation group for browser (optional parameter)
    );

    // NOTE: LLMObjectManager.initialize() is called in loadData() AFTER login returns
    // This ensures we don't try to load data before the storage folder is known
    console.log('[AIModule] LLMObjectManager created (data loading deferred to loadData())');

    // AIObjectManager - platform-agnostic AI object management
    this.aiObjectManager = new AIObjectManager(
      {
        storeVersionedObject,
        createAccess: async (accessRequests: any[]) => {
          // Wrap createAccess to match expected void return type
          await createAccess(accessRequests);
        },
        getOwnerId: async () => {
          return await leuteModel!.myMainIdentity();
        }
      }
    );

    // LAMA Plans (AI-related)
    this.aiPlan = new AIPlan(oneCore!);

    // AI Assistant Plan with all dependencies ready
    // Uses SettingsPlan from settings.core for persistent AI settings
    this.aiAssistantPlan = new AIAssistantPlan({
      oneCore: oneCore!,
      channelManager: channelManager!,
      topicModel: topicModel!,
      leuteModel: leuteModel!,
      llmManager: this.llmManager,
      platform: this.llmPlatform,
      stateManager: undefined, // Optional - not used in browser
      llmObjectManager: this.llmObjectManager, // Platform-agnostic LLM object manager
      contextEnrichmentService: undefined, // Optional - not used in browser
      topicAnalysisModel: this.deps.topicAnalysisModel, // From AnalysisModule via demand/supply
      settingsPlan: this.deps.settingsPlan, // AI settings via settings.core SettingsPlan
      localModelLookup: this.llmPlatform.lookupLocalModel?.bind(this.llmPlatform),
      memoryPlan: this.deps.coreMemoryPlan, // From MemoryModule - enables AI memory persistence
      assemblyManager: this.deps.eventRecordingPlan, // From JournalModule - creates chat/AI assemblies
      storageDeps: {
        storeVersionedObject,
        storeUnversionedObject,
        getIdObject,
        getObjectByIdHash,
        getObject,
        createPersonWithDefaultKeys,
        channelManager: channelManager!,    // Required: for querying LLM objects
        trustPlan: trustPlan!,             // For assigning 'high' trust to AI contacts
        journalPlan: this.deps.eventRecordingPlan  // From JournalModule - records AI contact creation
      }
    });

    // Create LLMConfigPlan with settings for secure API key storage
    // Settings uses ONE.core's master key encryption automatically
    // Pass registry and globalSettingsManager for multi-transport discovery
    this.llmConfigPlan = new LLMConfigPlan(
      oneCore!,
      this.aiAssistantPlan,
      this.llmManager,
      settings!, // ONE.core SettingsModel (encrypted storage)
      this.llmConfigAdapter.ollamaValidator,
      this.llmManager.getRegistry(), // LLM registry for in-memory model tracking
      this.globalLLMSettingsManager   // Global settings for default model
    );

    // Set llmConfigPlan on aiAssistantPlan for settings persistence
    (this.aiAssistantPlan as any).llmConfigPlan = this.llmConfigPlan;

    // Inject topicAnalysisModel into AIAssistantPlan (propagates to children)
    this.aiAssistantPlan.setTopicAnalysisModel(this.deps.topicAnalysisModel);

    // Inject TopicDimension for O(1) topic lookups by name (from IndexModule)
    // Replaces queryByOriginalName() and topics.all() in AITopicManager
    if (this.deps.topicDimension) {
      this.aiAssistantPlan.setTopicDimension(this.deps.topicDimension);
      console.log('[AIModule] TopicDimension wired to AIAssistantPlan');
    }

    // Inject ContactDimension for O(1) contact lookups (from IndexModule)
    // Replaces leuteModel.others().find() in AIManager
    if (this.deps.contactDimension) {
      this.aiAssistantPlan.setContactDimension(this.deps.contactDimension);
      console.log('[AIModule] ContactDimension wired to AIAssistantPlan');
    }

    // Inject SemanticDimension for embedding-based memory retrieval (Part 2b)
    if (this.deps.semanticDimension) {
      this.aiAssistantPlan.setSemanticDimension(this.deps.semanticDimension);
      console.log('[AIModule] SemanticDimension wired to AIAssistantPlan for Part 2b memories');
    }

    // Wire up StoryFactory for AI contact creation tracking in journal
    // NOTE: AIAssistantPlan.init() is called in loadData() AFTER login returns
    // This ensures we don't try to load AI/LLM data before storage folder is known
    const { storyFactory } = this.deps;
    if (!storyFactory) {
      throw new Error('AIModule requires StoryFactory from ModuleRegistry');
    }
    await this.aiAssistantPlan.setStoryFactory(storyFactory);
    console.log('[AIModule] StoryFactory wired (AIAssistantPlan.init() deferred to loadData())');

    // CRITICAL: Set aiAssistantModel on oneCore so LLMConfigPlan can access it dynamically
    // LLMConfigPlan accesses it via this.nodeOneCore.aiAssistantModel
    console.log('[AIModule] Setting aiAssistantModel on oneCore for dynamic access');
    (oneCore as any).aiAssistantModel = this.aiAssistantPlan;

    // topicAnalysisPlan, proposalsPlan will be created after topicAnalysisModel is ready
    // Note: These plans have optional dependencies that will be set later via initTopicAnalysis
    this.keywordDetailPlan = new KeywordDetailPlan(oneCore!, undefined, undefined, undefined);
    this.wordCloudSettingsPlan = new WordCloudSettingsPlan(oneCore!, undefined, undefined);
    this.cryptoPlan = new CryptoPlan(oneCore!);
    this.auditPlan = new AuditPlan(undefined, undefined, undefined);

    // Subjects plan for managing memory/topics/keywords (uses TopicAnalysisModel)
    this.subjectsPlan = new SubjectsPlan();

    // Initialize AIToolExecutor for plan: tool access
    // MCP tools are routed through PlanRegistry dynamically (no direct MCPManager dependency)
    // This enables Gemma and other local models to call plan methods
    this.initToolExecutor({});

    // CRITICAL: Establish trust for AI participants when topics are received
    // This mirrors what trustPairingKeys does for human peers after pairing
    // Without this, remote peers cannot verify AI signatures on messages
    this.setupAITrustListener();

    console.log('[AIModule] Initialized (call loadData() after login to load AI/LLM data)');
  }

  /**
   * Load AI/LLM data from storage - MUST be called AFTER login completes
   * This is separated from init() because data loading requires the storage folder
   * to be known, which only happens after login determines the user's folder.
   *
   * Call this from module-registry-init.ts AFTER initAll() returns to browser.
   */
  async loadData(): Promise<void> {
    console.log('[AIModule] loadData() - Loading AI/LLM data from storage...');

    // 1. Load LLM objects from storage (populates personId ↔ modelId cache)
    try {
      await this.llmObjectManager.initialize();
      console.log('[AIModule] LLMObjectManager data loaded');
    } catch (error) {
      console.error('[AIModule] Failed to load LLM objects:', error);
      // Continue - AI can still work without cached LLM data
    }

    // 2. Initialize AIAssistantPlan (loads existing AI Persons, creates default chats)
    try {
      console.log('[AIModule] Initializing AIAssistantPlan...');
      await this.aiAssistantPlan.init();
      console.log('[AIModule] AIAssistantPlan initialized');
    } catch (error) {
      console.error('[AIModule] Failed to initialize AIAssistantPlan:', error);
      // This is more critical - rethrow
      throw error;
    }

    console.log('[AIModule] loadData() complete');

    // Background: backfill embeddings for subjects that don't have them
    this.backfillSubjectEmbeddings().catch(error => {
      console.warn('[AIModule] Background embedding backfill error:', error);
    });
  }

  /**
   * Set up listener to establish trust for AI participants in received topics
   * When a topic with AI participants is received via CHUM, the receiver needs
   * to create local TrustKeysCertificates for those AIs - same as human pairing
   */
  private setupAITrustListener(): void {
    const { topicModel, leuteModel, trustPlan } = this.deps;
    if (!topicModel || !leuteModel || !trustPlan) {
      console.warn('[AIModule] Cannot setup AI trust listener - missing deps');
      return;
    }

    topicModel.onTopicReady.listen(async (topic, _idHash) => {
      try {
        // Check if topic has AI participants
        if (!topic.aiParticipants || topic.aiParticipants.size === 0) {
          return;
        }

        console.log(`[AIModule] Topic ${topic.displayName || topic.originalName} has ${topic.aiParticipants.size} AI participant(s)`);

        for (const [aiPersonId, _settings] of topic.aiParticipants) {
          await this.ensureAITrust(aiPersonId);
        }
      } catch (error) {
        console.warn('[AIModule] Error establishing AI trust:', error);
      }
    });

    console.log('[AIModule] AI trust listener set up');
  }

  /**
   * Ensure we have trust established for an AI Person
   * Creates TrustKeysCertificate if we don't have one yet
   * This mirrors trustPairingKeys for human peers
   */
  private async ensureAITrust(aiPersonId: string): Promise<void> {
    const { leuteModel, trustPlan } = this.deps;
    if (!leuteModel?.trust || !trustPlan) {
      return;
    }

    try {
      // Check if we already have a TrustKeysCertificate for this AI
      const someone = await leuteModel.getSomeone(aiPersonId as any);
      if (!someone) {
        console.log(`[AIModule] AI ${aiPersonId.substring(0, 8)} not found locally yet - waiting for CHUM`);
        return;
      }

      const mainProfile = await someone.mainProfile();
      if (!mainProfile?.loadedVersion) {
        console.log(`[AIModule] AI ${aiPersonId.substring(0, 8)} has no profile yet - waiting for CHUM`);
        return;
      }

      // Check if we already have trust
      const existingCerts = await leuteModel.trust.getCertificatesOfType(
        mainProfile.loadedVersion,
        'TrustKeysCertificate' as any
      );

      if (existingCerts.length > 0) {
        console.log(`[AIModule] Already have TrustKeysCertificate for AI ${aiPersonId.substring(0, 8)}`);
        return;
      }

      // Create TrustKeysCertificate for the AI
      console.log(`[AIModule] Creating TrustKeysCertificate for AI ${aiPersonId.substring(0, 8)}...`);
      await leuteModel.trust.certify('TrustKeysCertificate', {
        profile: mainProfile.loadedVersion
      });

      // Refresh trust caches
      await leuteModel.trust.refreshCaches();

      console.log(`[AIModule] ✅ Trust established for AI ${aiPersonId.substring(0, 8)}`);
    } catch (error) {
      console.warn(`[AIModule] Failed to establish trust for AI ${aiPersonId.substring(0, 8)}:`, error);
    }
  }

  /**
   * Post-initialization step to create analysis-dependent plans
   * Called after module initialization completes
   */
  async initTopicAnalysis(cubeStorage?: any): Promise<void> {
    const { topicModel, oneCore, topicAnalysisModel } = this.deps;

    console.log('[AIModule] Creating analysis-dependent plans...');

    // Store cubeStorage for external access
    this.cubeStorage = cubeStorage;

    // Create CubePlan if cubeStorage is provided
    if (cubeStorage) {
      this.cubePlan = new CubePlan({ cubeStorage, oneCore: oneCore! });
      console.log('[AIModule] CubePlan created');
    }

    // Wire up SubjectsPlan with TopicAnalysisModel (injected by ModuleRegistry)
    this.subjectsPlan.setModel(topicAnalysisModel);

    // Create TopicAnalysisPlan now that topicAnalysisModel is ready
    this.topicAnalysisPlan = new TopicAnalysisPlan(
      topicAnalysisModel,
      topicModel!,
      this.llmManager,
      oneCore!, // nodeOneCore
      cubeStorage
    );

    // Create ProposalsPlan with all dependencies
    const proposalEngine = new ProposalEngine(topicAnalysisModel);
    const proposalRanker = new ProposalRanker();
    const proposalCache = new ProposalCache();
    this.proposalsPlan = new ProposalsPlan(
      oneCore!, // nodeOneCore
      topicAnalysisModel,
      proposalEngine,
      proposalRanker,
      proposalCache
    );
    console.log('[AIModule] ProposalsPlan initialized');

    // Initialize AIPlan with all dependencies (core + platform-specific)
    console.log('[AIModule] Initializing AIPlan with dependencies...');
    this.aiPlan.setModels(
      this.llmManager,
      this.aiAssistantPlan,
      topicModel!,
      oneCore!, // nodeOneCore
      undefined, // stateManager (not used in browser)
      {
        settingsPlan: this.deps.settingsPlan,
        ...this.aiPlanPlatformDeps
      }
    );
    console.log('[AIModule] AIPlan initialized');
  }

  /**
   * Start the AI message listener after login
   * Called after all initialization is complete
   */
  async startMessageListener(ownerId: string): Promise<void> {
    // Guard: prevent duplicate listener registration
    if (this.aiMessageListener) {
      console.log('[AIModule] AIMessageListener already started, skipping');
      return;
    }

    const { channelManager, topicModel } = this.deps;

    console.log('[AIModule] Creating and starting AIMessageListener...');
    this.aiMessageListener = new AIMessageListener({
      channelManager: channelManager!,
      topicModel: topicModel!,
      aiPlan: this.aiAssistantPlan,
      ownerId: ownerId as SHA256IdHash<Person>
    });
    await this.aiMessageListener.start();
    console.log('[AIModule] AIMessageListener started');

    // CRITICAL: Scan existing conversations AFTER ChannelManager is fully loaded
    // This registers all AI topics so the message listener knows which topics have AI
    // Without this, isAITopic() returns false and AI doesn't respond
    console.log('[AIModule] Scanning existing conversations for AI topics...');
    const registeredCount = await this.aiAssistantPlan.scanExistingConversations();
    console.log(`[AIModule] Registered ${registeredCount} AI topics from existing conversations`);
  }

  /**
   * Initialize the AI tool executor for unified tool access
   *
   * Creates a simple planRouter adapter for internal AI calls that uses
   * the global planRegistry singleton. This bypasses PolicyEngine for
   * internal calls which is acceptable since internal calls are already
   * allowed by default policy (supply:internal:all at priority 990).
   *
   * MCP tools are routed through PlanRegistry dynamically — AIToolExecutor
   * calls planRegistry.callPlanMethod('mcp', 'executeTool', ...) when
   * executing mcp: prefixed tools.
   *
   * @param deps - Tool executor dependencies (planRouter, etc.)
   */
  initToolExecutor(deps: AIToolExecutorDeps): void {
    console.log('[AIModule] Initializing AIToolExecutor...');

    // Create a simple planRouter adapter for internal AI calls
    // This bypasses PolicyEngine since internal calls are allowed by default
    const internalPlanRouter = {
      call: async (_context: any, plan: string, method: string, params: any) => {
        try {
          const result = await planRegistry.callPlanMethod(plan, method, params);
          return { success: true, data: result };
        } catch (error: any) {
          return { success: false, error: error.message || String(error) };
        }
      }
    };

    // Merge with provided deps, adding planRouter if not already provided
    const fullDeps: AIToolExecutorDeps = {
      planRouter: deps.planRouter || internalPlanRouter,
      policyEngine: deps.policyEngine
    };

    this.toolExecutor = new AIToolExecutor(fullDeps);
    this.llmManager.setToolExecutor(this.toolExecutor);

    console.log('[AIModule] AIToolExecutor initialized with planRouter and wired to LLMManager');
  }


  /**
   * Background backfill: generate embeddings for subjects that don't have them.
   * Runs non-blocking, processes in batches of 10 to avoid overwhelming Ollama.
   */
  private async backfillSubjectEmbeddings(): Promise<void> {
    const { topicAnalysisModel } = this.deps;
    const semanticDimension = this.deps.semanticDimension;

    if (!topicAnalysisModel || !semanticDimension) {
      return;
    }

    if (!semanticDimension.hasEmbeddingProvider?.()) {
      console.log('[AIModule] No embedding provider - skipping backfill');
      return;
    }

    try {
      const allTopics = await topicAnalysisModel.getAllTopics?.();
      if (!allTopics || allTopics.length === 0) return;

      let backfilled = 0;
      const BATCH_SIZE = 10;

      for (const topicId of allTopics) {
        const subjects = await topicAnalysisModel.getSubjects(topicId);
        if (!subjects) continue;

        for (const subject of subjects) {
          if (subject.embedding && subject.embedding.length > 0) continue;
          if (!subject.description && (!subject.keywords || subject.keywords.length === 0)) continue;

          // Build text for embedding
          const keywords = await this.resolveKeywordsForBackfill(subject.keywords || []);
          const text = [subject.description || '', ...keywords].filter(Boolean).join(' ');
          if (!text.trim()) continue;

          try {
            const embedding = await semanticDimension.generateEmbedding(text);
            await semanticDimension.indexEmbedding(
              subject.idHash as any,
              embedding,
              text
            );
            backfilled++;

            // Pause between batches
            if (backfilled % BATCH_SIZE === 0) {
              await new Promise(resolve => setTimeout(resolve, 100));
            }
          } catch (e) {
            console.warn(`[AIModule] Backfill failed for subject ${subject.idHash?.substring(0, 16)}:`, e);
          }
        }
      }

      if (backfilled > 0) {
        console.log(`[AIModule] Backfilled embeddings for ${backfilled} subjects`);
      }
    } catch (error) {
      console.warn('[AIModule] Subject embedding backfill failed:', error);
    }
  }

  private async resolveKeywordsForBackfill(keywordIds: any[]): Promise<string[]> {
    if (!keywordIds.length) return [];
    const results = await Promise.all(
      keywordIds.map(async (kid: any) => {
        try {
          const result = await getObjectByIdHash(kid as any);
          return (result?.obj as any)?.term || null;
        } catch { return null; }
      })
    );
    return results.filter((t): t is string => t !== null);
  }

  async shutdown(): Promise<void> {
    console.log('[AIModule] Shutting down...');

    // Stop the message listener
    try {
      await this.aiMessageListener?.stop?.();
    } catch (error) {
      console.error('[AIModule] Shutdown error (AIMessageListener):', error);
    }

    console.log('[AIModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;

    // Propagate TopicAnalysisModel update to all plans (for re-login scenarios)
    if (targetType === 'TopicAnalysisModel' && instance) {
      this.aiAssistantPlan?.setTopicAnalysisModel(instance);
      this.topicAnalysisPlan?.setModels(instance, this.deps.topicModel!, this.llmManager, this.deps.oneCore, this.cubeStorage);
      this.subjectsPlan?.setModel(instance);
      this.proposalsPlan?.setTopicAnalysisModel(instance);
    }

    // Propagate late-arriving SemanticDimension to AIAssistantPlan (for async initialization)
    if (targetType === 'SemanticDimension' && instance) {
      this.aiAssistantPlan?.setSemanticDimension(instance);
    }
  }

  emitSupplies(registry: any): void {
    registry.supply('AIPlan', this.aiPlan);
    registry.supply('AIAssistantPlan', this.aiAssistantPlan);
    registry.supply('TopicAnalysisPlan', this.topicAnalysisPlan);
    registry.supply('LLMConfigPlan', this.llmConfigPlan);
    registry.supply('ProposalsPlan', this.proposalsPlan);
    registry.supply('KeywordDetailPlan', this.keywordDetailPlan);
    registry.supply('WordCloudSettingsPlan', this.wordCloudSettingsPlan);
    registry.supply('CryptoPlan', this.cryptoPlan);
    registry.supply('AuditPlan', this.auditPlan);
    registry.supply('SubjectsPlan', this.subjectsPlan);
    registry.supply('LLMManager', this.llmManager);
    registry.supply('LLMObjectManager', this.llmObjectManager);
    registry.supply('AIObjectManager', this.aiObjectManager);
    registry.supply('GlobalLLMSettingsManager', this.globalLLMSettingsManager);
    registry.supply('AIMessageListener', this.aiMessageListener);

    // Self-register plans with PlanRegistry
    planRegistry.register('aiAssistant', this.aiAssistantPlan, { description: 'AI assistant operations', version: '1.0.0' });
    planRegistry.register('ai', this.aiPlan, { description: 'AI operations', version: '1.0.0' });
    planRegistry.register('topicAnalysis', this.topicAnalysisPlan, { description: 'Topic analysis and keyword extraction', version: '1.0.0' });
    planRegistry.register('llmConfig', this.llmConfigPlan, { description: 'LLM configuration and model management', version: '1.0.0' });
    planRegistry.register('proposals', this.proposalsPlan, { description: 'Context-aware content proposals', version: '1.0.0' });
    planRegistry.register('keywordDetail', this.keywordDetailPlan, { description: 'Keyword detail management', version: '1.0.0' });
    planRegistry.register('wordCloudSettings', this.wordCloudSettingsPlan, { description: 'Word cloud display settings', version: '1.0.0' });
    planRegistry.register('crypto', this.cryptoPlan, { description: 'Cryptographic key and certificate operations', version: '1.0.0' });
    planRegistry.register('audit', this.auditPlan, { description: 'Audit trail and attestation operations', version: '1.0.0' });
    planRegistry.register('subjects', this.subjectsPlan, { description: 'Subject/topic management', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.leuteModel &&
      this.deps.channelManager &&
      this.deps.topicModel &&
      this.deps.settings &&
      this.deps.trustPlan &&
      this.deps.oneCore &&
      this.deps.topicAnalysisModel &&
      this.deps.storyFactory &&
      this.deps.settingsPlan
    );
  }
}
