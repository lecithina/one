// packages/lama.core/modules/MemoryModule.ts
import type { Module } from '@refinio/api';
import { planRegistry } from '@refinio/api/registry';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type TopicAnalysisModel from '@refinio/lama.core/one-ai/models/TopicAnalysisModel.js';
import type { SubjectsPlan } from '@refinio/lama.core/plans/SubjectsPlan.js';
import type { StoryFactory } from '@refinio/api/plan-system';

// ONE.core storage imports
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';

// Subject creation with embeddings
import { createOrUpdateSubject } from '../one-ai/models/Subject.js';

// Memory.core imports
import { MemoryPlan as CoreMemoryPlan, ChatMemoryPlan, ChatMemoryService, MemoryExportPlan, MemoryImportPlan, SessionMemoryPlan, MemoryAutoExportPlan } from '@refinio/memory.core';
import type { FileSystemOps, MemoryAutoExportDependencies } from '@refinio/memory.core/plans/MemoryAutoExportPlan';

// Class-based MemoryPlan implementation
import { MemoryPlanImpl } from '../plans/MemoryPlanImpl.js';

// Embedding provider for knowledge graph
import { createOllamaEmbeddingProvider } from '../services/ollama-embedding-provider.js';

/**
 * MemoryModule - Memory management functionality
 *
 * Provides:
 * - memoryPlan: Implements ui.core's MemoryPlan interface for UI consumption
 * - ChatMemoryPlan for chat-scoped memory
 * - ChatMemoryService for extraction and association
 */
export class MemoryModule implements Module {
  readonly name = 'MemoryModule';

  static demands = [
    { targetType: 'ChannelManager', required: true },
    { targetType: 'TopicAnalysisModel', required: true },
    { targetType: 'SubjectsPlan', required: true },
    { targetType: 'OneCore', required: true },
    { targetType: 'LeuteModel', required: false },
    { targetType: 'AuditService', required: false },
    { targetType: 'StoryFactory', required: false },
    { targetType: 'SemanticDimension', required: false },
    { targetType: 'FileSystemOps', required: false },  // For auto-export
    { targetType: 'ExportDirectories', required: false },  // Directories for auto-export (fallback)
    { targetType: 'SettingsPlan', required: false }  // For reading memory settings
  ];

  static supplies = [
    { targetType: 'MemoryPlan' },
    { targetType: 'CoreMemoryPlan' },  // For AI memory persistence
    { targetType: 'ChatMemoryPlan' },
    { targetType: 'ChatMemoryService' },
    { targetType: 'SessionMemoryPlan' }  // Claude-mem-style session memory
  ];

  private deps: {
    channelManager?: ChannelManager;
    topicAnalysisModel?: TopicAnalysisModel;
    subjectsPlan?: SubjectsPlan;
    oneCore?: any;
    leuteModel?: any;
    auditService?: any;
    storyFactory?: StoryFactory;
    semanticDimension?: any;
    fileSystemOps?: FileSystemOps;
    exportDirectories?: string[];
    settingsPlan?: any;  // SettingsPlan for reading memory settings
  } = {};

  // Memory plans and services
  // NOTE: memoryPlan is a class instance implementing ui.core's MemoryPlan interface
  public memoryPlan!: MemoryPlanImpl;
  private coreMemoryPlan!: CoreMemoryPlan;
  public chatMemoryPlan!: ChatMemoryPlan;
  public chatMemoryService!: ChatMemoryService;
  public sessionMemoryPlan!: SessionMemoryPlan;  // Claude-mem-style session memory
  private memoryExportPlan?: MemoryExportPlan;
  private memoryImportPlan?: MemoryImportPlan;
  private memoryAutoExportPlan?: MemoryAutoExportPlan;

