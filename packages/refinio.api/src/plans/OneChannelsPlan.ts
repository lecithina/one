/**
 * ONE Channels Plan
 *
 * Platform-agnostic handler for ONE.models Channel operations.
 * Exposes channel management.
 */

import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type { SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core-exp/lib/recipes.js';

/**
 * ONE Channels Plan
 *
 * Universal channel operations
 */
export class OneChannelsPlan {
  constructor(private channelManager: ChannelManager) {}

  /**
   * Create a channel with participants
   */
  async createChannel(params: {
    participants: SHA256IdHash<Person>[];
    owner?: SHA256IdHash<Person> | null;
  }) {
    return await this.channelManager.createChannel(
      params.participants,
      params.owner
    );
  }

  /**
   * Create channel with group
   */
  async createChannelWithGroup(params: {
    groupName: string;
    participants: SHA256IdHash<Person>[];
    owner?: SHA256IdHash<Person> | null;
  }) {
    return await this.channelManager.createChannelWithGroup(
      params.groupName,
      params.participants,
      params.owner
    );
  }

  /**
   * List channels with optional filters
   */
  async listChannels(params?: {
    owner?: SHA256IdHash<Person>;
    participant?: SHA256IdHash<Person>;
  }) {
    return await this.channelManager.channels(params);
  }

  /**
   * Get matching channel infos
   */
  async getMatchingChannelInfos(params?: {
    owner?: SHA256IdHash<Person>;
    participant?: SHA256IdHash<Person>;
  }) {
    return await this.channelManager.getMatchingChannelInfos(params);
  }

  /**
   * Get objects from channels
   */
  async getObjects(params?: {
    channelInfoIdHash?: SHA256IdHash<any>;
    owner?: SHA256IdHash<Person>;
  }) {
    return await this.channelManager.getObjects(params);
  }
}
