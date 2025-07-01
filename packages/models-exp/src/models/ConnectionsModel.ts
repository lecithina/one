import {createMessageBus} from '@refinio/one.core/lib/message-bus.js';
import type {Instance} from '@refinio/one.core/lib/recipes.js';
import {startChumProtocol} from '../misc/ConnectionEstablishment/protocols/Chum.js';
import type {Protocols} from '../misc/ConnectionEstablishment/protocols/CommunicationInitiationProtocolMessages.js';
import type {
    ConnectionInfo,
    ConnectionInfoId
} from '../misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import LeuteConnectionsModule from '../misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import {acceptDebugRequest} from '../misc/ConnectionEstablishment/protocols/Debug.js';
import {OEvent} from '../misc/OEvent.js';
import type {SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Person} from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from './Leute/LeuteModel.js';
import {Model} from './Model.js';
import type Connection from '../misc/Connection/Connection.js';
import PairingManager from '../misc/ConnectionEstablishment/PairingManager.js';
import GroupModel from './Leute/GroupModel.js';
import type { ErrorWithCode } from '@refinio/one.core/lib/errors.js';

const MessageBus = createMessageBus('ConnectionsModel');

// Add comprehensive debug logging for connection handover analysis
MessageBus.send('log', '🔧 [ConnectionsModel] Module loaded - Enhanced debug version');

/**
 * Configuration parameters for the ConnectionsModel
 *
 * TODO: Most of the config values will come from the local instance config
 *       So each instance can decide how it can be reached.
 */
export type ConnectionsModelConfiguration = {
    // #### Incoming connections ####

    // The comm server to use for incoming connections.
    // Default: ws://localhost:8000
    commServerUrl: string;

    // If true accept incoming connections. If not do only outgoing
    // Default: true
    acceptIncomingConnections: boolean;

    // #### Incoming connections - chum workflow settings (incoming) ####

    // If true accept unknown instances of known persons (incoming connections)
    // Default: false
    acceptUnknownInstances: boolean;

    // If true accept unknown instances and unknown persons (incoming connections)
    // Default: false
    acceptUnknownPersons: boolean;

    // #### Incoming connections - One time auth workflow settings (incoming) ####

    // If true allow one time authentication workflows (incoming connections)
    // Default: true
    allowPairing: boolean;

    // If true allow incoming debug requests (See debug protocol)
    // Default: false
    allowDebugRequests: boolean;

    // The amount of time an authentication token is valid (incoming connections)
    // Default: 60000 (1 minute)
    pairingTokenExpirationDuration: number;

    // #### Outgoing connection configuration ####
    // If true automatically establish outgoing connections
    // Default: true
    establishOutgoingConnections: boolean;

    // #### Chum Settings ####

    // If true, then do not start the chum importer for all chum connections - useful for debugging
    // Default: false
    noImport: boolean;

    // If true, then do not start the chum exporter for all chum connections - useful for debugging
    // Default: false
    noExport: boolean;
};

/**
 * This model manages all connections including pairing scenarios etc.
 *
 * The lower levels handle the complete connection establishment based on information found in
 * Leute. This module just executes the correct protocol when a connection was established (e.g.
 * the chum, or the pairing protocol ...)
 *
 * Pairing:
 * Pairing is handled by the PairingManager that can be accessed by ".pairing" on this module.
 */
class ConnectionsModel extends Model {
    /**
     * Event is emitted when state of the connector changes. The emitted value represents the updated state.
     */
    public onOnlineStateChange = new OEvent<(state: boolean) => void>();

    /**
     * Event is emitted when a connection is established or closed.
     */
    public onConnectionsChange = new OEvent<() => void>();

    /**
     * Event is emitted when a connection error occurs.
     */
    public onConnectionError = new OEvent<
        (
            error: ErrorWithCode,
            conn: Connection,
            localPersonId?: SHA256IdHash<Person>,
            localInstanceId?: SHA256IdHash<Instance>,
            remotePersonId?: SHA256IdHash<Person>,
            remoteInstanceId?: SHA256IdHash<Instance>,
            initiatedLocally?: boolean,
            routeGropuId?: string
        ) => void
    >();

    /**
     * Event is emitted when the chum starts.
     */
    public onProtocolStart = new OEvent<
        (
            initiatedLocally: boolean,
            localPersonId: SHA256IdHash<Person>,
            localInstanceId: SHA256IdHash<Instance>,
            remotePersonId: SHA256IdHash<Person>,
            remoteInstanceId: SHA256IdHash<Instance>,
            protocol: Protocols
        ) => void
    >();

