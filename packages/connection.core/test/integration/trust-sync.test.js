/**
 * Trust-Based CHUM Sync Integration Tests
 *
 * Verifies that CHUM sync respects access control:
 * - Only objects with explicit access rights are exported
 * - Profile objects become accessible after pairing
 * - Topic/channel objects become accessible after access is granted
 * - Objects sync to peers via CHUM after access + trust setup
 *
 * Uses the same chat-core-test-server.js infrastructure as group-chat tests.
 */

import { spawn } from 'child_process';
import * as chai from 'chai';
const { expect } = chai;
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import fs from 'fs';
import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configuration
const COMM_SERVER_PORT = 8200; // Different port from group-chat tests
const SERVER_STARTUP_TIMEOUT = 30000;

// Process handles
let commServer = null;
let aliceProcess = null;
let bobProcess = null;

// HTTP API ports
let alicePort = null;
let bobPort = null;

// Shared test state
let alicePersonId = null;
let bobPersonId = null;

/**
 * HTTP request helper
 */
async function apiRequest(port, path, method = 'GET', body = null) {
  const options = {
    hostname: 'localhost',
    port,
    path,
    method,
    headers: { 'Content-Type': 'application/json' }
  };

  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Failed to parse response from ${path}: ${data}`));
        }
      });
    });

    req.on('error', reject);
    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Poll a condition with timeout
 */
async function waitFor(fn, timeoutMs = 30000, pollMs = 1000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await fn();
    if (result) return result;
    await sleep(pollMs);
  }
  return null;
}

describe('Trust-Based CHUM Sync', function() {
  this.timeout(120000);

  before(async function() {
    console.log('\n🔐 Starting Trust-Based CHUM Sync Tests\n');

    // Start CommunicationServer
    await startCommServer();

    // Spawn 2 test servers (Alice and Bob)
    alicePort = await spawnChatServer('alice', 'alice@trust-test.local');
    bobPort = await spawnChatServer('bob', 'bob@trust-test.local');

    // Get identities
    const aliceId = await apiRequest(alicePort, '/identity', 'GET');
    const bobId = await apiRequest(bobPort, '/identity', 'GET');
    alicePersonId = aliceId.personId;
    bobPersonId = bobId.personId;
    console.log(`   Alice: ${alicePersonId.substring(0, 16)}...`);
    console.log(`   Bob: ${bobPersonId.substring(0, 16)}...\n`);
  });

  after(async function() {
    console.log('\n🧹 Cleaning up...');

    await killProcess(bobProcess, 'bob');
    await killProcess(aliceProcess, 'alice');

    if (commServer) {
      await commServer.stop();
      console.log('   CommServer stopped');
    }

    const storageDir = path.join(__dirname, '../../test-storage');
    if (fs.existsSync(storageDir)) {
      fs.rmSync(storageDir, { recursive: true, force: true });
      console.log('   Test storage cleaned');
    }
  });

  // ─── Phase 1: Pre-pairing baseline ───────────────────────────────

  it('should have no accessible objects for unknown peers before pairing', async function() {
    // Before pairing, Alice doesn't know Bob - accessible objects should be empty or error
    const accessible = await apiRequest(alicePort, `/debug/accessible/${bobPersonId}`, 'GET');
    expect(accessible.count).to.equal(0);
    console.log('   No accessible objects for unknown peer');
  });

  // ─── Phase 2: Pairing ────────────────────────────────────────────

  it('should establish peer connection via pairing', async function() {
    this.timeout(30000);

    // Alice creates invitation
    const invite = await apiRequest(alicePort, '/connect', 'POST');
    expect(invite.success).to.be.true;

    // Bob accepts
    const accept = await apiRequest(bobPort, '/connect', 'POST', {
      invitation: invite.invitation
    });
    expect(accept.success).to.be.true;

    // Wait for CHUM to establish
    console.log('   Waiting for CHUM connection...');
    await sleep(10000);

    // Verify connections exist
    const aliceConns = await apiRequest(alicePort, '/connections', 'GET');
    const bobConns = await apiRequest(bobPort, '/connections', 'GET');
    expect(aliceConns.connections.length).to.be.at.least(1);
    expect(bobConns.connections.length).to.be.at.least(1);
    console.log(`   Alice: ${aliceConns.connections.length} connection(s)`);
    console.log(`   Bob: ${bobConns.connections.length} connection(s)`);
  });

  // ─── Phase 3: Access after pairing ───────────────────────────────

  it('should have profile objects accessible for peer after pairing', async function() {
    // After pairing + onProtocolStart, Alice should have profile accessible for Bob
    const accessible = await apiRequest(alicePort, `/debug/accessible/${bobPersonId}`, 'GET');

    expect(accessible.count).to.be.at.least(1);
    console.log(`   Alice has ${accessible.count} objects accessible for Bob:`);

    // Should include profile-related objects
    const types = accessible.objects.map(o => o.oneType);
    console.log(`   Types: ${types.join(', ')}`);

    // Profile should be in there (either as Profile or Person)
    const hasProfileRelated = types.some(t =>
      t === 'Profile' || t === 'Person' || t === 'Keys'
    );
    expect(hasProfileRelated, 'Should have profile-related objects accessible').to.be.true;
  });

  it('should NOT have topic objects accessible before topic creation', async function() {
    const accessible = await apiRequest(alicePort, `/debug/accessible/${bobPersonId}`, 'GET');

    // No Topic or ChannelInfo should be accessible yet
    const topicTypes = accessible.objects.filter(o =>
      o.oneType === 'Topic' || o.oneType === 'ChannelInfo'
    );
    expect(topicTypes.length).to.equal(0);
    console.log('   No topic/channel objects accessible before creation');
  });

  // ─── Phase 4: Topic creation and access granting ─────────────────

  it('should make topic accessible after creation and access re-grant', async function() {
    this.timeout(30000);

    // Create topic with both participants
    const group = await apiRequest(alicePort, '/groups', 'POST', {
      name: 'Trust Test Topic',
      memberPersonIds: [alicePersonId, bobPersonId]
    });
    expect(group.success).to.be.true;
    console.log(`   Topic created: ${group.groupId.substring(0, 16)}...`);

    // Re-grant access (simulates CHUM reconnection which triggers onProtocolStart)
    const regrant = await apiRequest(alicePort, '/debug/regrant-access', 'POST');
    expect(regrant.success).to.be.true;
    console.log(`   Access re-granted: ${regrant.granted} channel grants`);

    // Now check accessible objects - should include topic/channel
    const accessible = await apiRequest(alicePort, `/debug/accessible/${bobPersonId}`, 'GET');
    console.log(`   Alice now has ${accessible.count} objects accessible for Bob:`);

    const types = accessible.objects.map(o => o.oneType);
    console.log(`   Types: ${types.join(', ')}`);

    // Should now have ChannelInfo accessible
    const hasChannelInfo = types.some(t => t === 'ChannelInfo');
    expect(hasChannelInfo, 'Should have ChannelInfo accessible after re-grant').to.be.true;
  });

  // ─── Phase 5: Sync verification ─────────────────────────────────

  it('should sync topic to peer via CHUM after access is granted', async function() {
    this.timeout(60000);

    console.log('   Waiting for topic to sync to Bob via CHUM...');

    // Poll Bob for synced topics
    const synced = await waitFor(async () => {
      const sync = await apiRequest(bobPort, '/sync-groups', 'POST');
      console.log(`   Bob has ${sync.topicCount} topics (waiting for > 0)`);
      return sync.topicCount > 0 ? sync : null;
    }, 45000, 2000);

    if (!synced) {
      // Debug: check what Bob has accessible from Alice
      const bobAccessible = await apiRequest(bobPort, `/debug/accessible/${alicePersonId}`, 'GET');
      console.log(`   Debug: Bob has ${bobAccessible.count} objects accessible for Alice`);

      // Also re-grant on Bob's side
      await apiRequest(bobPort, '/debug/regrant-access', 'POST');

      throw new Error('Topic did not sync to Bob within timeout');
    }

    console.log(`   Topic synced to Bob (${synced.topicCount} topics)`);
  });

  // ─── Phase 6: Bidirectional access ───────────────────────────────

  it('should have symmetric access - Bob also has objects accessible for Alice', async function() {
    const accessible = await apiRequest(bobPort, `/debug/accessible/${alicePersonId}`, 'GET');
    expect(accessible.count).to.be.at.least(1);

    const types = accessible.objects.map(o => o.oneType);
    console.log(`   Bob has ${accessible.count} objects accessible for Alice:`);
    console.log(`   Types: ${types.join(', ')}`);
  });
});

// ─── Test infrastructure ───────────────────────────────────────────

async function startCommServer() {
  console.log('Starting CommunicationServer...');

  const oneModelsPath = path.resolve(__dirname, '../../../one.models');
  const commServerPath = path.join(
    oneModelsPath,
    'lib/misc/ConnectionEstablishment/communicationServer/CommunicationServer.js'
  );

  if (!fs.existsSync(commServerPath)) {
    throw new Error(`CommunicationServer not found at ${commServerPath}`);
  }

  const CommunicationServerModule = await import(`file://${commServerPath}`);
  const CommunicationServer = CommunicationServerModule.default;

  commServer = new CommunicationServer();
  await commServer.start('localhost', COMM_SERVER_PORT);

  console.log(`   CommServer on port ${COMM_SERVER_PORT}\n`);
}

