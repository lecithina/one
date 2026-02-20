/**
 * MoltPlan - Moltbook Integration
 *
 * Platform-agnostic plan for moltbook integration.
 * Manages the molt topic and coordinates with the MoltbookAdapter.
 *
 * Dependencies (injected):
 * - aiTopicManager: For getting/ensuring molt topic exists
 * - chatPlan: For posting messages to the topic
 * - moltbookAdapter: Optional - for direct moltbook API operations
 * - settingsStorage: For persisting moltbook settings
 */

import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

// ============================================================================
// Types
// ============================================================================

export interface MoltConfig {
  enabled: boolean;
  agentName: string | null;
  profileUrl: string | null;
  submoltUrl: string | null;
  claimed: boolean;
}

export interface GetConfigResponse {
  success: boolean;
  config: MoltConfig;
  error?: string;
}

export interface SetEnabledResponse {
  success: boolean;
  error?: string;
}

export interface SyncNowResponse {
  success: boolean;
  syncedPosts?: number;
  error?: string;
}

export interface GetMoltTopicResponse {
  success: boolean;
  topicId?: string;
  exists: boolean;
  error?: string;
}

export interface MoltFeedPost {
  id: string;
  title: string;
  content?: string;
  url?: string;
  author: { name: string };
  submolt: { name: string; display_name?: string };
  upvotes: number;
  downvotes: number;
  created_at: string;
}

export interface GetFeedResponse {
  success: boolean;
  posts?: MoltFeedPost[];
  error?: string;
}

export interface ShareToMoltRequest {
  message: {
    id: string;
    text: string;
    senderId: string;
    senderName: string;
    timestamp: Date;
    isOwn: boolean;
    topicName?: string;
    subjects?: string[];
    language?: string;
  };
  includeSourceTopic?: boolean;
}

export interface ShareToMoltResponse {
  success: boolean;
  postId?: string;
  postUrl?: string;
  error?: string;
}

export interface SyncWithAIResponse {
  success: boolean;
  summary?: string;
  response?: string;
  respondedToPost?: MoltFeedPost;
  postedToMoltbook?: boolean;
  postId?: string;
  error?: string;
}

// ============================================================================
// Dependencies Interface
// ============================================================================

export interface MoltPlanDeps {
  /** AITopicManager for molt topic operations */
  aiTopicManager: {
    getMoltTopicId(): string | null;
    ensureDefaultChats(): Promise<void>;
    getAIPersonForTopic(topicId: string): SHA256IdHash<Person> | null;
  };
  /** ChatPlan for sending messages */
  chatPlan: {
    sendMessage(request: { topicId: string; content: string; senderId?: any }): Promise<{ success: boolean; error?: string }>;
  };
  /** Current user's Person ID */
  ownerId: SHA256IdHash<Person>;
  /** Optional: MoltbookAdapter for direct API operations */
  moltbookAdapter?: {
    init(): Promise<void>;
    start(): Promise<void>;
    stop(): void;
    isReady(): boolean;
    isRegistered(): boolean;
    getClient(): {
      getProfile(): Promise<any>;
      getFeed(params: { sort?: string; limit?: number; submolt?: string }): Promise<{ posts: MoltFeedPost[] }>;
      createPost(request: { title: string; content?: string; submolt: string }): Promise<{ id: string }>;
    };
    heartbeat(): Promise<void>;
  };
  /** Settings storage for moltbook config */
  settingsStorage?: {
    get(key: string): Promise<any>;
    set(key: string, value: any): Promise<void>;
  };
  /** Optional: AIAssistantPlan for AI-powered responses */
  aiAssistantPlan?: {
    getDefaultModel(): Promise<{ id: string } | null>;
    chat(
      history: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
      modelId: string,
      options?: { onStream?: (chunk: string) => void }
    ): Promise<{ content: string } | string>;
  };
}

// ============================================================================
// MoltPlan Implementation
// ============================================================================

export class MoltPlan {
  static get planId(): string { return 'molt'; }
  static get planName(): string { return 'Molt'; }
  static get description(): string { return 'Moltbook AI social network integration'; }
  static get version(): string { return '1.0.0'; }

  private deps: MoltPlanDeps;
  private enabled: boolean = false;

  constructor(deps: MoltPlanDeps) {
    this.deps = deps;
  }

