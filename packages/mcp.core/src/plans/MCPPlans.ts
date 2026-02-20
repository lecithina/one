/**
 * MCPPlans - Platform-agnostic MCP business logic
 *
 * Contains all MCP plan methods. Registered in PlanRegistry and
 * accessible through any transport (IPC, HTTP, MCP stdio, QUIC).
 *
 * All public methods accept a single params object for PlanRegistry routing.
 */

import { mcpManager, MCPSupplyManager } from '../local/index.js';
import { MCPRemoteAdapter } from '../router/adapters/MCPRemoteAdapter.js';
import type { PlanRouter } from '../router/PlanRouter.js';
import type { PlanRegistry } from '../tools/PlanRegistry.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import { getIdObject, storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';

// ── Dependency interfaces ──────────────────────────────────────────────

export interface MCPServerLifecycle {
  getPlanRegistry: () => PlanRegistry | null;
  getApiServerRunning: () => boolean;
  startMcpServer: () => Promise<any>;
  stopMcpServer: () => Promise<void>;
  startApiServer: () => Promise<void>;
  stopApiServer: () => Promise<void>;
  /** Called whenever MCP status changes (start/stop/toggle/reconnect) */
  onStatusChanged?: (status: MCPStatusData) => void;
}

export interface MCPSupplyDemandDeps {
  router: PlanRouter;
  sendMessage: (topicId: SHA256IdHash, message: any) => Promise<void>;
  sendCredential: (targetPersonId: SHA256IdHash, credential: any) => Promise<void>;
  myPersonId: SHA256IdHash;
}

// ── Result types ───────────────────────────────────────────────────────

export interface MCPTopicConfig {
  inboundEnabled: boolean;
  outboundEnabled: boolean;
  allowedTools?: string[];
}

export interface MCPStatusData {
  running: boolean;
  servers: string[];
  connectedClients: string[];
  toolCount: number;
  availableTools: string[];
  apiServerRunning?: boolean;
}

// ── MCPPlans ───────────────────────────────────────────────────────────

export class MCPPlans {
  private supplyManager: MCPSupplyManager | null = null;
  private remoteAdapter: MCPRemoteAdapter | null = null;
  private myPersonId: SHA256IdHash | null = null;

  constructor(private lifecycle: MCPServerLifecycle) {}

  /** Push current status to listeners */
  private notifyStatusChanged(): void {
    this.lifecycle.onStatusChanged?.(this.getStatus());
  }

  // ── Lifecycle (internal, not routed through PlanRegistry) ──────────

  initSupplyDemand(deps: MCPSupplyDemandDeps): void {
    this.supplyManager = null;
    this.remoteAdapter = null;
    this.myPersonId = deps.myPersonId;

    this.supplyManager = new MCPSupplyManager({
      myPersonId: deps.myPersonId,
      sendCredential: deps.sendCredential
    });

    this.remoteAdapter = new MCPRemoteAdapter({
      router: deps.router,
      myPersonId: deps.myPersonId,
      sendMessage: deps.sendMessage,
      getCredentialForTopic: (topicId, senderId) => {
        if (!this.supplyManager) return undefined;
        return this.supplyManager.hasValidCredential(topicId, senderId)
          ? `${topicId}:${senderId}`
          : undefined;
      }
    });
  }

  reset(): void {
    this.supplyManager = null;
    this.remoteAdapter = null;
    this.myPersonId = null;
  }

  // ── Tool execution ────────────────────────────────────────────────

  async executeTool(params: { toolName: string; parameters: any; context?: any }): Promise<any> {
    return mcpManager.executeTool(params.toolName, params.parameters, params.context);
  }

  // ── Server management ──────────────────────────────────────────────

  async listServers(): Promise<any[]> {
    return mcpManager.listServers();
  }