    public readonly pairing: PairingManager;

    private readonly config: ConnectionsModelConfiguration;
    private readonly leuteConnectionsModule: LeuteConnectionsModule;
    private readonly leuteModel: LeuteModel;
    private initiallyDisabledGroup: GroupModel | undefined;

    /**
     * Retrieve the online state based on connections to comm servers.
     *
     * If we don't have connections to comm servers, the state will always be true.
     *
     * @returns
     */
    public get onlineState(): boolean {
        const state = this.leuteConnectionsModule.onlineState;
        MessageBus.send('log', `🌐 [ConnectionsModel] Online state requested: ${state}`);
        return state;
    }

    /**
     * Set if new routes are enabled.
     *
     * @param enabled
     */
    set newRoutesEnabled(enabled: boolean) {
        MessageBus.send('log', `🛣️ [ConnectionsModel] Setting newRoutesEnabled: ${enabled}`);
        this.leuteConnectionsModule.newRoutesEnabled = enabled;
    }

    /**
     * Returns if new routes will be enabled.
     */
    get newRoutesEnabled(): boolean {
        const enabled = this.leuteConnectionsModule.newRoutesEnabled;
        MessageBus.send('log', `🛣️ [ConnectionsModel] Getting newRoutesEnabled: ${enabled}`);
        return enabled;
    }

    /**
     * Construct a new instance
     *
     * @param leuteModel
     * @param config
     */
    constructor(leuteModel: LeuteModel, config: Partial<ConnectionsModelConfiguration>) {
        super();
        MessageBus.send('log', '🏗️ [ConnectionsModel] Constructor called with config:', JSON.stringify(config, null, 2));
        
        // Build configuration object by using default values
        this.config = {
            commServerUrl:
                config.commServerUrl === undefined ? 'ws://localhost:8000' : config.commServerUrl,
            acceptIncomingConnections:
                config.acceptIncomingConnections === undefined
                    ? true
                    : config.acceptIncomingConnections,
            acceptUnknownInstances:
                config.acceptUnknownInstances === undefined ? false : config.acceptUnknownInstances,
            acceptUnknownPersons:
                config.acceptUnknownPersons === undefined ? false : config.acceptUnknownPersons,
            allowPairing: config.allowPairing === undefined ? true : config.allowPairing,
            allowDebugRequests:
                config.allowDebugRequests === undefined ? true : config.allowDebugRequests,
            pairingTokenExpirationDuration:
                config.pairingTokenExpirationDuration === undefined
                    ? 60000
                    : config.pairingTokenExpirationDuration,
            establishOutgoingConnections:
                config.establishOutgoingConnections === undefined
                    ? true
                    : config.establishOutgoingConnections,
            noImport: config.noImport === undefined ? false : config.noImport,
            noExport: config.noExport === undefined ? false : config.noExport
        };

        MessageBus.send('log', '⚙️ [ConnectionsModel] Final configuration:', JSON.stringify(this.config, null, 2));

        // Setup / init modules
        this.leuteModel = leuteModel;
        
        const catchAll =
            this.config.allowPairing ||
            this.config.acceptUnknownInstances ||
            this.config.acceptUnknownPersons;
        this.leuteConnectionsModule = new LeuteConnectionsModule(leuteModel, {
            incomingConnectionConfigurations: this.config.acceptIncomingConnections
                ? [{type: 'commserver', url: this.config.commServerUrl, catchAll}]
                : [],
            incomingRoutesGroupIds: this.buildIncomingRouteGroupIds(),
            outgoingRoutesGroupIds: this.config.establishOutgoingConnections ? ['chum'] : [],
            reconnectDelay: 5000
        });
        this.leuteConnectionsModule.onKnownConnection.listen(this.onKnownConnection.bind(this));
        this.leuteConnectionsModule.onUnknownConnection.listen(this.onUnknownConnection.bind(this));

        MessageBus.send('log', '🔗 [ConnectionsModel] LeuteConnectionsModule created');

        // Setup pairing manager
        this.pairing = new PairingManager(
            this.leuteModel,
            this.config.pairingTokenExpirationDuration,
            this.config.commServerUrl
        );

        MessageBus.send('log', '🤝 [ConnectionsModel] PairingManager created');

        // Forward events from LeuteConnectionsModule
        this.leuteConnectionsModule.onOnlineStateChange.listen((state: boolean) => {
            MessageBus.send('log', `🌐 [ConnectionsModel] Online state changed: ${state}`);
            this.onOnlineStateChange.emit(state);
        });

        this.leuteConnectionsModule.onConnectionsChange.listen(() => {
            MessageBus.send('log', '🔄 [ConnectionsModel] Connections changed');
            this.onConnectionsChange.emit();
        });

        MessageBus.send('log', '✅ [ConnectionsModel] Constructor completed successfully');
    }

