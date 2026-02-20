/**
 * ONE Connection Plan
 *
 * Platform-agnostic Plan for connection establishment and contact management.
 * Uses ConnectionsModel for pairing and LeuteModel for contacts.
 */

import { connectToInstance } from '@refinio/one.models-exp/lib/misc/ConnectionEstablishment/protocols/ConnectToInstance.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type { PublicKey } from '@refinio/one.core-exp/lib/crypto/encryption.js';
import type { HexString } from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import { hexToUint8Array } from '@refinio/one.core-exp/lib/util/arraybuffer-to-and-from-hex-string.js';
import { handleNewConnection } from '../helpers/ContactCreationHelper.js';
import { grantAccessRightsAfterPairing } from '../helpers/AccessRightsHelper.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

/**
 * ONE Connection Plan
 *
 * Connection establishment and contact management
 */
export class OneConnectionPlan {
  private leuteModel: LeuteModel;
  private connectionsModel: ConnectionsModel;
  private channelManager?: ChannelManager;

  constructor(
    leuteModel: LeuteModel,
    connectionsModel: ConnectionsModel,
    channelManager?: ChannelManager
  ) {
    this.leuteModel = leuteModel;
    this.connectionsModel = connectionsModel;
    this.channelManager = channelManager;
  }

  /**
   * Connect to a remote instance directly
   *
   * @param websocketUrl - WebSocket URL of the remote instance
   * @param remotePublicKey - Remote instance public key (hex string)
   * @param connectionGroupName - Connection group name (default: 'default-connection-group')
   */
  async connectDirect(
    websocketUrl: string,
    remotePublicKey: string,
    connectionGroupName = 'default-connection-group'
  ) {
    const remotePublicKeyBytes = hexToUint8Array(remotePublicKey as HexString);
    const pubKey = remotePublicKeyBytes as unknown as PublicKey;

    const connectionInfo = await connectToInstance(
      websocketUrl,
      pubKey,
      this.leuteModel,
      connectionGroupName
    );

    // Create contact for the remote person
    await handleNewConnection(connectionInfo.personInfo.personId, this.leuteModel);

    return {
      localInstanceId: connectionInfo.instanceInfo.localInstanceId,
      remoteInstanceId: connectionInfo.instanceInfo.remoteInstanceId,
      personId: connectionInfo.personInfo.personId,
      isNewPerson: connectionInfo.personInfo.isNew
    };
  }

  /**
   * Connect using an IOP invite
   *
   * Uses the callback pattern to wait for pairing success.
   *
   * @param url - CommServer WebSocket URL
   * @param publicKey - Remote public key (hex string)
   * @param token - Pairing token
   * @param timeoutMs - Timeout in milliseconds (default: 60000)
   */
  async connectWithInvite(
    url: string,
    publicKey: string,
    token: string,
    timeoutMs = 60000
  ) {
    const invitation = {
      url,
      publicKey: publicKey as HexString,
      token
    };

    // Wait for pairing success callback
    const pairingInfo = await new Promise<{
      localPersonId: SHA256IdHash<any>;
      localInstanceId: SHA256IdHash<any>;
      remotePersonId: SHA256IdHash<any>;
      remoteInstanceId: SHA256IdHash<any>;
    }>((resolve, reject) => {
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      let disconnectCallback: (() => void) | null = null;

      const cleanup = () => {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
        if (disconnectCallback) {
          disconnectCallback();
          disconnectCallback = null;
        }
      };

      // Register callback BEFORE initiating connection
      disconnectCallback = this.connectionsModel.pairing.onPairingSuccess(
        async (
          _initiatedLocally: boolean,
          localPersonId: SHA256IdHash<any>,
          localInstanceId: SHA256IdHash<any>,
          remotePersonId: SHA256IdHash<any>,
          remoteInstanceId: SHA256IdHash<any>,
          _token: string
        ) => {
          cleanup();
          resolve({ localPersonId, localInstanceId, remotePersonId, remoteInstanceId });
        }
      );

      timeoutHandle = setTimeout(() => {
        cleanup();
        reject(new Error(`Pairing timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      this.connectionsModel.pairing.connectUsingInvitation(invitation).catch((error) => {
        cleanup();
        reject(new Error(`Failed to initiate pairing: ${error.message}`));
      });
    });

    // Create contact and grant access rights
    await handleNewConnection(pairingInfo.remotePersonId, this.leuteModel);
    await grantAccessRightsAfterPairing(
      pairingInfo.remotePersonId,
      this.leuteModel,
      this.channelManager
    );

    return {
      localInstanceId: pairingInfo.localInstanceId,
      remoteInstanceId: pairingInfo.remoteInstanceId,
      personId: pairingInfo.remotePersonId
    };
  }

  /**
   * Create an invitation for pairing
   */
  async createInvite() {
    const invitation = await this.connectionsModel.pairing.createInvitation();
    return {
      url: invitation.url,
      publicKey: invitation.publicKey,
      token: invitation.token
    };
  }

  /**
   * List active connections
   */
  listConnections() {
    const connections = this.connectionsModel.connectionsInfo();
    return connections.map((conn: any) => ({
      connectionId: conn.id,
      remotePersonId: conn.remotePersonId,
      remoteInstanceId: conn.remoteInstanceId,
      isOnline: conn.isOnline,
      established: conn.established
    }));
  }

  /**
   * Get connection status
   */
  getStatus() {
    const connections = this.connectionsModel.connectionsInfo();
    return {
      online: this.connectionsModel.onlineState,
      totalConnections: connections.length,
      activeConnections: connections.filter((c: any) => c.isOnline).length
    };
  }

  /**
   * List all contacts
   *
   * Returns persons we've paired with (excluding ourselves).
   */
  async listContacts() {
    const someones = await this.leuteModel.others();

    return Promise.all(
      someones.map(async (someone) => {
        try {
          const profile = await someone.mainProfile();
          return {
            personId: profile.personId,
            nickname: profile.nickname || null,
            communicationEndpoints:
              profile.communicationEndpoints.length > 0
                ? profile.communicationEndpoints
                : null
          };
        } catch {
          return {
            personId: someone.idHash,
            nickname: null,
            communicationEndpoints: null
          };
        }
      })
    );
  }
}
