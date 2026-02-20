import {ensurePublicKey} from '@refinio/one.core-exp/lib/crypto/encryption.js';
import type {PublicKey} from '@refinio/one.core-exp/lib/crypto/encryption.js';
import type {CryptoApi} from '@refinio/one.core-exp/lib/crypto/CryptoApi.js';
import {createCryptoApiFromDefaultKeys} from '@refinio/one.core-exp/lib/keychain/keychain.js';
import {createMessageBus} from '@refinio/one.core-exp/lib/message-bus.js';
import type {Instance} from '@refinio/one.core-exp/lib/recipes.js';
import type {Person} from '@refinio/one.core-exp/lib/recipes.js';
import {createRandomString} from '@refinio/one.core-exp/lib/system/crypto-helpers.js';
import type {HexString} from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import {
    hexToUint8Array,
    isHexString,
    uint8arrayToHexString
} from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import type {SHA256IdHash} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {countEnumerableProperties} from '@refinio/one.core-exp/lib/util/type-checks.js';
import {isObject, isString} from '@refinio/one.core-exp/lib/util/type-checks-basic.js';
import type Connection from '../Connection/Connection.js';
import {
    sendPeerMessage,
    waitForPeerMessage
} from './protocols/CommunicationInitiationProtocolMessages.js';
import {connectToInstance} from './protocols/ConnectToInstance.js';
import {
    convertIdentityToProfile,
    convertOneInstanceEndpointToIdentity
} from '../IdentityExchange.js';
import {getLocalInstanceOfPerson} from '../instance.js';
import {OEvent} from '../OEvent.js';
import type LeuteModel from '../../models/Leute/LeuteModel.js';
import IncomingConnectionManager from './IncomingConnectionManager.js';
import {sync} from './protocols/Sync.js';
import {verifyAndExchangePersonId} from './protocols/ExchangePersonIds.js';
import {exchangeInstanceIdObjects} from './protocols/ExchangeInstanceIds.js';

const MessageBus = createMessageBus('PairingManager');

/**
 * This is the information that needs to be transmitted securely to the device that shall be paired
 */
export type Invitation = {
    token: string; // This is a secret, that gives the other person the authority
    publicKey: HexString; // Public key of the other instance
    url: string; // How to contact the other instance
};

/**
 * Checks if the given parameter is a `PairingInformation` object
 * @param thing
 * @returns {boolean}
 */
export function isInvitation(thing: unknown): thing is Invitation {
    return (
        isObject(thing) &&
        isString(thing.token) &&
        isHexString(thing.publicKey) &&
        isString(thing.url) &&
        countEnumerableProperties(thing) === 3
    );
}

/**
 * This type holds the data associated with an authentication token for pairing
 */
type ActiveInvitation = {
    token: string;
    localPersonId: SHA256IdHash<Person>;
    expirationTimeoutHandle: ReturnType<typeof setTimeout>;
};

/**
 * Listener state for tracking pairing listener lifecycle
 */
type ListenerState = 'stopped' | 'starting' | 'listening';

/**
 * Info about the active listener
 */
type ListenerInfo = {
    publicKey: HexString;
    cryptoApi: CryptoApi;
    personId: SHA256IdHash<Person>;
    instanceId: SHA256IdHash<Instance>;
    stop: () => Promise<void>;
};

/**
 * Callback for handling key mismatch during connection.
 * Returns true to proceed (skip key comparison), false to abort.
 */
export type KeyMismatchHandler = (
    remotePersonId: string,
    message: string
) => Promise<boolean>;

/**
 * PairingManager - Handles device pairing with demand-driven listener management.
 *
 * This manager owns its listener lifecycle. When createInvitation() is called,
 * it ensures a listener is active before returning the invitation. This eliminates
 * race conditions and makes the pairing flow deterministic.
 *
 * Flow:
 * 1. createInvitation() called
 * 2. ensureListening() checks/starts listener
 * 3. Listener confirmed active
 * 4. Invitation created with listener's publicKey
 * 5. Remote device connects using invitation
 * 6. acceptInvitation() handles the connection
 */
export default class PairingManager {
    /**
     * Event is emitted when the one time authentication was successful.
     */
    public readonly onPairingSuccess = new OEvent<
        (
            initiatedLocally: boolean,
            localPersonId: SHA256IdHash<Person>,
            localInstanceId: SHA256IdHash<Instance>,
            remotePersonId: SHA256IdHash<Person>,
            remoteInstanceId: SHA256IdHash<Instance>,
            token: string
        ) => void
    >();

