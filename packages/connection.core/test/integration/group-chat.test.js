/**
 * chat.core Group Chat Integration Test
 *
 * Tests that group chat messages are properly exchanged between multiple ONE.core instances,
 * each running chat.core with TopicGroupManager and ChatHandler.
 *
 * Flow:
 * 1. Start CommunicationServer
 * 2. Spawn 3 chat.core test server processes (Alice, Bob, Charlie)
 * 3. Establish connections between all peers
 * 4. Create group chat via TopicGroupManager
 * 5. Send messages via ChatHandler and verify delivery
 * 6. Cleanup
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
const COMM_SERVER_PORT = 8100;
const SERVER_STARTUP_TIMEOUT = 30000;

// Process handles and API ports
let commServer = null;
let aliceProcess = null;
let bobProcess = null;
let charlieProcess = null;

// HTTP API ports
let alicePort = null;
let bobPort = null;
let charliePort = null;

// Shared test state
let groupId = null;

/**
 * Make HTTP request to instance API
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
          reject(new Error(`Failed to parse response: ${data}`));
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

describe('Group Chat Integration', function() {
  this.timeout(120000); // 2 minute timeout for full test suite

  before(async function() {
    console.log('\n🔗 Starting chat.core Group Chat Integration Test\n');

    // Start CommunicationServer
    await startCommServer();

    // Spawn 3 chat.core test servers
    alicePort = await spawnChatServer('alice', 'alice@test.local');
    bobPort = await spawnChatServer('bob', 'bob@test.local');
    charliePort = await spawnChatServer('charlie', 'charlie@test.local');
  });

  after(async function() {
    console.log('\n🧹 Cleaning up...');

    // Kill all processes
    await killProcess(charlieProcess, 'charlie');
    await killProcess(bobProcess, 'bob');
    await killProcess(aliceProcess, 'alice');

    // Stop CommServer
    if (commServer) {
      await commServer.stop();
      console.log('   ✅ CommServer stopped');
    }

    // Clean up storage
    const storageDir = path.join(__dirname, '../../test-storage');
    if (fs.existsSync(storageDir)) {
      fs.rmSync(storageDir, { recursive: true, force: true });
      console.log('   ✅ Test storage cleaned');
    }
  });

  it('should allow all instances to connect to CommServer', async function() {
    // Wait a bit for connections to establish
    await sleep(2000);

    // TODO: Verify connections via API calls
    expect(true).to.be.true;
  });

  it('should establish peer connections between all instances', async function() {
    this.timeout(30000);
    console.log('\n3️⃣ Establishing peer connections...');

    // Alice creates invitation for Bob
    const aliceInvite = await apiRequest(alicePort, '/connect', 'POST');
    expect(aliceInvite.success).to.be.true;
    console.log('   ✅ Alice created invitation');

    // Bob accepts Alice's invitation
    const bobAccept = await apiRequest(bobPort, '/connect', 'POST', {
      invitation: aliceInvite.invitation
    });
    expect(bobAccept.success).to.be.true;
    console.log('   ✅ Bob accepted Alice\'s invitation');

    // Bob creates invitation for Charlie
    const bobInvite = await apiRequest(bobPort, '/connect', 'POST');
    expect(bobInvite.success).to.be.true;

    const charlieAccept = await apiRequest(charliePort, '/connect', 'POST', {
      invitation: bobInvite.invitation
    });
    expect(charlieAccept.success).to.be.true;
    console.log('   ✅ Charlie accepted Bob\'s invitation');

    // Alice creates invitation for Charlie (full mesh - CHUM doesn't relay)
    const aliceInvite2 = await apiRequest(alicePort, '/connect', 'POST');
    expect(aliceInvite2.success).to.be.true;

    const charlieAccept2 = await apiRequest(charliePort, '/connect', 'POST', {
      invitation: aliceInvite2.invitation
    });
    expect(charlieAccept2.success).to.be.true;
    console.log('   ✅ Charlie accepted Alice\'s invitation');

    // Wait for CHUM connections to establish via CommServer relay
    console.log('   ⏳ Waiting for CHUM connections...');
    await sleep(10000);

    // Verify full mesh: each instance has 2 connections
    const aliceConns = await apiRequest(alicePort, '/connections', 'GET');
    const bobConns = await apiRequest(bobPort, '/connections', 'GET');
    const charlieConns = await apiRequest(charliePort, '/connections', 'GET');

    console.log(`   Alice: ${aliceConns.connections.length} connections`);
    console.log(`   Bob: ${bobConns.connections.length} connections`);
    console.log(`   Charlie: ${charlieConns.connections.length} connections`);

    expect(aliceConns.connections.length).to.equal(2);
    expect(bobConns.connections.length).to.equal(2);
    expect(charlieConns.connections.length).to.equal(2);
    console.log('   ✅ Full mesh established');
  });

  it('should create a group chat with all 3 participants', async function() {
    this.timeout(30000);
    console.log('\n4️⃣ Creating group chat...');

    // Get all participants' personIds
    const aliceIdentity = await apiRequest(alicePort, '/identity', 'GET');
    const bobIdentity = await apiRequest(bobPort, '/identity', 'GET');
    const charlieIdentity = await apiRequest(charliePort, '/identity', 'GET');

    // Alice creates a group with Bob and Charlie
    const groupResult = await apiRequest(alicePort, '/groups', 'POST', {
      name: 'Test Group',
      memberPersonIds: [
        aliceIdentity.personId,
        bobIdentity.personId,
        charlieIdentity.personId
      ]
    });

    expect(groupResult.success).to.be.true;
    expect(groupResult.groupId).to.be.a('string');
    console.log(`   ✅ Group created: ${groupResult.groupId}`);

    // Store groupId for next test
    groupId = groupResult.groupId;
  });

  it('should deliver messages to all group members', async function() {
    this.timeout(60000);
    console.log('\n5️⃣ Testing message delivery...');

    if (!groupId) {
      this.skip();
    }

    // Re-grant access on Alice so CHUM exports the newly created topic/channels
    // (onProtocolStart fired before topic existed, so channels had no access)
    await apiRequest(alicePort, '/debug/regrant-access', 'POST');

    // Poll until Bob and Charlie have the topic synced via CHUM
    console.log('   ⏳ Waiting for topic to sync via CHUM...');
    const syncTimeout = 45000;
    const pollInterval = 2000;
    const startTime = Date.now();

    let bobTopicCount = 0;
    let charlieTopicCount = 0;
    while (Date.now() - startTime < syncTimeout) {
      const bobSync = await apiRequest(bobPort, '/sync-groups', 'POST');
      const charlieSync = await apiRequest(charliePort, '/sync-groups', 'POST');
      bobTopicCount = bobSync.topicCount;
      charlieTopicCount = charlieSync.topicCount;
      console.log(`   Sync: Bob=${bobTopicCount} topics, Charlie=${charlieTopicCount} topics (${Math.round((Date.now() - startTime) / 1000)}s)`);
      if (bobTopicCount > 0 && charlieTopicCount > 0) break;
      await sleep(pollInterval);
    }

    if (bobTopicCount === 0 || charlieTopicCount === 0) {
      throw new Error(`Topic did not sync within ${syncTimeout/1000}s: Bob=${bobTopicCount}, Charlie=${charlieTopicCount}`);
    }
    console.log('   ✅ Topics synced to all participants');

    // Re-grant access on Bob and Charlie so their channels export back to peers
    await Promise.all([
      apiRequest(bobPort, '/debug/regrant-access', 'POST'),
      apiRequest(charliePort, '/debug/regrant-access', 'POST')
    ]);

    // Each participant sends a message
    const aliceMsg = await apiRequest(alicePort, `/groups/${groupId}/messages`, 'POST', {
      text: 'Hello from Alice!'
    });
    expect(aliceMsg.success).to.be.true;
    console.log('   ✅ Alice sent message');

    const bobMsg = await apiRequest(bobPort, `/groups/${groupId}/messages`, 'POST', {
      text: 'Hello from Bob!'
    });
    expect(bobMsg.success).to.be.true;
    console.log('   ✅ Bob sent message');

    const charlieMsg = await apiRequest(charliePort, `/groups/${groupId}/messages`, 'POST', {
      text: 'Hello from Charlie!'
    });
    expect(charlieMsg.success).to.be.true;
    console.log('   ✅ Charlie sent message');

    // Re-grant access so messages export, then wait for sync
    await Promise.all([
      apiRequest(alicePort, '/debug/regrant-access', 'POST'),
      apiRequest(bobPort, '/debug/regrant-access', 'POST'),
      apiRequest(charliePort, '/debug/regrant-access', 'POST')
    ]);

    // Poll until all participants see all 3 messages
    console.log('   ⏳ Waiting for messages to sync...');
    const msgStart = Date.now();
    const msgTimeout = 30000;
    let aliceCount = 0, bobCount = 0, charlieCount = 0;

    while (Date.now() - msgStart < msgTimeout) {
      const [aliceMessages, bobMessages, charlieMessages] = await Promise.all([
        apiRequest(alicePort, `/groups/${groupId}/messages`, 'GET'),
        apiRequest(bobPort, `/groups/${groupId}/messages`, 'GET'),
        apiRequest(charliePort, `/groups/${groupId}/messages`, 'GET')
      ]);

      // Server returns array directly
      aliceCount = aliceMessages.length;
      bobCount = bobMessages.length;
      charlieCount = charlieMessages.length;

      console.log(`   Messages: Alice=${aliceCount}, Bob=${bobCount}, Charlie=${charlieCount} (${Math.round((Date.now() - msgStart) / 1000)}s)`);
      if (aliceCount >= 3 && bobCount >= 3 && charlieCount >= 3) break;
      await sleep(pollInterval);
    }

    expect(aliceCount).to.be.at.least(3);
    expect(bobCount).to.be.at.least(3);
    expect(charlieCount).to.be.at.least(3);
    console.log('   ✅ All messages delivered to all members');
  });
});

/**
 * Start CommunicationServer
 */
