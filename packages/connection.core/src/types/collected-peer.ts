/**
 * CollectedPeer - Extended discovery result with profile info and trust level
 *
 * Extends PeerIdentity with ONE.core integration for verified peers.
 */

import type { PeerIdentity } from './platform-interfaces.js';
import type { TrustLevel } from './connection-types.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core-exp/lib/util/type-checks.js';

// Forward declarations to avoid circular imports
type Profile = { $type$: 'Profile'; [key: string]: unknown };
type Person = { $type$: 'Person'; [key: string]: unknown };

/**
 * A peer collected via discovery with verified identity.
 * Extends PeerIdentity with ONE.core profile integration.
 */
export interface CollectedPeer extends PeerIdentity {
  /** ONE.core profile hash (set after successful handshake) */
  profile?: SHA256Hash<Profile>;

  /** Person ID from profile */
  personId?: SHA256IdHash<Person>;

  /** Is this person already known (existing contact)? */
  isKnownPerson: boolean;

  /** Current trust level (starts at 'low' after handshake) */
  trustLevel: TrustLevel;

  /** Handshake verification status */
  handshakeStatus: 'pending' | 'verified' | 'failed';

  /** Error message if handshake failed */
  handshakeError?: string;
}

/**
 * Events emitted by DiscoveryCollectionService
 */
export type DiscoveryCollectionEvent =
  | 'peerCollected'
  | 'knownPersonNewDevice'
  | 'peerLost'
  | 'handshakeFailed';

/**
 * Event handler types
 */
export interface DiscoveryCollectionEventHandlers {
  peerCollected: (peer: CollectedPeer) => void;
  knownPersonNewDevice: (peer: CollectedPeer) => void;
  peerLost: (peerId: string) => void;
  handshakeFailed: (peerId: string, error: string) => void;
}
