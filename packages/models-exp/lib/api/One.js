import ChatApi from './subApis/ChatApi.js';
import Models from './utils/Models.js';
import LeuteApi from './subApis/LeuteApi.js';
import DataApi from './subApis/DataApi.js';
import InternetOfPeopleApi from './subApis/InternetOfPeopleApi.js';
import InternetOfMeApi from './subApis/InternetOfMeApi.js';
import TrustApi from './subApis/TrustApi.js';
import AIApi from './subApis/AIApi.js';
import GroupApi from './subApis/GroupApi.js';
export default class One {
    api = {};
    models;
    /**
     * Constructor for the One API
     * @param config - The configuration for the One API
     */
    constructor(config) {
        // Setup models
        this.models = new Models(config.commServerUrl, config.externalModels, config.connectionsModelConfig);
    }
    /**
     * Initialize the One API
     */
    async init(config) {
        // Initialize models
        await this.models.init(config);
        // Initialize APIs
        for (const api of Object.values(this.api)) {
            if (hasInitMethod(api)) {
                await api.init(config);
            }
        }
    }
    /**
     * Shutdown the One API
     */
    async shutdown() {
        this.models.state.assertCurrentState('Initialised');
        for (const api of Object.values(this.api)) {
            if (hasShutdownMethod(api)) {
                await api.shutdown();
            }
        }
        await this.models.shutdown();
        this.models.state.triggerEvent('shutdown');
    }
    /**
     * Get the models
     * Note: avoid using. Will be removed/reworked in the future.
     * @returns The models
     */
    getModels() {
        this.models.state.assertCurrentState('Initialised');
        return this.models;
    }
    /**
     * Get the Chat API
     */
    chat() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.chatApi === undefined) {
            this.api.chatApi = new ChatApi(this, this.models);
        }
        return this.api.chatApi;
    }
    /**
     * Get the Leute API
     */
    leute() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.leuteApi === undefined) {
            this.api.leuteApi = new LeuteApi(this, this.models);
        }
        return this.api.leuteApi;
    }
    data() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.dataApi === undefined) {
            this.api.dataApi = new DataApi(this, this.models);
        }
        return this.api.dataApi;
    }
    internetOfPeople() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.internetOfPeopleApi === undefined) {
            this.api.internetOfPeopleApi = new InternetOfPeopleApi(this, this.models);
        }
        return this.api.internetOfPeopleApi;
    }
    internetOfMe() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.internetOfMeApi === undefined) {
            this.api.internetOfMeApi = new InternetOfMeApi(this, this.models);
        }
        return this.api.internetOfMeApi;
    }
    trust() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.trustApi === undefined) {
            this.api.trustApi = new TrustApi(this, this.models);
        }
        return this.api.trustApi;
    }
    /**
     * Get the AI API for AI assistant functionality
     */
    ai() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.aiApi === undefined) {
            this.api.aiApi = new AIApi(this, this.models);
        }
        return this.api.aiApi;
    }
    /**
     * Get the Group API for group management and attestation
     */
    group() {
        this.models.state.assertCurrentState('Initialised');
        if (this.api.groupApi === undefined) {
            this.api.groupApi = new GroupApi(this, this.models);
        }
        return this.api.groupApi;
    }
}
/**
 * Check if the object has a shutdown method
 * @param obj - The object to check
 * @returns True if the object has a shutdown method, false otherwise
 */
function hasShutdownMethod(obj) {
    return typeof obj === 'object' && obj !== null && 'shutdown' in obj;
}
/**
 * Check if the API has an init method
 * @param obj - The object to check
 * @returns True if the object has an init method, false otherwise
 */
function hasInitMethod(obj) {
    return typeof obj === 'object' && obj !== null && 'init' in obj;
}
//# sourceMappingURL=One.js.map