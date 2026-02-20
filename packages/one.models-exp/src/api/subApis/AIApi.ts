/**
 * AI API for ONE.models
 * Provides AI assistant functionality integrated with ONE.core
 */

import type Models from '../utils/Models.js';
import type { OneApi } from '../utils/types.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';
import type { ChatMessage } from '../../recipes/ChatRecipes.js';
import type { Topic } from '../../recipes/ChatRecipes.js';
import { storeVersionedObject } from '@refinio/one.core-exp/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core-exp/lib/storage-unversioned-objects.js';
import { createDefaultKeysIfNotExist } from '@refinio/one.core-exp/lib/keychain/keychain.js';
import { calculateIdHashOfObj } from '@refinio/one.core-exp/lib/util/object.js';
import type { Profile } from '../../recipes/Leute/Profile.js';
import type { Someone } from '../../recipes/Leute/Someone.js';

export interface AIModel {
    id: string;
    name: string;
    displayName?: string;
    provider?: string;
    personId?: SHA256IdHash<Person>;
}

export interface AIResponse {
    text: string;
    modelId: string;
    timestamp: number;
    metadata?: Record<string, any>;
}

export interface AIApiConfig {
    enableAutoResponses?: boolean;
    defaultModel?: string;
    temperature?: number;
    maxTokens?: number;
}

export default class AIApi {
    private one: OneApi;
    private models: Models;
    private config: AIApiConfig;
    private aiModels: Map<string, AIModel>;
    private aiPersonIds: Map<string, SHA256IdHash<Person>>;
    private messageListener: any;

    constructor(one: OneApi, models: Models) {
        this.one = one;
        this.models = models;
        this.config = {};
        this.aiModels = new Map();
        this.aiPersonIds = new Map();
    }

    /**
     * Initialize the AI API
     */
    async init(config?: AIApiConfig): Promise<void> {
        this.config = config || {};
        
        // Initialize AI models registry
        await this.loadAvailableModels();
        
        // Set up message listener if auto-responses are enabled
        if (this.config.enableAutoResponses) {
            await this.setupMessageListener();
        }
    }

    /**
     * Shutdown the AI API
     */
    async shutdown(): Promise<void> {
        if (this.messageListener) {
            this.messageListener.stop();
            this.messageListener = null;
        }
    }

    /**
     * Register an AI model with the system
     */
    async registerAIModel(model: AIModel): Promise<SHA256IdHash<Person>> {
        // Create or get Person ID for the AI model
        const personId = await this.createAIPersonId(model);
        
        // Store model information
        this.aiModels.set(model.id, { ...model, personId });
        this.aiPersonIds.set(model.id, personId);
        
        // Create contact for the AI if Leute is available
        try {
            const leuteModel = this.models.getLeuteModel();
            await this.createAIContact(model, personId);
        } catch (e) {
            // LeuteModel not initialized, skip contact creation
        }
        
        return personId;
    }

    /**
     * Get all registered AI models
     */
    getAIModels(): AIModel[] {
        return Array.from(this.aiModels.values());
    }

    /**
     * Get AI model by ID
     */
    getAIModel(modelId: string): AIModel | undefined {
        return this.aiModels.get(modelId);
    }

    /**
     * Check if a person ID belongs to an AI
     */
    isAIPerson(personId: SHA256IdHash<Person>): boolean {
        const personIdStr = personId.toString();
        return Array.from(this.aiPersonIds.values()).some(
            id => id.toString() === personIdStr
        );
    }

    /**
     * Send a message as an AI to a topic
     *
     * @param topicIdHash - The Topic's computed idHash (as string)
     * @param text - Message text
     * @param modelId - AI model ID
     */
    async sendAIMessage(
        topicIdHash: SHA256IdHash<Topic>,
        text: string,
        modelId: string
    ): Promise<void> {
        const model = this.aiModels.get(modelId);
        if (!model || !model.personId) {
            throw new Error(`AI model ${modelId} not registered or missing personId`);
        }

        // Create AI message with proper identity
        const message = await this.createAIMessage(text, model.personId, topicIdHash as string, modelId);

        // Resolve topic to get channel participants
        const topicModel = this.models.getTopicModel();
        const topicRoom = await topicModel.enterTopicRoom(topicIdHash);

        // Post message through TopicRoom which handles participants resolution
        await topicRoom.sendMessage(text, model.personId);
    }