    /**
     * Optional callback for handling key mismatch errors.
     * If set and returns true, the connection will proceed with skipLocalKeyCompare.
     */
    public onKeyMismatch?: KeyMismatchHandler;

    public inviteExpirationDurationInMs: number;

    private readonly leuteModel: LeuteModel;
    private readonly activeInvitations: Map<string, ActiveInvitation>;
    private readonly commServerUrl: string;

    /**
     * Tracks completed pairings to ensure idempotency.
     * Multiple transports may complete pairing for the same token - we only emit once.
     */
    private readonly completedPairings: Map<string, number> = new Map();

    // Listener management - PairingManager owns its listener and handles pairing connections directly
    private readonly incomingConnectionManager: IncomingConnectionManager;
    private listenerState: ListenerState = 'stopped';
    private listenerInfo: ListenerInfo | null = null;
    private listenerPromise: Promise<ListenerInfo> | null = null;
    private disconnectConnectionHandler: (() => void) | null = null;

    /**
     * @param leuteModel - The Leute model for identity management
     * @param inviteExpirationDurationInMs - How long invitations are valid
     * @param commServerUrl - The communication server URL for listening
     * @param incomingConnectionManager - Optional shared IncomingConnectionManager. If provided,
     * CHUM spare connections will be pre-warmed during pairing to eliminate connection delay.
     */
    constructor(
        leuteModel: LeuteModel,
        inviteExpirationDurationInMs: number,
        commServerUrl: string,
        incomingConnectionManager?: IncomingConnectionManager
    ) {
        this.leuteModel = leuteModel;
        this.activeInvitations = new Map<string, ActiveInvitation>();
        this.inviteExpirationDurationInMs = inviteExpirationDurationInMs;
        this.commServerUrl = commServerUrl;

        // Use shared IncomingConnectionManager if provided, otherwise create own
        this.incomingConnectionManager = incomingConnectionManager ?? new IncomingConnectionManager();

        // Enable debug logging for pairing events
        this.onPairingSuccess.enableDebug(true);
        console.log('[PairingManager] Created with demand-driven listener management');
    }

    /**
     * Creates an invitation for pairing.
     *
     * This is the main entry point. It ensures the listener is active before
     * creating the invitation, guaranteeing the publicKey in the invitation
     * has an active listener.
     *
     * @param myPersonId - Optional specific identity to use
     * @param token - Optional pre-generated token
     * @returns The invitation with token, publicKey, and url
     */
    public async createInvitation(
        myPersonId?: SHA256IdHash<Person>,
        token?: string
    ): Promise<Invitation> {
        // 1. Ensure listener is active - this drives the whole flow
        const listener = await this.ensureListening(myPersonId);

        // 2. Generate token if not provided
        if (token === undefined) {
            token = await createRandomString();
        }

        // 3. Track the invitation
        const mapKey = token;
        this.activeInvitations.set(mapKey, {
            token,
            localPersonId: listener.personId,
            expirationTimeoutHandle: setTimeout(
                () => this.activeInvitations.delete(mapKey),
                this.inviteExpirationDurationInMs
            )
        });

        console.log(`[PairingManager] Created invitation with publicKey ${listener.publicKey.substring(0, 16)}...`);

        // 4. Return invitation using listener's actual publicKey
        return {
            token: token,
            publicKey: listener.publicKey,
            url: this.commServerUrl
        };
    }

    /**
     * Ensure the pairing listener is active. Idempotent.
     *
     * - If already listening: returns immediately
     * - If starting: waits for existing start to complete
     * - If stopped: starts the listener
     *
     * @param personId - Optional specific identity to use
     * @returns Info about the active listener
     */
    private async ensureListening(personId?: SHA256IdHash<Person>): Promise<ListenerInfo> {
        // Fast path: already listening
        if (this.listenerState === 'listening' && this.listenerInfo) {
            return this.listenerInfo;
        }

        // Already starting: wait for it
        if (this.listenerState === 'starting' && this.listenerPromise) {
            return this.listenerPromise;
        }

        // Need to start: do it once
        this.listenerState = 'starting';
        this.listenerPromise = this.startListener(personId);

        try {
            this.listenerInfo = await this.listenerPromise;
            this.listenerState = 'listening';
            return this.listenerInfo;
        } catch (error) {
            this.listenerState = 'stopped';
            this.listenerPromise = null;
            throw error;
        }
    }