    /**
     * CRITICAL: Build incoming route group IDs - must include 'pairing' when allowPairing is true
     */
    private buildIncomingRouteGroupIds(): string[] {
        MessageBus.send('log', '🔧 [ConnectionsModel] Building incoming route group IDs...');
        MessageBus.send('log', `   - allowPairing: ${this.config.allowPairing}`);
        MessageBus.send('log', `   - allowDebugRequests: ${this.config.allowDebugRequests}`);
        
        const routeGroups = ['chum']; // Always include chum
        
        if (this.config.allowDebugRequests) {
            routeGroups.push('debug');
            MessageBus.send('log', '   ✅ Added debug route group');
        }
        
        if (this.config.allowPairing) {
            routeGroups.push('pairing');
            MessageBus.send('log', '   ✅ Added pairing route group - pairing protocol ENABLED');
        } else {
            MessageBus.send('log', '   ⚠️ Pairing route group NOT added - pairing protocol DISABLED');
        }
        
        MessageBus.send('log', `🛣️ [ConnectionsModel] Final route groups: [${routeGroups.join(', ')}]`);
        return routeGroups;
    }

    /**
     * Initialize this module.
     */
    async init(blacklistGroup?: GroupModel): Promise<void> {
        MessageBus.send('log', '🚀 [ConnectionsModel] *** INITIALIZATION STARTING ***');
        MessageBus.send('log', `   - Current state: ${this.state.currentState}`);
        MessageBus.send('log', `   - Blacklist group provided: ${!!blacklistGroup}`);
        
        this.state.assertCurrentState('Uninitialised');
        
        MessageBus.send('log', '🔧 [ConnectionsModel] Creating initially disabled group...');
        this.initiallyDisabledGroup = await GroupModel.constructWithNewGroup('initiallyDisabled');
        MessageBus.send('log', `   ✅ Initially disabled group created: ${this.initiallyDisabledGroup.groupIdHash}`);
        
        MessageBus.send('log', '🔗 [ConnectionsModel] Initializing LeuteConnectionsModule...');
        await this.leuteConnectionsModule.init({
            blacklistGroup,
            initiallyDisabledGroup: this.initiallyDisabledGroup
        });
        MessageBus.send('log', '   ✅ LeuteConnectionsModule initialized');
        
        this.state.triggerEvent('init');
        MessageBus.send('log', `   ✅ State changed to: ${this.state.currentState}`);
        
        MessageBus.send('log', '🎉 [ConnectionsModel] *** INITIALIZATION COMPLETED ***');
    }

    /**
     * Shutdown module
     */
    async shutdown(): Promise<void> {
        MessageBus.send('log', '🛑 [ConnectionsModel] *** SHUTDOWN STARTING ***');
        MessageBus.send('log', `   - Current state: ${this.state.currentState}`);
        
        this.state.assertCurrentState('Initialised');
        
        MessageBus.send('log', '🔗 [ConnectionsModel] Shutting down LeuteConnectionsModule...');
        await this.leuteConnectionsModule.shutdown();
        MessageBus.send('log', '   ✅ LeuteConnectionsModule shutdown');
        
        MessageBus.send('log', '🤝 [ConnectionsModel] Invalidating all pairing invitations...');
        this.pairing.invalidateAllInvitations();
        MessageBus.send('log', '   ✅ All invitations invalidated');
        
        this.state.triggerEvent('shutdown');
        MessageBus.send('log', `   ✅ State changed to: ${this.state.currentState}`);
        
        MessageBus.send('log', '🏁 [ConnectionsModel] *** SHUTDOWN COMPLETED ***');
    }

    /**
     * Enable all connections.
     */
    async enableAllConnections(): Promise<void> {
        await this.leuteConnectionsModule.enableAllConnections();
    }

    /**
     * Disable all connections.
     */
    async disableAllConnections(): Promise<void> {
        await this.leuteConnectionsModule.disableAllConnections();
    }

