import ChatApi from './subApis/ChatApi.js';
import type { OneApi, OneApiCreateConfig, OneApiInitConfig } from './utils/types.js';
import Models from './utils/Models.js';
import LeuteApi from './subApis/LeuteApi.js';
import DataApi from './subApis/DataApi.js';
import InternetOfPeopleApi from './subApis/InternetOfPeopleApi.js';
import InternetOfMeApi from './subApis/InternetOfMeApi.js';
import TrustApi from './subApis/TrustApi.js';
import AIApi from './subApis/AIApi.js';
import GroupApi from './subApis/GroupApi.js';
export default class One implements OneApi {
    private api;
    private models;
    /**
     * Constructor for the One API
     * @param config - The configuration for the One API
     */
    constructor(config: OneApiCreateConfig);
    /**
     * Initialize the One API
     */
    init(config?: OneApiInitConfig): Promise<void>;
    /**
     * Shutdown the One API
     */
    shutdown(): Promise<void>;
    /**
     * Get the models
     * Note: avoid using. Will be removed/reworked in the future.
     * @returns The models
     */
    getModels(): Models;
    /**
     * Get the Chat API
     */
    chat(): ChatApi;
    /**
     * Get the Leute API
     */
    leute(): LeuteApi;
    data(): DataApi;
    internetOfPeople(): InternetOfPeopleApi;
    internetOfMe(): InternetOfMeApi;
    trust(): TrustApi;
    /**
     * Get the AI API for AI assistant functionality
     */
    ai(): AIApi;
    /**
     * Get the Group API for group management and attestation
     */
    group(): GroupApi;
}
//# sourceMappingURL=One.d.ts.map