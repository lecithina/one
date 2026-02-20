#!/usr/bin/env node
/**
 * ConnectionPlan Pairing Integration Test
 *
 * Tests cross-platform pairing using ConnectionPlan (as used in lama.cube and lama.browser).
 *
 * Flow:
 * 1. Start CommunicationServer
 * 2. Create two ONE.core instances (Alice, Bob)
 * 3. Initialize each with ConnectionPlan (mimicking lama.cube/browser setup)
 * 4. Alice creates invitation via ConnectionPlan
 * 5. Bob accepts invitation via ConnectionPlan
 * 6. Verify pairing success and onPairingSuccess callback
 * 7. Cleanup
 */

import '@refinio/one.core/lib/system/load-nodejs.js';
import { initInstance, getInstanceIdHash, closeInstance, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable.js';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental.js';
import { ConnectionPlan } from '../../src/plans/ConnectionPlan.js';
import { spawn } from 'child_process';
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configuration
const COMM_SERVER_PORT = 8100;
const COMM_SERVER_URL = `ws://localhost:${COMM_SERVER_PORT}`;

// Test state
let commServer = null;
let aliceInstance = null;
let bobInstance = null;
let pairingSuccessCount = 0;

/**
 * Start CommunicationServer
 */
async function startCommServer() {
  console.log('\n📡 Starting CommunicationServer...');

  return new Promise((resolve, reject) => {
    const commServerPath = path.join(__dirname, '../../../packages/refinio.api/build/bin/commserver.js');

    if (!fs.existsSync(commServerPath)) {
      return reject(new Error(`CommServer not found at: ${commServerPath}`));
    }

    commServer = spawn('node', [commServerPath, '--port', COMM_SERVER_PORT], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false
    });

    let output = '';
    commServer.stdout.on('data', data => {
      output += data.toString();
      if (output.includes('listening')) {
        console.log('✅ CommunicationServer started');
        resolve();
      }
    });

    commServer.stderr.on('data', data => {
      console.error('CommServer error:', data.toString());
    });

    commServer.on('error', reject);

    // Timeout after 10 seconds
    setTimeout(() => reject(new Error('CommServer failed to start')), 10000);
  });
}

/**
 * Create and initialize a ONE.core instance with ConnectionPlan
 */
async function createInstance(name, email) {
  console.log(`\n👤 Creating instance: ${name} (${email})`);

  const storageDir = path.join(__dirname, `../test-storage-pairing/${name}`);

  // Wipe storage
  if (fs.existsSync(storageDir)) {
    fs.rmSync(storageDir, { recursive: true, force: true });
  }

  // Initialize ONE.core instance
  console.log(`  📦 Initializing ONE.core...`);
  await initInstance({
    name,
    email,
    secret: 'test-secret',
    directory: storageDir,
    recipes: [...RecipesStable, ...RecipesExperimental],
    wipeStorage: true
  });

  const ownerId = getInstanceOwnerIdHash();
  const instanceId = getInstanceIdHash();

  console.log(`  ✅ ONE.core initialized`);
  console.log(`     Owner ID: ${ownerId.substring(0, 16)}...`);
  console.log(`     Instance ID: ${instanceId.substring(0, 16)}...`);

  // Create models (mimicking lama.cube ModelInitializationPlan)
  console.log(`  🔧 Creating models...`);

  const leuteModel = new LeuteModel(COMM_SERVER_URL, true);
  await leuteModel.init();
  console.log(`  ✅ LeuteModel initialized`);

  const connectionsModel = new ConnectionsModel(leuteModel, {
    commServerUrl: COMM_SERVER_URL,
    acceptIncomingConnections: true,
    acceptUnknownInstances: true,
    acceptUnknownPersons: false,
    allowPairing: true,
    establishOutgoingConnections: true,
    allowDebugRequests: true,
    pairingTokenExpirationDuration: 60000 * 15,
    noImport: false,
    noExport: false
  });
  await connectionsModel.init();
  console.log(`  ✅ ConnectionsModel initialized`);

  const channelManager = new ChannelManager(leuteModel);
  await channelManager.init();
  console.log(`  ✅ ChannelManager initialized`);

  const topicModel = new TopicModel(channelManager, leuteModel);
  await topicModel.init();
  console.log(`  ✅ TopicModel initialized`);

  // Create pseudo-nodeOneCore object (mimicking lama.cube NodeOneCore interface)
  const nodeOneCore = {
    initialized: true,
    ownerId,
    instanceId,
    connectionsModel,
    leuteModel,
    channelManager,
    topicModel
  };

  // Create ConnectionPlan (mimicking lama.cube connection.ts)
  console.log(`  🔌 Creating ConnectionPlan...`);
  const connectionPlan = new ConnectionPlan(
    nodeOneCore,
    undefined, // No storage provider needed for test
    COMM_SERVER_URL // This is the key parameter!
  );
  console.log(`  ✅ ConnectionPlan created`);

  // Register onPairingSuccess handler (mimicking lama.cube node-one-core.ts:394)
  console.log(`  🎯 Registering onPairingSuccess handler...`);
  connectionsModel.pairing.onPairingSuccess(async (initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, token) => {
    console.log(`\n🎉 ${name} - PAIRING SUCCESS!`);
    console.log(`   Initiated locally: ${initiatedLocally}`);
    console.log(`   Local person: ${localPersonId?.substring(0, 16)}...`);
    console.log(`   Remote person: ${remotePersonId?.substring(0, 16)}...`);
    pairingSuccessCount++;
  });
  console.log(`  ✅ Handler registered`);

  return {
    name,
    email,
    ownerId,
    instanceId,
    storageDir,
    leuteModel,
    connectionsModel,
    channelManager,
    topicModel,
    connectionPlan
  };
}