    /**
     * Enable all connections to this person.
     *
     * @param remotePersonId
     * @param localPersonId - If specified only the connections originating from this person are
     * affected.
     */
    async enableConnectionsToPerson(
        remotePersonId: SHA256IdHash<Person>,
        localPersonId?: SHA256IdHash<Person>
    ): Promise<void> {
        if (
            this.initiallyDisabledGroup &&
            this.initiallyDisabledGroup.persons.includes(remotePersonId)
        ) {
            this.initiallyDisabledGroup.persons = this.initiallyDisabledGroup.persons.filter(
                pId => pId !== remotePersonId
            );
            await this.initiallyDisabledGroup.saveAndLoad();
        }
        await this.leuteConnectionsModule.enableConnectionsToPerson(remotePersonId, localPersonId);
    }

    /**
     * Disable all connections to this person.
     *
     * @param remotePersonId
     * @param localPersonId - If specified only the connections originating from this person are
     * affected.
     */
    async disableConnectionsToPerson(
        remotePersonId: SHA256IdHash<Person>,
        localPersonId?: SHA256IdHash<Person>
    ): Promise<void> {
        if (
            this.initiallyDisabledGroup &&
            !this.initiallyDisabledGroup.persons.includes(remotePersonId)
        ) {
            this.initiallyDisabledGroup.persons.push(remotePersonId);
            await this.initiallyDisabledGroup.saveAndLoad();
        }
        await this.leuteConnectionsModule.disableConnectionsToPerson(remotePersonId, localPersonId);
    }

    /**
     * Enable all connections to this instance.
     *
     * @param remoteInstanceId
     * @param localPersonId - If specified only the connections originating from this person are
     * affected.
     */
    async enableConnectionsToInstance(
        remoteInstanceId: SHA256IdHash<Instance>,
        localPersonId?: SHA256IdHash<Person>
    ): Promise<void> {
        await this.leuteConnectionsModule.enableConnectionsToInstance(
            remoteInstanceId,
            localPersonId
        );
    }

    /**
     * Disable all connections to this instance.
     *
     * @param remoteInstanceId
     * @param localPersonId - If specified only the connections originating from this person are
     * affected.
     */
    async disableConnectionsToInstance(
        remoteInstanceId: SHA256IdHash<Instance>,
        localPersonId?: SHA256IdHash<Person>
    ): Promise<void> {
        await this.leuteConnectionsModule.disableConnectionsToInstance(
            remoteInstanceId,
            localPersonId
        );
    }

    /**
     * Returns information about all connections and routes.
     */
    connectionsInfo(filterConnectionInfos?: ConnectionInfoId): ConnectionInfo[] {
        return this.leuteConnectionsModule.connectionsInfo(filterConnectionInfos);
    }

    /**
     * Dumps all information about connections and routes in readable form to console.
     */
    debugDump(header: string = ''): void {
        this.leuteConnectionsModule.debugDump(header);
    }

    // ######## PAIRING ########