  async init(): Promise<void> {
    if (!this.hasRequiredDeps()) {
      throw new Error('MemoryModule missing required dependencies');
    }

    console.log('[MemoryModule] Initializing memory module...');

    const { channelManager, topicAnalysisModel, subjectsPlan, oneCore } = this.deps;

    // Create ChatMemoryService with all dependencies
    this.chatMemoryService = new ChatMemoryService({
      nodeOneCore: oneCore,
      topicAnalyzer: topicAnalysisModel,
      memoryPlan: undefined, // Will be set after CoreMemoryPlan is created
      storeVersionedObject,
      getObjectByIdHash
    });

    // Create core MemoryPlan with dependencies
    this.coreMemoryPlan = new CoreMemoryPlan({
      storeVersionedObject,
      getObjectByIdHash,
      getInstanceOwner: async () => {
        // Get instance owner from oneCore
        const { getInstanceOwnerIdHash } = await import('@refinio/one.core-exp/lib/instance.js');
        return getInstanceOwnerIdHash();
      },
      subjectsPlan: {
        addMemoryToSubject: subjectsPlan!.addMemoryToSubject.bind(subjectsPlan)
      },
      // Check if auto-export is enabled for a specific topic (respects per-topic overrides)
      isAutoExportEnabled: async (topicId?: string) => {
        if (!this.deps.settingsPlan) return true; // Default to enabled if no settings
        try {
          const result = await this.deps.settingsPlan.getSection({ moduleId: 'memoryExport' });
          const settings = result?.values || {};
          const globalAutoExport = settings.autoExport ?? true;
          const topicOverrides = settings.topicOverrides || {};

          // If topicId provided and has override, use it
          if (topicId && topicId in topicOverrides) {
            return topicOverrides[topicId];
          }
          // Otherwise use global setting
          return globalAutoExport;
        } catch (error) {
          console.warn('[MemoryModule] Failed to check auto-export settings:', error);
          return true; // Default to enabled on error
        }
      }
    });

    // Wire StoryFactory for journal entries on memory creation
    if (this.deps.storyFactory) {
      await this.coreMemoryPlan.setStoryFactory(this.deps.storyFactory);
    }

    // Wire SemanticDimension for embedding generation
    if (this.deps.semanticDimension) {
      this.coreMemoryPlan.setEmbeddingDependencies({
        meaningDimension: this.deps.semanticDimension,  // Use 'meaningDimension' key for backward compatibility
        embeddingModel: 'nomic-embed-text-v1.5'
      });
      console.log('[MemoryModule] SemanticDimension wired for Memory embeddings');
    }

    // Wire up ChatMemoryService with a Subject-based adapter
    // ChatMemoryService expects: listSubjects(), getSubject(), createSubject(), updateSubject()
    // These are Subject operations, not Memory operations
    const subjectAdapter = this.createSubjectAdapter(subjectsPlan!, topicAnalysisModel!);
    (this.chatMemoryService as any).deps.memoryPlan = subjectAdapter;

    // Create ChatMemoryPlan with ChatMemoryService
    this.chatMemoryPlan = new ChatMemoryPlan({
      chatMemoryService: this.chatMemoryService
    });

    // Create export/import plans if optional dependencies are available
    if (this.deps.leuteModel && this.deps.auditService) {
      this.memoryExportPlan = new MemoryExportPlan({
        implode: async (hash) => {
          const { implode } = await import('@refinio/one.core-exp/lib/microdata-imploder.js');
          return implode(hash);
        },
        leuteModel: this.deps.leuteModel,
        auditService: this.deps.auditService,
        createCryptoApi: async (owner) => {
          const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core-exp/lib/keychain/keychain.js');
          return createCryptoApiFromDefaultKeys(owner);
        }
      });

      this.memoryImportPlan = new MemoryImportPlan({
        explode: async (html, expectedType) => {
          const { explode } = await import('@refinio/one.core-exp/lib/microdata-exploder.js');
          return explode(html, expectedType as any);
        },
        storeVersionedObject,
        trustedKeysManager: this.deps.leuteModel.trustedKeysManager,
        auditService: this.deps.auditService,
        leuteModel: this.deps.leuteModel,
        onUnknownSigner: async () => false // Reject unknown signers by default
      });

      // Create auto-export plan based on settings
      await this.setupAutoExport();
    }

    // Create class-based memoryPlan instance
    // This implements ui.core's MemoryPlan interface as a proper class
    this.memoryPlan = new MemoryPlanImpl(topicAnalysisModel!, this.chatMemoryService);

    // Wire embedding provider for knowledge graph
    const embeddingProvider = createOllamaEmbeddingProvider();
    this.memoryPlan.setEmbeddingProvider(embeddingProvider);

    // Create SessionMemoryPlan (Claude-mem-style session memory)
    this.sessionMemoryPlan = new SessionMemoryPlan({
      topicAnalysisModel: topicAnalysisModel!,
      semanticDimension: this.deps.semanticDimension,
      getObjectByIdHash
    });

    // Wire StoryFactory for SessionMemoryPlan
    if (this.deps.storyFactory) {
      await this.sessionMemoryPlan.setStoryFactory(this.deps.storyFactory);
    }

    console.log('[MemoryModule] Initialized with embedding support');
  }

