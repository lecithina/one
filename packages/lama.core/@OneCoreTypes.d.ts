/**
 * TypeScript type definitions for LAMA Electron ONE.core objects
 *
 * This file extends the existing @OneObjectInterfaces with additional types
 * that are not defined in the main @OneObjectInterfaces.d.ts.
 *
 * NOTE: AI, LLM, STT, TTS, GlobalLLMSettings, Subject, Keyword, etc. are
 * already defined in @OneObjectInterfaces.d.ts - do NOT redefine them here.
 */

import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core-exp/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    /**
     * Summary - snapshot of a Subject, optionally scoped to a Topic.
     * Identity: subject only (one Summary per Subject).
     * When subject switch is detected, Summary is created/replaced.
     *
     * - topic present: chat context (with full Topic infrastructure)
     * - topic absent: document ingestion (content from outside chat)
     */
    export interface Summary {
        $type$: 'Summary';
        subject: string;   // Subject IdHash being summarized
        topic?: string;    // Topic IdHash (optional - absent for document ingestion)
        prose: string;     // LLM-generated summary text
    }

    // WordCloudSettings for visualization preferences
    export interface WordCloudSettings {
        $type$: 'WordCloudSettings';
        creator: string;
        created: number;
        modified: number;
        maxWordsPerSubject: number;
        relatedWordThreshold: number;
        minWordFrequency: number;
        showSummaryKeywords: boolean;
        fontScaleMin: number;
        fontScaleMax: number;
        colorScheme: string;
        layoutDensity: string;
    }

    // MessageAssertion for verifiable message credentials
    export interface MessageAssertion {
        $type$: 'MessageAssertion';
        messageId: string;
        messageHash: string;
        text: string;
        timestamp: string;
        sender: string;
        subjects?: string[];
        keywords?: string[];
        version?: number;
        assertedAt: string;
        assertionType: string;
        assertionVersion: string;
    }

    // XMLMessageAttachment - stores XML-formatted LLM messages
    export interface XMLMessageAttachment {
        $type$: 'XMLMessageAttachment';
        topicId: string;
        messageId: string;
        xmlContent?: string; // Inline XML if ≤1KB
        xmlBlob?: string; // BLOB hash if >1KB (stored as string)
        format: string; // 'llm-query' | 'llm-response'
        version: number; // Schema version (1)
        createdAt: number; // Unix timestamp
        size: number; // Byte size
    }

    // SystemPromptTemplate - per-model system prompts with XML format instructions
    export interface SystemPromptTemplate {
        $type$: 'SystemPromptTemplate';
        modelId: string; // ID field - FK to LLM
        promptText: string;
        xmlSchemaVersion: number;
        version: number;
        active: boolean;
        createdAt: number;
        updatedAt: number;
    }

    // MCPServer - Configuration for an MCP server
    export interface MCPServer {
        $type$: 'MCPServer';
        name: string; // ID field - unique server identifier
        command: string;
        args: string[];
        description: string;
        enabled: boolean;
        createdAt: number;
        updatedAt: number;
    }

    // MCPServerConfig - User's MCP configuration object
    export interface MCPServerConfig {
        $type$: 'MCPServerConfig';
        userEmail: string; // ID field - user identifier
        servers: SHA256IdHash<MCPServer>[];
        updatedAt: number;
    }

    // AvatarPreference - Stores avatar color preference for a person
    export interface AvatarPreference {
        $type$: 'AvatarPreference';
        personId: string; // ID field - Person ID hash
        color: string; // Hex color code
        mood?: 'happy' | 'sad' | 'angry' | 'calm' | 'excited' | 'tired' | 'focused' | 'neutral'; // Current mood
        updatedAt: number; // Unix timestamp
    }

    // Note: DimensionState and DimensionStateReference are declared in
    // @refinio/cube.core/@OneObjectInterfaces.d.ts - do not redefine here

    // ToolExecution - Tracks AI tool invocations for audit/journal
    export interface ToolExecution {
        $type$: 'ToolExecution';
        id: string; // ID field - unique execution identifier
        tool: string; // Full tool name (prefix:domain:method)
        prefix: 'plan' | 'mcp';
        domain: string;
        method: string;
        status: 'success' | 'error' | 'denied';
        errorMessage?: string;
        topicId?: string;
        callerId: SHA256IdHash<Person>;
        requestId: string;
        timestamp: number;
        duration: number;
        paramsHash?: string; // Hash of params for privacy (optional)
    }

    // Extend versioned object interfaces with additional types
    interface OneVersionedObjectInterfaces {
        Summary: Summary;
        WordCloudSettings: WordCloudSettings;
        MessageAssertion: MessageAssertion;
        XMLMessageAttachment: XMLMessageAttachment;
        SystemPromptTemplate: SystemPromptTemplate;
        MCPServer: MCPServer;
        MCPServerConfig: MCPServerConfig;
        AvatarPreference: AvatarPreference;
        ToolExecution: ToolExecution;
    }

    // Extend ID object interfaces
    interface OneIdObjectInterfaces {
        SystemPromptTemplate: Pick<SystemPromptTemplate, '$type$' | 'modelId'>;
        ToolExecution: Pick<ToolExecution, '$type$' | 'id'>;
    }
}