    /**
     * This function is called whenever a connection with a known instance was established
     *
     * @param conn
     * @param localPersonId
     * @param localInstanceId
     * @param remotePersonId
     * @param remoteInstanceId
     * @param initiatedLocally
     * @param connectionRoutesGroupName
     */
    private async onKnownConnection(
        conn: Connection,
        localPersonId: SHA256IdHash<Person>,
        localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        remoteInstanceId: SHA256IdHash<Instance>,
        initiatedLocally: boolean,
        connectionRoutesGroupName: string
    ): Promise<void> {
        MessageBus.send('log', `🔗 [ConnectionsModel] ${conn.id}: *** onKnownConnection() CALLED ***`);
        MessageBus.send('log', `   - Route Group: ${connectionRoutesGroupName}`);
        MessageBus.send('log', `   - Initiated Locally: ${initiatedLocally}`);
        MessageBus.send('log', `   - Local Person: ${localPersonId}`);
        MessageBus.send('log', `   - Local Instance: ${localInstanceId}`);
        MessageBus.send('log', `   - Remote Person: ${remotePersonId}`);
        MessageBus.send('log', `   - Remote Instance: ${remoteInstanceId}`);

        try {
            if (connectionRoutesGroupName === 'chum') {
                MessageBus.send('log', `🚀 [ConnectionsModel] ${conn.id}: Starting CHUM protocol...`);
                await startChumProtocol(
                    conn,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId,
                    initiatedLocally,
                    connectionRoutesGroupName,
                    this.onProtocolStart,
                    this.config.noImport,
                    this.config.noExport
                );
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: CHUM protocol completed successfully`);
            } else if (connectionRoutesGroupName === 'pairing') {
                MessageBus.send('log', `🤝 [ConnectionsModel] ${conn.id}: Starting PAIRING protocol...`);
                await this.pairing.acceptInvitation(
                    conn,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId
                );
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: PAIRING protocol completed successfully`);
            } else if (connectionRoutesGroupName === 'debug') {
                MessageBus.send('log', `🐛 [ConnectionsModel] ${conn.id}: Starting DEBUG protocol...`);
                await acceptDebugRequest(conn, remotePersonId);
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: DEBUG protocol completed successfully`);
            } else {
                MessageBus.send('log', `❌ [ConnectionsModel] ${conn.id}: UNSUPPORTED route group: ${connectionRoutesGroupName}`);
                throw new Error(
                    `ConnectionRoutesGroupName ${connectionRoutesGroupName} not supported`
                );
            }
        } catch (e) {
            MessageBus.send('log', `💥 [ConnectionsModel] ${conn.id}: onKnownConnection FAILED - ${e.message}`);
            MessageBus.send('log', `   - Error details: ${e.stack || e}`);
            conn.close(e.toString());
            return;
        }
    }

    /**
     * This function is called whenever a connection with an unknown instance was established
     *
     * @param conn
     * @param localPersonId
     * @param localInstanceId
     * @param remotePersonId
     * @param remoteInstanceId
     * @param initiatedLocally
     * @param connectionRoutesGroupName
     */
    private async onUnknownConnection(
        conn: Connection,
        localPersonId: SHA256IdHash<Person>,
        localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        remoteInstanceId: SHA256IdHash<Instance>,
        initiatedLocally: boolean,
        connectionRoutesGroupName: string
    ): Promise<void> {
        MessageBus.send('log', `❓ [ConnectionsModel] ${conn.id}: *** onUnknownConnection() CALLED ***`);
        MessageBus.send('log', `   - Route Group: ${connectionRoutesGroupName}`);
        MessageBus.send('log', `   - Initiated Locally: ${initiatedLocally}`);
        MessageBus.send('log', `   - Local Person: ${localPersonId}`);
        MessageBus.send('log', `   - Local Instance: ${localInstanceId}`);
        MessageBus.send('log', `   - Remote Person: ${remotePersonId}`);
        MessageBus.send('log', `   - Remote Instance: ${remoteInstanceId}`);
        MessageBus.send('log', `   - Accept Unknown Persons: ${this.config.acceptUnknownPersons}`);

        try {
            // On outgoing connections we try to use the chum protocol
            if (initiatedLocally) {
                MessageBus.send('log', `❌ [ConnectionsModel] ${conn.id}: Locally initiated connections should never be unknown!`);
                // noinspection ExceptionCaughtLocallyJS
                throw new Error('Locally initiated connections should never be unknown.');
            }

            if (connectionRoutesGroupName === 'chum') {
                if (!this.config.acceptUnknownPersons) {
                    MessageBus.send('log', `🚫 [ConnectionsModel] ${conn.id}: Rejecting unknown person - acceptUnknownPersons is false`);
                    throw new Error('Unable to start chum because you are unknown');
                }

                MessageBus.send('log', `🚀 [ConnectionsModel] ${conn.id}: Starting CHUM protocol for UNKNOWN person...`);
                await startChumProtocol(
                    conn,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId,
                    initiatedLocally,
                    connectionRoutesGroupName,
                    this.onProtocolStart,
                    this.config.noImport,
                    this.config.noExport
                );
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: CHUM protocol for unknown person completed successfully`);
            } else if (connectionRoutesGroupName === 'debug') {
                MessageBus.send('log', `🐛 [ConnectionsModel] ${conn.id}: Starting DEBUG protocol for UNKNOWN person...`);
                await acceptDebugRequest(conn, remotePersonId);
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: DEBUG protocol for unknown person completed successfully`);
            } else if (connectionRoutesGroupName === 'pairing') {
                MessageBus.send('log', `🤝 [ConnectionsModel] ${conn.id}: Starting PAIRING protocol for UNKNOWN person...`);
                await this.pairing.acceptInvitation(
                    conn,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId
                );
                MessageBus.send('log', `✅ [ConnectionsModel] ${conn.id}: PAIRING protocol for unknown person completed successfully`);
            } else {
                MessageBus.send('log', `❌ [ConnectionsModel] ${conn.id}: UNSUPPORTED route group for unknown connection: ${connectionRoutesGroupName}`);
                throw new Error(
                    `ConnectionRoutesGroupName ${connectionRoutesGroupName} not supported`
                );
            }
        } catch (e) {
            MessageBus.send('log', `💥 [ConnectionsModel] ${conn.id}: onUnknownConnection FAILED - ${e.message}`);
            MessageBus.send('log', `   - Error details: ${e.stack || e}`);
            conn.close(e.toString());
            return;
        }
    }
}

export default ConnectionsModel;