  /**
   * Setup auto-export based on memory settings.
   * Reads from SettingsPlan if available, falls back to supplied export directories.
   */
  private async setupAutoExport(): Promise<void> {
    if (!this.deps.fileSystemOps || !this.memoryExportPlan) {
      console.log('[MemoryModule] Auto-export not available (missing fileSystemOps or memoryExportPlan)');
      return;
    }

    // Read memory settings from SettingsPlan
    let autoExportEnabled = true;
    let customExportDirectory = '';
    let exportToCloud = true;

    if (this.deps.settingsPlan) {
      try {
        const memorySettings = await this.deps.settingsPlan.getSection({ moduleId: 'memory' });
        if (memorySettings?.values) {
          autoExportEnabled = memorySettings.values.autoExportEnabled ?? true;
          customExportDirectory = memorySettings.values.exportDirectory || '';
          exportToCloud = memorySettings.values.exportToCloud ?? true;
        }
        console.log('[MemoryModule] Memory settings loaded:', { autoExportEnabled, customExportDirectory, exportToCloud });
      } catch (error) {
        console.warn('[MemoryModule] Could not load memory settings, using defaults:', error);
      }
    }

    // Check if auto-export is enabled
    if (!autoExportEnabled) {
      console.log('[MemoryModule] Auto-export disabled by settings');
      return;
    }

    // Build export directories list - platforms must supply directories
    const exportDirectories: string[] = [];

    // Primary directory: custom setting or platform-supplied
    if (customExportDirectory) {
      exportDirectories.push(customExportDirectory);
    } else if (this.deps.exportDirectories && this.deps.exportDirectories.length > 0) {
      // Use platform-supplied directories
      exportDirectories.push(...this.deps.exportDirectories);
    }

    if (exportDirectories.length === 0) {
      console.log('[MemoryModule] No export directories configured - platform must supply ExportDirectories');
      return;
    }

    const { getInstanceOwnerIdHash } = await import('@refinio/one.core-exp/lib/instance.js');

    this.memoryAutoExportPlan = new MemoryAutoExportPlan({
      memoryExportPlan: this.memoryExportPlan,
      fs: this.deps.fileSystemOps,
      exportDirectories,
      getMemory: async (hash) => {
        const result = await getObjectByIdHash(hash as any);
        return result?.obj as any;
      },
      getMyPersonId: async () => getInstanceOwnerIdHash(),
      profileLookup: this.deps.leuteModel ? {
        getDisplayName: async (personId: string) => {
          try {
            const someone = await this.deps.leuteModel.getSomeone?.(personId);
            return someone?.mainProfile?.personDescriptor?.displayName;
          } catch {
            return undefined;
          }
        }
      } : undefined
    });

    // Wire auto-export into coreMemoryPlan
    (this.coreMemoryPlan as any).deps.autoExportPlan = this.memoryAutoExportPlan;
    console.log(`[MemoryModule] Auto-export enabled for ${exportDirectories.length} directories:`, exportDirectories);
  }

