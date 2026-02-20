/**
 * Initialize ONE Platform Plans
 *
 * Registers all core ONE.core and ONE.models Plans.
 * This is the canonical API surface for the ONE platform.
 *
 * Follows ONE first principles:
 * - Plan objects contain method and parameters
 * - Plans are evaluated and results stored in Story objects
 *
 * Used by:
 * - refinio.one (reference CLI/server)
 * - lama.electron (includes LAMA-specific Plans)
 * - Any ONE-based application
 */

import { PlanRegistry, createPlanRegistry } from './PlanRegistry.js';
import { OneStoragePlan } from '../plans/OneStoragePlan.js';
import { OneObjectPlan } from '../plans/OneObjectPlan.js';
import { OneLeutePlan } from '../plans/OneLeutePlan.js';
import { OneChannelsPlan } from '../plans/OneChannelsPlan.js';
import { OneCryptoPlan } from '../plans/OneCryptoPlan.js';
import { OneInstancePlan } from '../plans/OneInstancePlan.js';
import { OneProfilePlan } from '../plans/OneProfilePlan.js';
import { OneRecipePlan } from '../plans/OneRecipePlan.js';
import { OneConnectionPlan } from '../plans/OneConnectionPlan.js';
import { OneGroupPlan } from '../plans/OneGroupPlan.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models-exp/lib/models/ChannelManager.js';
import type ConnectionsModel from '@refinio/one.models-exp/lib/models/ConnectionsModel.js';

export interface OneDependencies {
  leuteModel: LeuteModel;
  channelManager: ChannelManager;
  connectionsModel?: ConnectionsModel;
}

/**
 * Initialize ONE Platform Plans
 *
 * Creates registry with all core ONE operations.
 * Returns registry ready for any transport (stdio, QUIC, REST, IPC).
 */
export function initializeOnePlans(deps: OneDependencies): PlanRegistry {
  const registry = createPlanRegistry();

  // Core ONE Plans
  registry.register('one.storage', new OneStoragePlan(), {
    description: 'ONE.core storage operations',
    version: '1.0.0',
    methods: [
      { name: 'storeVersionedObject', description: 'Store versioned object' },
      { name: 'getObjectByIdHash', description: 'Get latest version by ID hash' },
      { name: 'getVersionedObjectByHash', description: 'Get specific version' },
      { name: 'storeUnversionedObject', description: 'Store unversioned object' },
      { name: 'getUnversionedObject', description: 'Get unversioned object' },
      { name: 'storeBlob', description: 'Store binary data' },
      { name: 'readBlob', description: 'Read binary data' }
    ]
  });

  registry.register('one.object', new OneObjectPlan(), {
    description: 'ONE.core object CRUD operations',
    version: '1.0.0',
    methods: [
      { name: 'createVersioned', description: 'Create versioned object with type and data' },
      { name: 'createUnversioned', description: 'Create unversioned object with type and data' },
      { name: 'readVersioned', description: 'Read versioned object by ID hash' },
      { name: 'readUnversioned', description: 'Read unversioned object by hash' },
      { name: 'update', description: 'Update versioned object (creates new version)' }
    ]
  });

  registry.register('one.leute', new OneLeutePlan(deps.leuteModel), {
    description: 'ONE.models identity and contact management',
    version: '1.0.0',
    methods: [
      { name: 'getOwnIdentity', description: 'Get own SomeoneModel identity' },
      { name: 'getMyPersonId', description: 'Get own Person ID hash' },
      { name: 'getContacts', description: 'Get all contacts' },
      { name: 'getContact', description: 'Get specific contact by person ID' },
      { name: 'createContact', description: 'Create new contact' },
      { name: 'getGroups', description: 'Get all groups' },
      { name: 'createGroup', description: 'Create new group' },
      { name: 'getMainProfile', description: 'Get main profile for person' },
      { name: 'getMyMainProfile', description: 'Get my main profile' }
    ]
  });

  registry.register('one.channels', new OneChannelsPlan(deps.channelManager), {
    description: 'ONE.models channel management',
    version: '1.0.0',
    methods: [
      { name: 'createChannel', description: 'Create new channel' },
      { name: 'createChannelWithGroup', description: 'Create channel with group' },
      { name: 'listChannels', description: 'List all channels' },
      { name: 'getMatchingChannelInfos', description: 'Get matching channel infos' },
      { name: 'getObjects', description: 'Get objects from channels' }
    ]
  });

  registry.register('one.crypto', new OneCryptoPlan(), {
    description: 'ONE.core cryptographic operations',
    version: '1.0.0',
    methods: [
      { name: 'hash', description: 'Calculate SHA-256 hash' },
      { name: 'randomString', description: 'Generate random string' }
    ]
  });

  registry.register('one.instance', new OneInstancePlan(), {
    description: 'ONE.core instance management',
    version: '1.0.0',
    methods: [
      { name: 'getInstanceId', description: 'Get instance ID hash' },
      { name: 'getOwner', description: 'Get instance owner' },
      { name: 'getInfo', description: 'Get instance information' }
    ]
  });

  registry.register('one.profile', new OneProfilePlan(), {
    description: 'ONE.models profile management',
    version: '1.0.0',
    methods: [
      { name: 'create', description: 'Create a new profile' },
      { name: 'get', description: 'Get profile by ID hash' },
      { name: 'update', description: 'Update an existing profile' },
      { name: 'markDeleted', description: 'Mark profile as deleted (soft delete)' }
    ]
  });

  registry.register('one.recipe', new OneRecipePlan(), {
    description: 'ONE.core recipe management',
    version: '1.0.0',
    methods: [
      { name: 'register', description: 'Register a recipe' },
      { name: 'get', description: 'Get recipe by name' },
      { name: 'has', description: 'Check if recipe exists' },
      { name: 'createTemplate', description: 'Create object template from recipe' }
    ]
  });

  // Connection plan requires ConnectionsModel
  if (deps.connectionsModel) {
    registry.register('one.connection', new OneConnectionPlan(
      deps.leuteModel,
      deps.connectionsModel,
      deps.channelManager
    ), {
      description: 'ONE.models connection and contact management',
      version: '1.0.0',
      methods: [
        { name: 'connectDirect', description: 'Connect to remote instance directly' },
        { name: 'connectWithInvite', description: 'Connect using IOP invite' },
        { name: 'createInvite', description: 'Create pairing invitation' },
        { name: 'listConnections', description: 'List active connections' },
        { name: 'getStatus', description: 'Get connection status' },
        { name: 'listContacts', description: 'List all contacts' }
      ]
    });
  }

  registry.register('one.group', new OneGroupPlan(deps.leuteModel), {
    description: 'ONE.models group and certificate management',
    version: '1.0.0',
    methods: [
      { name: 'createWithCertificate', description: 'Create HashGroup with AffirmationCertificate' },
      { name: 'validate', description: 'Validate group certificate' },
      { name: 'checkCertificate', description: 'Check certificate status for object' },
      { name: 'getMyIdentity', description: 'Get my identity' },
      { name: 'getContacts', description: 'Get contacts' }
    ]
  });

  // Note: InferencePlan is in lama.core - register it there if needed

  return registry;
}
