/**
 * ONE Crypto Plan
 *
 * Platform-agnostic handler for ONE.core cryptographic operations.
 * Provides hashing and random string generation.
 *
 * Note: For signing and encryption, use the keychain module directly
 * as those operations require access to stored keys.
 */

import { createCryptoHash, createRandomString } from '@refinio/one.core-exp/lib/system/crypto-helpers.js';

/**
 * ONE Crypto Plan
 *
 * Basic cryptographic operations
 */
export class OneCryptoPlan {
  /**
   * Calculate SHA-256 hash of a string
   */
  async hash(data: string) {
    const hashValue = await createCryptoHash(data);
    return { hash: hashValue };
  }

  /**
   * Generate a random string
   */
  async randomString(params: { length?: number; hex?: boolean }) {
    const { length = 64, hex = false } = params;
    const random = await createRandomString(length, hex);
    return { random };
  }
}