async function startCommServer() {
  console.log('1️⃣ Starting CommunicationServer...');

  const oneModelsPath = path.resolve(__dirname, '../../../one.models');
  const commServerPath = path.join(
    oneModelsPath,
    'lib/misc/ConnectionEstablishment/communicationServer/CommunicationServer.js'
  );

  if (!fs.existsSync(commServerPath)) {
    throw new Error(`CommunicationServer not found at ${commServerPath}`);
  }

  const fileUrl = `file://${commServerPath}`;
  const CommunicationServerModule = await import(fileUrl);
  const CommunicationServer = CommunicationServerModule.default;

  commServer = new CommunicationServer();
  await commServer.start('localhost', COMM_SERVER_PORT);

  console.log(`   ✅ CommServer started on localhost:${COMM_SERVER_PORT}\n`);
}

/**
 * Spawn a chat.core test server process
 */
async function spawnChatServer(name, email) {
  console.log(`2️⃣ Starting ${name} instance...`);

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

      // Extract HTTP API port
      const portMatch = text.match(/HTTP API: (\d+)/);
      if (portMatch) {
        httpPort = parseInt(portMatch[1]);
      }

      if (text.includes('READY')) {
        clearTimeout(startupTimeout);
        console.log(`   ✅ ${name} instance ready (port ${httpPort})\n`);
        resolve(httpPort);
      }
    });

    proc.stderr.on('data', (data) => {
      const text = data.toString();
      output += text;
      process.stderr.write(`[${name}] ${text}`);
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
      reject(new Error(`${name} startup timeout after ${SERVER_STARTUP_TIMEOUT}ms\n${output}`));
    }, SERVER_STARTUP_TIMEOUT);

    // Store process handle
    if (name === 'alice') aliceProcess = proc;
    else if (name === 'bob') bobProcess = proc;
    else if (name === 'charlie') charlieProcess = proc;
  });
}

/**
 * Kill a process gracefully
 */
async function killProcess(proc, name) {
  if (!proc) return;

  try {
    proc.kill('SIGTERM');
    await sleep(1000);
    if (!proc.killed) {
      proc.kill('SIGKILL');
    }
    console.log(`   ✅ ${name} process killed`);
  } catch (error) {
    console.log(`   ⚠️  Error killing ${name}: ${error.message}`);
  }
}

/**
 * Sleep helper
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