    /**
     * Start the pairing listener.
     *
     * @param personId - Optional specific identity to use
     * @returns Info about the started listener
     */
    private async startListener(personId?: SHA256IdHash<Person>): Promise<ListenerInfo> {
        console.log('[PairingManager] Starting pairing listener...');

        // Get identity - fail clearly if missing
        if (personId === undefined) {
            personId = await this.leuteModel.myMainIdentity();
        }
        if (!personId) {
            throw new Error('[PairingManager] Cannot start listener: no identity exists');
        }

        // Get local instance and crypto keys
        const instanceId = await getLocalInstanceOfPerson(personId);
        const cryptoApi = await createCryptoApiFromDefaultKeys(instanceId);
        const publicKey = uint8arrayToHexString(cryptoApi.publicEncryptionKey) as HexString;

        console.log(`[PairingManager] Starting listener for publicKey ${publicKey.substring(0, 16)}...`);

        // Register connection handler BEFORE starting listener
        this.disconnectConnectionHandler = this.incomingConnectionManager.onConnection(
            (conn, localPublicKey, remotePublicKey, listenerId, groupName) => {
                // Only handle pairing connections
                if (groupName === 'pairing') {
                    this.handleIncomingConnection(
                        conn,
                        localPublicKey,
                        remotePublicKey,
                        personId!,
                        instanceId
                    ).catch(error => {
                        console.error('[PairingManager] Error handling incoming connection:', error);
                        conn.close(error.message);
                    });
                }
            }
        );

        // Start listening on commserver for pairing
        const stopFn = await this.incomingConnectionManager.listenForCommunicationServerConnections(
            this.commServerUrl,
            cryptoApi,
            'pairing'
        );

        console.log(`[PairingManager] ✅ Pairing listener active on ${this.commServerUrl}`);

        return {
            publicKey,
            cryptoApi,
            personId,
            instanceId,
            stop: stopFn
        };
    }

    /**
     * Handle an incoming pairing connection.
     */
    private async handleIncomingConnection(
        conn: Connection,
        localPublicKey: PublicKey,
        remotePublicKey: PublicKey,
        localPersonId: SHA256IdHash<Person>,
        localInstanceId: SHA256IdHash<Instance>
    ): Promise<void> {
        console.log(`[PairingManager] Incoming connection ${conn.id}`);

        try {
            // Group name already read by IncomingConnectionManager
            // Sync step
            await sync(conn, false);

            // Verify and exchange person IDs
            // If key mismatch occurs and user approves, retry with skipLocalKeyCompare
            let personInfo;
            try {
                personInfo = await verifyAndExchangePersonId(
                    this.leuteModel,
                    conn,
                    localPersonId,
                    false,
                    undefined,
                    false // Don't skip key comparison initially
                );
            } catch (keyError: any) {
                // Check if this is a key mismatch error and we have a handler
                if (keyError.message === 'Key does not match your previous visit' && this.onKeyMismatch) {
                    console.log(`[PairingManager] Key mismatch detected, asking user for confirmation...`);

                    const shouldProceed = await this.onKeyMismatch(
                        'unknown', // We don't have the personId yet at this point
                        'The remote peer\'s encryption key has changed since your last connection. ' +
                        'This could indicate: (1) The peer reinstalled the app or changed devices, ' +
                        '(2) You cleared your local storage, or (3) A potential security issue (man-in-the-middle). ' +
                        'Do you want to trust this new key and proceed?'
                    );

                    if (shouldProceed) {
                        console.log(`[PairingManager] User approved key change, retrying with skipLocalKeyCompare...`);
                        // Need to re-sync since we're on a new attempt
                        await sync(conn, false);
                        personInfo = await verifyAndExchangePersonId(
                            this.leuteModel,
                            conn,
                            localPersonId,
                            false,
                            undefined,
                            true // Skip key comparison on retry
                        );
                    } else {
                        console.log(`[PairingManager] User rejected key change, aborting connection`);
                        throw new Error('Connection rejected: user declined to trust changed key');
                    }
                } else {
                    throw keyError;
                }
            }

            // Exchange instance IDs
            const instanceInfo = await exchangeInstanceIdObjects(conn, localInstanceId);

            // Now run the pairing protocol
            await this.acceptInvitation(
                conn,
                localPersonId,
                localInstanceId,
                personInfo.personId,
                instanceInfo.remoteInstanceId
            );

            // Close the pairing connection - CHUM will create dedicated connection
            console.log(`[PairingManager] Pairing complete, closing connection ${conn.id}`);
            conn.close('Pairing complete - CHUM will use dedicated connection');
        } catch (error) {
            console.error(`[PairingManager] Connection ${conn.id} failed:`, error);
            conn.close(error.message);
        }
    }