  async shutdown(): Promise<void> {
    console.log('[MemoryModule] Shutting down...');
    // No cleanup needed - memory plans are stateless
    console.log('[MemoryModule] Shutdown complete');
  }

  setDependency(targetType: string, instance: any): void {
    const key = targetType.charAt(0).toLowerCase() + targetType.slice(1);
    this.deps[key as keyof typeof this.deps] = instance;
  }

  emitSupplies(registry: any): void {
    registry.supply('MemoryPlan', this.memoryPlan);
    registry.supply('CoreMemoryPlan', this.coreMemoryPlan);  // For AI memory persistence
    registry.supply('ChatMemoryPlan', this.chatMemoryPlan);
    registry.supply('ChatMemoryService', this.chatMemoryService);
    registry.supply('SessionMemoryPlan', this.sessionMemoryPlan);  // Claude-mem-style session memory

    // Self-register plans with PlanRegistry
    planRegistry.register('memory', this.memoryPlan, { description: 'Memory/subject storage operations', version: '1.0.0' });
    planRegistry.register('chatMemory', this.chatMemoryPlan, { description: 'Chat memory integration', version: '1.0.0' });
    planRegistry.register('sessionMemory', this.sessionMemoryPlan, { description: 'Session memory operations', version: '1.0.0' });
  }

  private hasRequiredDeps(): boolean {
    return !!(
      this.deps.channelManager &&
      this.deps.topicAnalysisModel &&
      this.deps.subjectsPlan &&
      this.deps.oneCore
    );
  }

  /**
   * Create an adapter that provides Subject methods for ChatMemoryService
   * ChatMemoryService expects: listSubjects(), getSubject(), createSubject(), updateSubject()
   */
  private createSubjectAdapter(subjectsPlan: SubjectsPlan, topicAnalysisModel: TopicAnalysisModel) {
    return {
      async listSubjects(): Promise<string[]> {
        return await subjectsPlan.listSubjects();
      },

      async getSubject(idHash: string): Promise<any | undefined> {
        // Get subject by calculating IdHash for each and comparing
        const topics = await topicAnalysisModel.getAllTopics();
        for (const topicId of topics) {
          const subjects = await topicAnalysisModel.getSubjects(topicId);
          for (const subject of subjects) {
            const subjectIdHash = await calculateIdHashOfObj(subject);
            if (subjectIdHash === idHash) {
              return subject;
            }
          }
        }
        return undefined;
      },

      async createSubject(params: {
        id: string;
        name: string;
        description?: string;
        metadata?: Map<string, string>;
        sign?: boolean;
        theme?: string;
      }): Promise<{ idHash: string }> {
        // Extract keywords from metadata
        const keywordsStr = params.metadata?.get('keywords') || '';
        const keywords = keywordsStr.split(',').map(k => k.trim()).filter(k => k.length > 0);

        // Extract topicId from metadata (set by ChatMemoryService.storeSubjectAsMemory)
        const topicId = params.metadata?.get('extractedFrom') || 'unknown';

        // Use consolidated createOrUpdateSubject (includes embedding generation)
        const result = await createOrUpdateSubject(
          topicId,
          params.description || params.name,
          keywords
        );

        return { idHash: result.idHash };
      },

      async updateSubject(idHash: string, updates: {
        description?: string;
        metadata?: Map<string, string>;
      }): Promise<void> {
        // Get existing subject and update it
        const result = await getObjectByIdHash(idHash as any);
        if (!result) {
          throw new Error(`Subject not found: ${idHash}`);
        }

        const subject = result.obj as any;
        if (updates.description) {
          subject.description = updates.description;
        }
        subject.lastSeenAt = Date.now();

        await storeVersionedObject(subject);
      }
    };
  }
}