async function spawnChatServer(name, email) {
  console.log(`Starting ${name}...`);

  const serverPath = path.join(__dirname, 'chat-core-test-server.js');

  return new Promise((resolve, reject) => {
    const proc = spawn('node', [serverPath], {
      env: {
        ...process.env,
        INSTANCE_NAME: name,
        INSTANCE_EMAIL: email,
        STORAGE_DIR: path.join(__dirname, `../../test-storage/${name}`),
        COMM_SERVER_URL: `ws://localhost:${COMM_SERVER_PORT}`,
        WIPE_STORAGE: 'true'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    let startupTimeout = null;
    let httpPort = null;

    proc.stdout.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stdout.write(`[${name}] ${text}`);

      const portMatch = text.match(/HTTP API: (\d+)/);
      if (portMatch) {
        httpPort = parseInt(portMatch[1]);
      }

      if (text.includes('READY')) {
        clearTimeout(startupTimeout);
        console.log(`   ${name} ready (port ${httpPort})\n`);
        resolve(httpPort);
      }
    });

    proc.stderr.on('data', (data) => {
      process.stderr.write(`[${name}] ${data.toString()}`);
    });

    proc.on('error', (error) => {
      clearTimeout(startupTimeout);
      reject(new Error(`Failed to start ${name}: ${error.message}`));
    });

    proc.on('exit', (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(startupTimeout);
        reject(new Error(`${name} exited with code ${code}\n${output}`));
      }
    });

    startupTimeout = setTimeout(() => {
      reject(new Error(`${name} startup timeout\n${output}`));
    }, SERVER_STARTUP_TIMEOUT);

    if (name === 'alice') aliceProcess = proc;
    else if (name === 'bob') bobProcess = proc;
  });
}

async function killProcess(proc, name) {
  if (!proc) return;
  try {
    proc.kill('SIGTERM');
    await sleep(1000);
    if (!proc.killed) proc.kill('SIGKILL');
    console.log(`   ${name} killed`);
  } catch (e) {
    console.log(`   Error killing ${name}: ${e.message}`);
  }
}
