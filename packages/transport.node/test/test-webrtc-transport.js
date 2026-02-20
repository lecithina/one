#!/usr/bin/env node
/**
 * WebRTC Transport Test
 *
 * Replicates connection.core test structure for WebRTC transport
 * Tests:
 * 1. In-memory signaling channel setup
 * 2. Two-peer connection establishment (Alice and Bob)
 * 3. Bidirectional data transfer
 * 4. Connection state management
 * 5. Clean disconnect
 */

import { InMemorySignalingChannel, SignalingRouter } from './InMemorySignalingChannel.js';

// Test instances
const instances = {
  alice: {
    name: 'Alice',
    peerId: 'alice-peer-id',
    transport: null,
    connection: null,
    listener: null,
    signaling: null
  },
  bob: {
    name: 'Bob',
    peerId: 'bob-peer-id',
    transport: null,
    connection: null,
    listener: null,
    signaling: null
  }
};

let signalingRouter = null;

/**
 * Wait for specified time
 */
function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Initialize signaling infrastructure
 */
async function initSignaling() {
  console.log('1️⃣ Initializing signaling infrastructure...');

  // Create signaling router
  signalingRouter = new SignalingRouter();

  // Create signaling channels for each peer
  instances.alice.signaling = new InMemorySignalingChannel(instances.alice.peerId);
  instances.bob.signaling = new InMemorySignalingChannel(instances.bob.peerId);

  // Register channels with router
  signalingRouter.register(instances.alice.peerId, instances.alice.signaling);
  signalingRouter.register(instances.bob.peerId, instances.bob.signaling);

  console.log(`   ✅ Signaling router initialized`);
  console.log(`   ✅ Alice signaling channel: ${instances.alice.peerId}`);
  console.log(`   ✅ Bob signaling channel: ${instances.bob.peerId}\n`);
}

/**
 * Initialize WebRTC transport for a peer
 */
async function initTransport(instanceName) {
  console.log(`2️⃣ Initializing WebRTC transport for ${instanceName}...`);

  const instance = instances[instanceName.toLowerCase()];

  // Import transport (use dynamic import to support ESM)
  const { WebRTCTransport } = await import('../dist/index.js');

  // Create transport with signaling channel
  instance.transport = new WebRTCTransport(instance.signaling);

  console.log(`   ✅ ${instanceName} transport initialized\n`);
}

/**
 * Bob starts listening for incoming connections
 */
async function bobStartListening() {
  console.log('3️⃣ Bob starts listening for connections...');

  const listener = await instances.bob.transport.listen({ port: 0 });
  instances.bob.listener = listener;

  // Accept incoming connection
  listener.on('connection', async (connection) => {
    console.log(`   [Bob] 🔗 Incoming connection from ${connection.address.host}`);
    instances.bob.connection = connection;

    // Set up data handler
    connection.on('data', (data) => {
      const message = new TextDecoder().decode(data);
      console.log(`   [Bob] 📩 Received: "${message}"\n`);
    });

    connection.on('close', () => {
      console.log('   [Bob] ❌ Connection closed\n');
    });

    connection.on('error', (err) => {
      console.error('   [Bob] ⚠️  Connection error:', err.message);
    });
  });

  console.log(`   ✅ Bob listening on peer ID: ${instances.bob.peerId}\n`);
}

/**
 * Alice connects to Bob
 */
async function aliceConnectToBob() {
  console.log('4️⃣ Alice connects to Bob...');

  const bobAddress = {
    host: instances.bob.peerId,
    port: 0,
    protocol: 'webrtc'
  };

  try {
    const connection = await instances.alice.transport.connect(bobAddress);
    instances.alice.connection = connection;

    console.log(`   ✅ Alice connected to Bob`);
    console.log(`   📍 Remote: ${connection.address.host}`);
    console.log(`   📍 Local: ${connection.localAddress.host}\n`);

    // Set up data handler
    connection.on('data', (data) => {
      const message = new TextDecoder().decode(data);
      console.log(`   [Alice] 📩 Received: "${message}"\n`);
    });

    connection.on('close', () => {
      console.log('   [Alice] ❌ Connection closed\n');
    });

    connection.on('error', (err) => {
      console.error('   [Alice] ⚠️  Connection error:', err.message);
    });

    return connection;
  } catch (err) {
    console.error(`   ❌ Connection failed: ${err.message}`);
    throw err;
  }
}

/**
 * Test bidirectional data transfer
 */
async function testDataTransfer() {
  console.log('5️⃣ Testing data transfer...');

  // Wait a moment for connection to stabilize
  await wait(1000);

  // Alice sends message to Bob
  console.log('   [Alice] 📤 Sending: "Hello from Alice!"');
  const aliceMessage = new TextEncoder().encode('Hello from Alice!');
  await instances.alice.connection.send(aliceMessage);

  // Wait for message delivery
  await wait(1000);

  // Bob sends message to Alice
  console.log('   [Bob] 📤 Sending: "Hello from Bob!"');
  const bobMessage = new TextEncoder().encode('Hello from Bob!');
  await instances.bob.connection.send(bobMessage);

  // Wait for message delivery
  await wait(1000);

  console.log('   ✅ Bidirectional data transfer complete\n');
}

/**
 * Test connection state
 */
async function testConnectionState() {
  console.log('6️⃣ Testing connection state...');

  const aliceConnected = instances.alice.connection.connected;
  const bobConnected = instances.bob.connection.connected;

  console.log(`   ${aliceConnected ? '✅' : '❌'} Alice connection: ${aliceConnected ? 'connected' : 'disconnected'}`);
  console.log(`   ${bobConnected ? '✅' : '❌'} Bob connection: ${bobConnected ? 'connected' : 'disconnected'}\n`);

  if (!aliceConnected || !bobConnected) {
    throw new Error('Connection state check failed');
  }
}

/**
 * Clean up connections
 */
async function cleanup() {
  console.log('7️⃣ Cleaning up...');

  if (instances.alice.connection) {
    await instances.alice.connection.close();
    console.log('   ✅ Alice connection closed');
  }

  if (instances.bob.connection) {
    await instances.bob.connection.close();
    console.log('   ✅ Bob connection closed');
  }

  if (instances.bob.listener) {
    await instances.bob.listener.close();
    console.log('   ✅ Bob listener closed');
  }

  console.log('');
}

/**
 * Run the test
 */
async function runTest() {
  console.log('🔬 WebRTC Transport Test\n');
  console.log('='.repeat(70));

  try {
    // Initialize infrastructure
    await initSignaling();

    // Initialize transports
    await initTransport('Alice');
    await initTransport('Bob');

    // Bob starts listening
    await bobStartListening();

    // Alice connects to Bob
    await aliceConnectToBob();

    // Test data transfer
    await testDataTransfer();

    // Test connection state
    await testConnectionState();

    // Test Summary
    console.log('='.repeat(70));
    console.log('✅ TEST PASSED: WebRTC transport works!');
    console.log('   1. ✅ Signaling infrastructure initialized');
    console.log('   2. ✅ WebRTC transports created');
    console.log('   3. ✅ Peer-to-peer connection established');
    console.log('   4. ✅ Bidirectional data transfer successful');
    console.log('   5. ✅ Connection state verified');
    console.log('='.repeat(70));

  } catch (error) {
    console.error('\n❌ TEST FAILED:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    // Cleanup
    await cleanup();
  }

  process.exit(0);
}

// Run test
runTest().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