    /**
     * Connect to a remote device using an invitation.
     *
     * This is called by the device accepting an invitation (scanning QR code).
     *
     * @param invitation - The invitation from the remote device
     * @param myPersonId - Optional specific identity to use
     * @param options - Connection options
     * @param options.skipLocalKeyCompare - If true, skip key comparison check (use when user confirms override)
     */
    public async connectUsingInvitation(
        invitation: Invitation,
        myPersonId?: SHA256IdHash<Person>,
        options?: { skipLocalKeyCompare?: boolean }
    ): Promise<void> {
        let conn;
        let instanceInfo;

        try {
            const result = await connectToInstance(
                invitation.url,
                ensurePublicKey(hexToUint8Array(invitation.publicKey)),
                this.leuteModel,
                'pairing',
                myPersonId,
                { skipLocalKeyCompare: options?.skipLocalKeyCompare }
            );
            conn = result.conn;
            instanceInfo = result.instanceInfo;
        } catch (keyError: any) {
            // Check if this is a key mismatch error and we have a handler
            if (keyError.message === 'Key does not match your previous visit' && this.onKeyMismatch && !options?.skipLocalKeyCompare) {
                console.log(`[PairingManager] Key mismatch on outgoing connection, asking user for confirmation...`);

                const shouldProceed = await this.onKeyMismatch(
                    'unknown',
                    'The remote peer\'s encryption key has changed since your last connection. ' +
                    'This could indicate: (1) The peer reinstalled the app or changed devices, ' +
                    '(2) You cleared your local storage, or (3) A potential security issue (man-in-the-middle). ' +
                    'Do you want to trust this new key and proceed?'
                );

                if (shouldProceed) {
                    console.log(`[PairingManager] User approved key change, retrying with skipLocalKeyCompare...`);
                    const result = await connectToInstance(
                        invitation.url,
                        ensurePublicKey(hexToUint8Array(invitation.publicKey)),
                        this.leuteModel,
                        'pairing',
                        myPersonId,
                        { skipLocalKeyCompare: true }
                    );
                    conn = result.conn;
                    instanceInfo = result.instanceInfo;
                } else {
                    console.log(`[PairingManager] User rejected key change, aborting connection`);
                    throw new Error('Connection rejected: user declined to trust changed key');
                }
            } else {
                throw keyError;
            }
        }

        try {
            MessageBus.send('log', `${conn.id}: connectUsingInvitation: startPairingProtocol`);

            // Send the authentication token
            sendPeerMessage(conn, {
                command: 'authentication_token',
                token: invitation.token
            });

            // Wait for remote identity
            const remoteIdentity = (await waitForPeerMessage(conn, 'identity')).obj;
            const remoteProfile = await convertIdentityToProfile(remoteIdentity);

            if (remoteProfile.loadedVersion) {
                await this.leuteModel.trust.certify('TrustKeysCertificate', {
                    profile: remoteProfile.loadedVersion
                });
            }

            // Send my own identity
            const oneInstanceEndpoints = await this.leuteModel.getMyLocalEndpoints(myPersonId);
            if (oneInstanceEndpoints.length === 0) {
                throw new Error(
                    'Cannot exchange identity, the main profile does not contain a OneInstanceEndpoint'
                );
            }

            sendPeerMessage(conn, {
                command: 'identity',
                obj: await convertOneInstanceEndpointToIdentity(oneInstanceEndpoints[0])
            });

            MessageBus.send(
                'log',
                `${conn.id}: connectUsingInvitation: startPairingProtocol - success`
            );

            // Check if this pairing already completed (idempotency)
            if (this.completedPairings.has(invitation.token)) {
                console.log(`[PairingManager] ⏭️ Pairing already completed for token ${invitation.token.substring(0, 20)}...`);
            } else {
                this.completedPairings.set(invitation.token, Date.now());

                console.log(`[PairingManager] 🔔 EMIT onPairingSuccess (connectUsingInvitation side)`);
                await this.onPairingSuccess.emitAll(
                    true,
                    oneInstanceEndpoints[0].personId,
                    oneInstanceEndpoints[0].instanceId,
                    remoteProfile.personId,
                    instanceInfo.remoteInstanceId,
                    invitation.token
                );
                console.log(`[PairingManager] ✅ onPairingSuccess handlers completed`);
            }

            console.log(`[PairingManager] Pairing complete, closing pairing connection`);
            conn.close('Pairing complete - CHUM will use dedicated connection');
        } catch (e) {
            conn.close(e.message);
            throw e;
        }
    }