    /**
     * Generate an AI response for a user message
     */
    async generateResponse(
        userMessage: string,
        modelId: string,
        context?: any[]
    ): Promise<AIResponse> {
        // This would integrate with the actual LLM service
        // For now, return a placeholder
        return {
            text: `[AI Response from ${modelId}]: This is a placeholder response`,
            modelId,
            timestamp: Date.now()
        };
    }

    /**
     * Create or retrieve a topic for AI conversation.
     * Returns the topic idHash for the P2P conversation with the AI.
     */
    async getOrCreateAITopic(modelId: string): Promise<SHA256IdHash<Topic>> {
        const model = this.aiModels.get(modelId);
        if (!model || !model.personId) {
            throw new Error(`AI model ${modelId} not registered`);
        }

        // Create P2P topic between user and AI
        const myId = await this.models.getLeuteModel().myMainIdentity();
        const topic = await this.models.getTopicModel().createP2PTopic([myId, model.personId]);

        // Return computed topic idHash
        return await calculateIdHashOfObj(topic) as SHA256IdHash<Topic>;
    }

    // Private helper methods

    private async createAIPersonId(model: AIModel): Promise<SHA256IdHash<Person>> {
        const personObj: Person = {
            $type$: 'Person' as const,
            email: `${model.id.replace(/[^a-z0-9]/gi, '-')}@ai.local`,
            name: model.displayName || model.name
        };

        // Store the Person object to get the ID hash
        const personResult = await storeVersionedObject(personObj);
        const personId = personResult.idHash;

        // Create signing keys for the AI so it can sign messages
        // This is required for AffirmationCertificates when posting to channels
        await createDefaultKeysIfNotExist(personId, 'owner');

        console.log(`[AIApi] Created AI person ${model.name} with ID ${personId.substring(0, 16)} and signing keys`);

        return personId;
    }

    private async createAIContact(model: AIModel, personId: SHA256IdHash<Person>): Promise<void> {
        try {
            // Check if Someone already exists
            const existing = await this.models.getLeuteModel().getSomeone(personId);
            if (existing) {
                return;
            }
        } catch (e) {
            // Someone doesn't exist, create it
        }

        const leuteModel = this.models.getLeuteModel();

        // Create PersonName
        const personNameResult = await storeUnversionedObject({
            $type$: 'PersonName' as const,
            name: model.displayName || model.name
        });

        // Create Profile with AI as BOTH personId AND owner
        const profileObj: Profile = {
            $type$: 'Profile',
            profileId: 'default',
            personId: personId,
            owner: personId,  // AI owns its own profile for signing
            communicationEndpoint: [],
            personDescription: [personNameResult.hash]
        };
        const profileResult = await storeVersionedObject(profileObj);

        // Create TrustKeysCertificate for the AI's profile
        if (profileResult.hash && leuteModel.trust) {
            try {
                await leuteModel.trust.certify('TrustKeysCertificate', {
                    profile: profileResult.hash
                });
                await leuteModel.trust.affirm(profileResult.hash, personId);
                console.log(`[AIApi] Created certificates for AI profile`);
            } catch (certError) {
                console.warn(`[AIApi] Failed to create certificates for AI:`, certError);
            }
        }

        // Create Someone
        // someoneId MUST be personId to avoid duplicates across contact creation paths
        const identitiesMap = new Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>();
        identitiesMap.set(personId, new Set([profileResult.idHash]));
        const someoneObj: Someone = {
            $type$: 'Someone',
            someoneId: personId,
            mainProfile: profileResult.idHash,
            identities: identitiesMap
        };
        const someoneResult = await storeVersionedObject(someoneObj);

        // Add to contacts
        await leuteModel.addSomeoneElse(someoneResult.idHash);
        console.log(`[AIApi] Created AI contact: ${model.name} (${personId.substring(0, 16)})`);
    }

    private async createAIMessage(
        text: string,
        senderId: SHA256IdHash<Person>,
        topicId: string,
        modelId: string
    ): Promise<ChatMessage> {
        // Strip thinking tags if present
        const visibleText = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim() || text;
        
        return {
            $type$: 'ChatMessage',
            text: visibleText,
            sender: senderId,
            attachments: undefined
        };
    }

    private async loadAvailableModels(): Promise<void> {
        // Load models from configuration or external source
        // This is a placeholder - actual implementation would load from LLM service
    }

    private async setupMessageListener(): Promise<void> {
        // Set up listener for messages in AI topics
        // This would integrate with ChannelManager.onUpdated
    }
}