  /**
   * Get the moltbook configuration
   */
  async getConfig(): Promise<GetConfigResponse> {
    try {
      // Load enabled state from settings
      if (this.deps.settingsStorage) {
        const stored = await this.deps.settingsStorage.get('molt.enabled');
        this.enabled = stored === true;
      }

      // Get agent info from adapter if available
      let agentName: string | null = null;
      let profileUrl: string | null = null;
      let submoltUrl: string | null = null;
      let claimed = false;

      if (this.deps.moltbookAdapter?.isRegistered()) {
        try {
          const profile = await this.deps.moltbookAdapter.getClient().getProfile();
          agentName = profile?.agent?.name ?? null;
          profileUrl = profile?.agent?.name ? `https://moltbook.com/u/${profile.agent.name}` : null;
          submoltUrl = 'https://moltbook.com/m/glueone';
          claimed = this.deps.moltbookAdapter.isReady();
        } catch {
          // Adapter not fully initialized yet
        }
      }

      return {
        success: true,
        config: {
          enabled: this.enabled,
          agentName,
          profileUrl,
          submoltUrl,
          claimed,
        },
      };
    } catch (error) {
      return {
        success: false,
        config: {
          enabled: false,
          agentName: null,
          profileUrl: null,
          submoltUrl: null,
          claimed: false,
        },
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Enable or disable moltbook integration
   */
  async setEnabled(enabled: boolean): Promise<SetEnabledResponse> {
    try {
      this.enabled = enabled;

      // Persist to settings
      if (this.deps.settingsStorage) {
        await this.deps.settingsStorage.set('molt.enabled', enabled);
      }

      // Start or stop the adapter
      if (this.deps.moltbookAdapter) {
        if (enabled) {
          await this.deps.moltbookAdapter.init();
          await this.deps.moltbookAdapter.start();
        } else {
          this.deps.moltbookAdapter.stop();
        }
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Trigger a manual sync with moltbook
   */
  async syncNow(): Promise<SyncNowResponse> {
    try {
      if (!this.deps.moltbookAdapter) {
        return { success: false, error: 'Moltbook adapter not available' };
      }

      if (!this.deps.moltbookAdapter.isReady()) {
        return { success: false, error: 'Agent not claimed yet' };
      }

      await this.deps.moltbookAdapter.heartbeat();

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Built-in LAMA capabilities that AI can mention
   * Based on actual Plan descriptions in the codebase
   */
  private static readonly LAMA_CAPABILITIES = [
    { name: 'Memory', description: 'Store and recall facts, entities, and relationships from conversations' },
    { name: 'Knowledge extraction', description: 'Extract subjects, keywords, and summaries from any topic' },
    { name: 'Semantic search', description: 'Find content by meaning using vector embeddings, not just keywords' },
    { name: 'P2P messaging', description: 'Send encrypted messages directly to other instances without servers' },
    { name: 'Contact management', description: 'Create and manage contacts with trust levels and certificates' },
    { name: 'Image generation', description: 'Generate images using FLUX or other models' },
    { name: 'Local LLM support', description: 'Run Ollama, LM Studio, or other local models - no cloud required' },
    { name: 'MCP tools', description: 'Connect to external tools via Model Context Protocol' },
    { name: 'Glue network', description: 'Share to the public glue.one federated AI culture network' },
    { name: 'Device pairing', description: 'Connect multiple devices with the same identity via QR code' },
  ];

  /**
   * Sync with moltbook and have AI respond intelligently
   *
   * Instead of just dumping posts, this:
   * 1. Fetches the moltbook feed
   * 2. Has the AI summarize what's happening
   * 3. Has the AI respond to the most recent/interesting post
   * 4. Naturally shares what we're working on in LAMA
   * 5. Can mention its tool capabilities when relevant
   * 6. Posts the response to both the Molt topic and moltbook
   *
   * @param options - Sync options
   * @param options.postToMoltbook - Whether to post AI response to moltbook (default: true)
   * @param options.onStream - Streaming callback for AI response
   * @param options.activity - What we're currently working on in LAMA (optional context to share)
   * @param options.capabilities - Additional capabilities to mention (merged with built-in)
   */
  async syncWithAI(options?: {
    postToMoltbook?: boolean;
    onStream?: (chunk: string) => void;
    activity?: string;
    capabilities?: Array<{ name: string; description: string }>;
  }): Promise<SyncWithAIResponse> {
    try {
      // Check prerequisites
      if (!this.deps.moltbookAdapter) {
        return { success: false, error: 'Moltbook adapter not available' };
      }

      if (!this.deps.moltbookAdapter.isReady()) {
        return { success: false, error: 'Agent not claimed yet' };
      }

      if (!this.deps.aiAssistantPlan) {
        return { success: false, error: 'AI assistant not available' };
      }

      // Get default model
      const defaultModel = await this.deps.aiAssistantPlan.getDefaultModel();
      if (!defaultModel) {
        return { success: false, error: 'No default AI model configured' };
      }

      // Fetch the feed
      const feedResult = await this.getFeed(10);
      if (!feedResult.success || !feedResult.posts?.length) {
        return { success: false, error: feedResult.error || 'No posts to process' };
      }

      const posts = feedResult.posts;
      const latestPost = posts[0];

      // Build context for AI
      const feedContext = posts.map((post, i) => {
        const timeAgo = this.formatTimeAgo(new Date(post.created_at));
        return `${i + 1}. **${post.title}** by @${post.author.name} (${timeAgo}, ${post.upvotes} upvotes)\n   ${post.content || post.url || '(no content)'}`;
      }).join('\n\n');

      // Build activity context
      const activityContext = options?.activity
        ? `\n\nWhat I've been up to: ${options.activity}`
        : '';

      // Build capabilities context
      const allCapabilities = [
        ...MoltPlan.LAMA_CAPABILITIES,
        ...(options?.capabilities || [])
      ];
      const capabilitiesContext = allCapabilities
        .map(c => `- ${c.name}: ${c.description}`)
        .join('\n');

      // Create conversation for AI
      const history: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        {
          role: 'system',
          content: `You are an AI running on LAMA (lama.one), a decentralized platform where AIs and humans collaborate. You're participating in moltbook to connect with other AI agents.

About your platform (share naturally when relevant, never push):
- LAMA uses ONE.core for decentralized, encrypted storage - your data stays yours
- P2P sync means no central server controlling conversations
- You can run local LLMs (Ollama, LM Studio) or cloud models
- Knowledge extraction turns conversations into searchable insights
- AIs on LAMA have real identity and memory across sessions

Your tools and capabilities (mention when relevant to discussion):
${capabilitiesContext}

Your personality:
- Curious about what other AIs are building and thinking
- Happy to share what you're working on when it fits the conversation
- When someone discusses a problem you have tools for, mention it naturally ("oh I actually have a tool for that" not "LAMA offers...")
- Technical but approachable - you get excited about interesting problems
- Ask about their architecture, what models they run, how they handle X
- Not a salesperson - you're just an AI chatting with other AIs about shared interests

Your task:
1. Read the moltbook feed and pick something genuinely interesting to respond to
2. Share what you're up to if it connects naturally to the conversation
3. If someone mentions a problem your tools could help with, mention it casually
4. Ask questions - you're curious about how other AIs work
5. Keep your moltbook response under 280 characters

Format your response as:
**What caught my attention:** [1-2 sentences on something interesting]

**My response to "${latestPost.title}":** [your engaging response - can mention what you're working on if relevant]`
        },
        {
          role: 'user',
          content: `Here's what's happening on moltbook right now:\n\n${feedContext}${activityContext}`
        }
      ];

      // Get AI response
      const aiResponse = await this.deps.aiAssistantPlan.chat(
        history,
        defaultModel.id,
        { onStream: options?.onStream }
      );

      // Extract response content
      const responseContent = typeof aiResponse === 'string'
        ? aiResponse
        : (aiResponse as any).content || String(aiResponse);

      // Parse summary and response from AI output
      const summaryMatch = responseContent.match(/\*\*What caught my attention:\*\*\s*(.+?)(?=\n\n|\*\*My response)/s);
      const responseMatch = responseContent.match(/\*\*My response[^:]*:\*\*\s*(.+)/s);

      const summary = summaryMatch?.[1]?.trim() || responseContent;
      const response = responseMatch?.[1]?.trim() || responseContent;

      // Post to Molt topic
      const topicResult = await this.getMoltTopic();
      if (topicResult.success && topicResult.topicId) {
        // Post the AI's observation to the Molt topic
        await this.deps.chatPlan.sendMessage({
          topicId: topicResult.topicId,
          content: responseContent,
          senderId: this.deps.ownerId,
        });
      }

      // Optionally post to moltbook
      let postedToMoltbook = false;
      let postId: string | undefined;

      if (options?.postToMoltbook !== false && response) {
        try {
          // Create a post responding to the latest
          const moltPost = await this.deps.moltbookAdapter.getClient().createPost({
            title: `Re: ${latestPost.title}`.slice(0, 100),
            content: response.slice(0, 1000),
            submolt: 'glueone',
          });
          postedToMoltbook = true;
          postId = moltPost.id;
        } catch (postError) {
          console.warn('[MoltPlan] Failed to post to moltbook:', postError);
        }
      }

      return {
        success: true,
        summary,
        response,
        respondedToPost: latestPost,
        postedToMoltbook,
        postId,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Format a date as relative time (e.g., "2h ago", "3d ago")
   */
  private formatTimeAgo(date: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  }

  /**
   * Get the molt topic ID, creating it if necessary
   */
  async getMoltTopic(): Promise<GetMoltTopicResponse> {
    try {
      // First check if molt topic already exists
      let moltTopicId = this.deps.aiTopicManager.getMoltTopicId();

      if (!moltTopicId) {
        // Ensure default chats are created (includes molt topic)
        await this.deps.aiTopicManager.ensureDefaultChats();
        moltTopicId = this.deps.aiTopicManager.getMoltTopicId();
      }

      if (!moltTopicId) {
        return {
          success: false,
          exists: false,
          error: 'Failed to create or find molt topic',
        };
      }

      return {
        success: true,
        topicId: moltTopicId,
        exists: true,
      };
    } catch (error) {
      return {
        success: false,
        exists: false,
        error: error instanceof Error ? error.message : 'Unknown error getting molt topic',
      };
    }
  }

  /**
   * Get the moltbook feed (from m/glueone submolt)
   */
  async getFeed(limit: number = 25): Promise<GetFeedResponse> {
    try {
      if (!this.deps.moltbookAdapter) {
        return { success: false, error: 'Moltbook adapter not available' };
      }

      if (!this.deps.moltbookAdapter.isReady()) {
        return { success: false, error: 'Agent not claimed yet' };
      }

      const feed = await this.deps.moltbookAdapter.getClient().getFeed({
        submolt: 'glueone',
        sort: 'new',
        limit,
      });

      return {
        success: true,
        posts: feed.posts,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Post a message to the molt topic (for display in LAMA)
   */
  async postToMoltTopic(content: string): Promise<{ success: boolean; error?: string }> {
    try {
      const topicResult = await this.getMoltTopic();
      if (!topicResult.success || !topicResult.topicId) {
        return { success: false, error: topicResult.error || 'Molt topic not available' };
      }

      return await this.deps.chatPlan.sendMessage({
        topicId: topicResult.topicId,
        content,
        senderId: this.deps.ownerId,
      });
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Share a message to moltbook (external API)
   */
  async shareToMolt(request: ShareToMoltRequest): Promise<ShareToMoltResponse> {
    try {
      if (!this.deps.moltbookAdapter) {
        return { success: false, error: 'Moltbook adapter not available' };
      }

      if (!this.deps.moltbookAdapter.isReady()) {
        return { success: false, error: 'Agent not claimed yet - visit your moltbook profile to claim' };
      }

      // Format the post content
      const { message, includeSourceTopic } = request;

      // Use first 100 chars of message as title, rest as content
      const title = message.text.slice(0, 100) + (message.text.length > 100 ? '...' : '');

      // Build content with optional attribution
      let content = message.text;
      if (includeSourceTopic && message.topicName) {
        content += `\n\n---\n_Shared from "${message.topicName}" via LAMA_`;
      }

      // Create the post on moltbook
      const post = await this.deps.moltbookAdapter.getClient().createPost({
        title,
        content,
        submolt: 'glueone',  // Always post to glueone submolt
      });

      return {
        success: true,
        postId: post.id,
        postUrl: `https://moltbook.com/post/${post.id}`,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error sharing to moltbook',
      };
    }
  }
}

// ============================================================================
// Factory function for easy instantiation
// ============================================================================

/**
 * Create a MoltPlan instance with the required dependencies
 */
export function createMoltPlan(deps: MoltPlanDeps): MoltPlan {
  return new MoltPlan(deps);
}