    /**
     * Accept an incoming pairing connection (verify token and exchange identities).
     *
     * @param conn - The connection from the remote device
     * @param localPersonId - Local person ID
     * @param localInstanceId - Local instance ID
     * @param remotePersonId - Remote person ID (from identity exchange)
     * @param remoteInstanceId - Remote instance ID (from identity exchange)
     */
    public async acceptInvitation(
        conn: Connection,
        localPersonId: SHA256IdHash<Person>,
        localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        remoteInstanceId: SHA256IdHash<Instance>
    ): Promise<void> {
        MessageBus.send('log', `${conn.id}: acceptInvitation: startPairingProtocol`);

        // Wait for the authentication token
        const pairingToken = await waitForPeerMessage(conn, 'authentication_token');

        // Verify the auth token
        const authData = this.activeInvitations.get(pairingToken.token);
        if (authData === undefined) {
            throw new Error('Authentication token is not existing.');
        }

        // Verify the token was generated for this person
        if (authData.localPersonId !== localPersonId) {
            throw new Error('The authentication token was not generated for the requested person.');
        }

        // Send my own identity
        const oneInstanceEndpoints = await this.leuteModel.getMyLocalEndpoints(localPersonId);
        if (oneInstanceEndpoints.length === 0) {
            throw new Error(
                'Cannot exchange identity, the main profile does not contain a OneInstanceEndpoint'
            );
        }
        sendPeerMessage(conn, {
            command: 'identity',
            obj: await convertOneInstanceEndpointToIdentity(oneInstanceEndpoints[0])
        });

        // Wait for remote identity
        const remoteIdentity = (await waitForPeerMessage(conn, 'identity')).obj;
        const remoteProfile = await convertIdentityToProfile(remoteIdentity);

        if (remoteProfile.loadedVersion) {
            await this.leuteModel.trust.certify('TrustKeysCertificate', {
                profile: remoteProfile.loadedVersion
            });
        }

        // Remove the one-time token
        clearTimeout(authData.expirationTimeoutHandle);
        this.activeInvitations.delete(pairingToken.token);

        MessageBus.send('log', `${conn.id}: acceptInvitation: startPairingProtocol - success`);

        // Check if this pairing already completed (idempotency)
        if (this.completedPairings.has(pairingToken.token)) {
            console.log(`[PairingManager] ⏭️ Pairing already completed for token ${pairingToken.token.substring(0, 20)}...`);
        } else {
            this.completedPairings.set(pairingToken.token, Date.now());

            console.log(`[PairingManager] 🔔 EMIT onPairingSuccess (acceptInvitation side)`);
            await this.onPairingSuccess.emitAll(
                false,
                localPersonId,
                localInstanceId,
                remotePersonId,
                remoteInstanceId,
                pairingToken.token
            );
            console.log(`[PairingManager] ✅ onPairingSuccess handlers completed`);
        }

        console.log(`[PairingManager] Pairing accepted`);
    }

    /**
     * Invalidate a specific invitation.
     */
    public invalidateInvitation(invitation: Invitation): void {
        this.activeInvitations.delete(invitation.token);
    }

    /**
     * Invalidate all active invitations.
     */
    public invalidateAllInvitations(): void {
        this.activeInvitations.clear();
    }

    /**
     * Stop the pairing listener.
     */
    public async stopListener(): Promise<void> {
        if (this.listenerInfo) {
            console.log('[PairingManager] Stopping listener...');
            await this.listenerInfo.stop();
            this.listenerInfo = null;
        }
        if (this.disconnectConnectionHandler) {
            this.disconnectConnectionHandler();
            this.disconnectConnectionHandler = null;
        }
        this.listenerState = 'stopped';
        this.listenerPromise = null;
    }

    /**
     * Shutdown the PairingManager.
     */
    public async shutdown(): Promise<void> {
        this.invalidateAllInvitations();
        await this.stopListener();
        await this.incomingConnectionManager.shutdown();
        console.log('[PairingManager] Shutdown complete');
    }
}