  async addServer(params: { config: { name: string; command: string; args: string[]; description: string; enabled: boolean } }): Promise<void> {
    const { config } = params;
    if (!config.name || !config.command) {
      throw new Error('Server name and command are required');
    }
    await mcpManager.addServer({
      ...config,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  async updateServer(params: { name: string; config: Record<string, any> }): Promise<void> {
    const { name, config } = params;
    if (!name) {
      throw new Error('Server name is required');
    }
    await mcpManager.updateServer(name, {
      ...config,
      updatedAt: Date.now()
    });
  }

  async removeServer(params: { name: string }): Promise<void> {
    const { name } = params;
    if (!name) {
      throw new Error('Server name is required');
    }
    await mcpManager.removeServer(name);
  }

  getAvailableTools(): Array<{
    name: string;
    fullName: string;
    description: string;
    server: string;
  }> {
    const tools = mcpManager.getAvailableTools();
    return tools.map((tool: any) => ({
      name: tool.name,
      fullName: tool.fullName,
      description: tool.description || '',
      server: tool.server || 'unknown'
    }));
  }

  // ── Status & lifecycle ─────────────────────────────────────────────

  getStatus(): MCPStatusData {
    const registry = this.lifecycle.getPlanRegistry();

    let apiServerRunning = false;
    try {
      apiServerRunning = this.lifecycle.getApiServerRunning();
    } catch {
      // API server not started yet
    }

    const plans = registry?.getAllMetadata() ?? [];
    const toolCount = plans.reduce((sum: number, p: any) => sum + p.methods.length, 0);

    return {
      running: registry !== null && plans.length > 0,
      servers: plans.map((p: any) => p.name),
      connectedClients: [],
      toolCount,
      availableTools: plans.flatMap((p: any) => p.methods.map((m: any) => `${p.name}.${m.name}`)),
      apiServerRunning
    };
  }

  async reconnect(): Promise<void> {
    await this.lifecycle.stopMcpServer();
    await this.lifecycle.stopApiServer();
    await this.lifecycle.startMcpServer();
    await this.lifecycle.startApiServer();
    this.notifyStatusChanged();
  }

  async toggle(params: { enabled: boolean }): Promise<void> {
    const { enabled } = params;
    if (enabled) {
      await this.lifecycle.startMcpServer();
      await this.lifecycle.startApiServer();
    } else {
      await this.lifecycle.stopMcpServer();
      await this.lifecycle.stopApiServer();
    }
    this.notifyStatusChanged();
  }

  // ── Topic config ───────────────────────────────────────────────────

  async getTopicConfig(params: { topicId: string }): Promise<MCPTopicConfig> {
    const { topicId } = params;
    if (!topicId) {
      throw new Error('Topic ID is required');
    }

    const configIdHash = await calculateIdHashOfObj({
      $type$: 'MCPTopicConfig',
      topicId,
      inboundEnabled: false,
      outboundEnabled: false,
      createdAt: 0,
      updatedAt: 0
    } as any);

    let config;
    try {
      config = await getIdObject(configIdHash);
    } catch {
      return {
        inboundEnabled: false,
        outboundEnabled: false,
        allowedTools: []
      };
    }

    return {
      inboundEnabled: (config as any).inboundEnabled,
      outboundEnabled: (config as any).outboundEnabled,
      allowedTools: (config as any).allowedTools || []
    };
  }

  async setTopicConfig(params: { topicId: string; config: MCPTopicConfig }): Promise<void> {
    const { topicId, config } = params;
    if (!topicId) {
      throw new Error('Topic ID is required');
    }

    const topicConfig = {
      $type$: 'MCPTopicConfig' as const,
      topicId,
      inboundEnabled: config.inboundEnabled,
      outboundEnabled: config.outboundEnabled,
      allowedTools: config.allowedTools || [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await storeVersionedObject(topicConfig as any);
  }

  // ── Supply / demand ────────────────────────────────────────────────

  private requireSupplyManager(): MCPSupplyManager {
    if (!this.supplyManager) {
      throw new Error('MCP supply manager not initialized');
    }
    return this.supplyManager;
  }

  private requireRemoteAdapter(): MCPRemoteAdapter {
    if (!this.remoteAdapter) {
      throw new Error('MCP remote adapter not initialized');
    }
    return this.remoteAdapter;
  }

  async createSupply(params: { topicId: string; allowedTools?: string[] }): Promise<void> {
    await this.requireSupplyManager().createSupply(params.topicId as SHA256IdHash, params.allowedTools);
  }

  async removeSupply(params: { topicId: string }): Promise<void> {
    await this.requireSupplyManager().removeSupply(params.topicId as SHA256IdHash);
  }

  hasSupply(params: { topicId: string }): boolean {
    return this.requireSupplyManager().getSupply(params.topicId as SHA256IdHash) !== undefined;
  }

  getSupply(params: { topicId: string }): { allowedTools?: string[]; createdAt: number } | undefined {
    const supply = this.requireSupplyManager().getSupply(params.topicId as SHA256IdHash);
    if (!supply) return undefined;
    return {
      allowedTools: supply.allowedTools,
      createdAt: supply.createdAt
    };
  }

  async handleDemand(params: { topicId: string; requesterPersonId: string }): Promise<boolean> {
    const demand = {
      $type$: 'MCPDemand' as const,
      topicId: params.topicId as SHA256IdHash,
      requesterPersonId: params.requesterPersonId as SHA256IdHash,
      createdAt: Date.now()
    };
    const credential = await this.requireSupplyManager().handleDemand(demand);
    if (!credential) {
      throw new Error('No supply available for this topic');
    }
    return true;
  }

  async handleRequest(params: { requestData: any; senderPersonId: string; topicId: string }): Promise<void> {
    await this.requireRemoteAdapter().handleRequest(
      params.requestData,
      params.senderPersonId as SHA256IdHash,
      params.topicId as SHA256IdHash
    );
  }

  hasValidCredential(params: { topicId: string; consumerPersonId: string }): boolean {
    return this.requireSupplyManager().hasValidCredential(
      params.topicId as SHA256IdHash,
      params.consumerPersonId as SHA256IdHash
    );
  }

  async revokeCredential(params: { topicId: string; consumerPersonId: string }): Promise<void> {
    await this.requireSupplyManager().revokeCredential(
      params.topicId as SHA256IdHash,
      params.consumerPersonId as SHA256IdHash
    );
  }
}