/**
 * Cleanup instance
 */
async function cleanupInstance(instance) {
  if (!instance) return;

  console.log(`\n🧹 Cleaning up ${instance.name}...`);

  try {
    if (instance.connectionsModel) {
      await instance.connectionsModel.shutdown();
    }
    if (instance.channelManager) {
      await instance.channelManager.shutdown();
    }
    if (instance.leuteModel) {
      await instance.leuteModel.shutdown();
    }
    await closeInstance();
    console.log(`  ✅ ${instance.name} cleaned up`);
  } catch (error) {
    console.error(`  ❌ Error cleaning up ${instance.name}:`, error.message);
  }

  // Remove storage
  if (instance.storageDir && fs.existsSync(instance.storageDir)) {
    fs.rmSync(instance.storageDir, { recursive: true, force: true });
  }
}

/**
 * Main test
 */
async function runTest() {
  console.log('\n═══════════════════════════════════════════════════════');
  console.log('🧪 ConnectionPlan Pairing Integration Test');
  console.log('═══════════════════════════════════════════════════════');

  try {
    // Step 1: Start CommServer
    await startCommServer();

    // Step 2: Create Alice instance
    aliceInstance = await createInstance('alice', 'alice@pairing.test');

    // Step 3: Create Bob instance
    bobInstance = await createInstance('bob', 'bob@pairing.test');

    // Step 4: Alice creates invitation
    console.log('\n📨 Alice creating pairing invitation...');
    const inviteResult = await aliceInstance.connectionPlan.createPairingInvitation({
      mode: 'IoP'
    });

    if (!inviteResult.success) {
      throw new Error(`Alice failed to create invitation: ${inviteResult.error}`);
    }

    console.log('✅ Alice invitation created:');
    console.log(`   URL: ${inviteResult.invitation.url.substring(0, 100)}...`);
    console.log(`   Mode: ${inviteResult.invitation.mode}`);

    // Step 5: Bob accepts invitation
    console.log('\n📬 Bob accepting invitation...');
    const acceptResult = await bobInstance.connectionPlan.acceptPairingInvitation({
      invitationUrl: inviteResult.invitation.url
    });

    if (!acceptResult.success) {
      throw new Error(`Bob failed to accept invitation: ${acceptResult.error}`);
    }

    console.log('✅ Bob accepted invitation');
    console.log(`   Message: ${acceptResult.message}`);

    // Step 6: Wait for onPairingSuccess callbacks
    console.log('\n⏳ Waiting for onPairingSuccess callbacks...');
    await new Promise(resolve => setTimeout(resolve, 5000));

    // Step 7: Verify
    console.log('\n📊 Verifying results...');
    console.log(`   Pairing success callbacks fired: ${pairingSuccessCount}/2`);

    if (pairingSuccessCount !== 2) {
      throw new Error(`Expected 2 onPairingSuccess callbacks, got ${pairingSuccessCount}`);
    }

    // Check connections
    const aliceConnections = aliceInstance.connectionsModel.connectionsInfo();
    const bobConnections = bobInstance.connectionsModel.connectionsInfo();

    console.log(`   Alice connections: ${aliceConnections.length}`);
    console.log(`   Bob connections: ${bobConnections.length}`);

    if (aliceConnections.length === 0) {
      throw new Error('Alice has no connections');
    }
    if (bobConnections.length === 0) {
      throw new Error('Bob has no connections');
    }

    console.log('\n✅ ✅ ✅ TEST PASSED ✅ ✅ ✅');
    console.log('Cross-platform pairing works correctly!\n');

    return true;

  } catch (error) {
    console.error('\n❌ ❌ ❌ TEST FAILED ❌ ❌ ❌');
    console.error('Error:', error.message);
    console.error('Stack:', error.stack);
    return false;

  } finally {
    // Cleanup
    console.log('\n🧹 Cleaning up...');

    await cleanupInstance(bobInstance);
    await cleanupInstance(aliceInstance);

    if (commServer) {
      console.log('🛑 Stopping CommServer...');
      commServer.kill('SIGTERM');
      await new Promise(resolve => setTimeout(resolve, 1000));
      if (!commServer.killed) {
        commServer.kill('SIGKILL');
      }
    }

    console.log('✅ Cleanup complete');
  }
}

// Run test
runTest()
  .then(success => process.exit(success ? 0 : 1))
  .catch(error => {
    console.error('Unhandled error:', error);
    process.exit(1);
  });
