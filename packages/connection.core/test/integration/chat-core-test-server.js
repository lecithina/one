#!/usr/bin/env node
/**
 * Chat.Core Test Server - Multi-instance test harness for chat.core group chat
 *
 * Runs a single ONE.core instance with chat.core handlers.
 * Spawned as separate processes to test multi-participant group chat.
 *
 * Usage: INSTANCE_NAME=alice INSTANCE_EMAIL=alice@test.local COMM_SERVER_URL=ws://localhost:8000 node chat-core-test-server.js
 */

import '@refinio/one.core/lib/system/load-nodejs.js';
import { initInstance, getInstanceIdHash, closeInstance } from '@refinio/one.core/lib/instance.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable.js';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental.js';
import http from 'http';

// Configuration from environment
const config = {
  instanceName: process.env.INSTANCE_NAME || 'chat-instance',
  instanceEmail: process.env.INSTANCE_EMAIL || 'test@chat.local',
  storageDir: process.env.STORAGE_DIR || `./test-storage/${process.env.INSTANCE_NAME || 'default'}`,
  commServerUrl: process.env.COMM_SERVER_URL || 'ws://localhost:8000',
  wipeStorage: process.env.WIPE_STORAGE !== 'false',
  httpPort: process.env.HTTP_PORT || 0 // 0 = random available port
};

let leuteModel = null;
let channelManager = null;
let connectionsModel = null;
let httpServer = null;
let objectEventsRef = null;

/**
 * Start HTTP API server for test control
 */
async function startHttpApi() {
  return new Promise((resolve, reject) => {
    httpServer = http.createServer(async (req, res) => {
      // Set CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/json');

      try {
        const url = new URL(req.url, `http://localhost`);
        const path = url.pathname;

        // Debug: log all requests
        console.log(`[${config.instanceName}] HTTP ${req.method} ${path}`);

        // GET /identity - Get instance identity info
        if (path === '/identity' && req.method === 'GET') {
          const personId = await leuteModel.myMainIdentity();
          res.writeHead(200);
          res.end(JSON.stringify({
            personId: personId,
            name: config.instanceName,
            email: config.instanceEmail
          }));
          return;
        }

        // POST /connect - Create invitation or accept invitation
        if (path === '/connect' && req.method === 'POST') {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
          }
          const data = body ? JSON.parse(body) : {};

          if (data.invitation) {
            // Connect using invitation
            console.log(`[${config.instanceName}] Connecting via invitation...`);
            try {
              const myPersonId = await leuteModel.myMainIdentity();
              await connectionsModel.pairing.connectUsingInvitation(data.invitation, myPersonId);
              // Pairing complete - route system will automatically create CHUM connection
              // via onNewOneInstanceEndpoint when the remote endpoint is stored
              console.log(`[${config.instanceName}] Pairing complete - CHUM will connect via route system`);
              res.writeHead(200);
              res.end(JSON.stringify({ success: true }));
            } catch (error) {
              console.error(`[${config.instanceName}] Pairing failed:`, error);
              res.writeHead(200);
              res.end(JSON.stringify({ success: false, error: error.message }));
            }
          } else{
            // Create an invitation
            console.log(`[${config.instanceName}] Creating invitation...`);
            const invitation = await connectionsModel.pairing.createInvitation();
            console.log(`[${config.instanceName}] Invitation created`);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true, invitation }));
          }
          return;
        }

        // GET /connections - List connections
        if (path === '/connections' && req.method === 'GET') {
          const connInfos = connectionsModel.connectionsInfo();
          console.log(`[${config.instanceName}] connectionsInfo(): ${connInfos.length} entries`);
          for (const ci of connInfos) {
            console.log(`[${config.instanceName}]   route: ${ci.protocolName} remote=${String(ci.remotePersonId).substring(0,16)} connected=${ci.isConnected} state=${ci.connectionState}`);
          }
          connectionsModel.debugDump(`[${config.instanceName}] DEBUG`);

          // Also check leute others
          try {
            const others = await leuteModel.others();
            console.log(`[${config.instanceName}] leute.others(): ${others.length} persons`);
          } catch (e) {
            console.log(`[${config.instanceName}] leute.others() error: ${e.message}`);
          }

          const uniquePersons = [...new Set(connInfos.map(c => c.remotePersonId).filter(Boolean))];
          res.writeHead(200);
          res.end(JSON.stringify({
            connections: uniquePersons.map(personId => ({
              personId,
              name: 'peer'
            }))
          }));
          return;
        }

        // GET /debug/accessible/:personId - Check accessible hashes for a person
        if (path.startsWith('/debug/accessible/') && req.method === 'GET') {
          const personId = path.split('/')[3];
          console.log(`[${config.instanceName}] Checking accessible hashes for ${personId.substring(0, 8)}...`);
          const { determineAccessibleHashes } = await import('@refinio/one.core/lib/util/determine-accessible-hashes.js');
          const accessible = await determineAccessibleHashes(personId, true);
          console.log(`[${config.instanceName}] ${accessible.length} accessible objects for ${personId.substring(0, 8)}`);
          for (const obj of accessible) {
            console.log(`[${config.instanceName}]   ${obj.type}: ${obj.oneType} ${obj.type === 'id' ? obj.idHash?.substring(0, 16) : obj.hash?.substring(0, 16)}`);
          }
          res.writeHead(200);
          res.end(JSON.stringify({ count: accessible.length, objects: accessible.map(o => ({ type: o.type, oneType: o.oneType })) }));
          return;
        }

        // POST /debug/regrant-access - Re-run access granting for all known peers
        // Simulates what happens when CHUM reconnects (onProtocolStart fires again)
        if (path === '/debug/regrant-access' && req.method === 'POST') {
          const { createAccess } = await import('@refinio/one.core/lib/access.js');
          const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');
          const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
          const others = await leuteModel.others();
          let granted = 0;

          for (const someone of others) {
            const remotePersonId = await someone.mainIdentity();
            if (!remotePersonId) continue;

            // Grant access to our profile
            const me = await leuteModel.me();
            const mainProfile = await me.mainProfile();
            if (mainProfile?.idHash) {
              await createAccess([{
                id: mainProfile.idHash,
                person: [remotePersonId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
              }]);
            }

            // Grant access to channels where remote is participant
            const channels = await channelManager.channels();
            for (const channel of channels || []) {
              const participantsHash = channel.participants || channel.participantsHash;
              if (!participantsHash) continue;
              try {
                const hashGroup = await getObject(participantsHash);
                if (!hashGroup?.person) continue;
                const participantIds = new Set(hashGroup.person);
                if (!participantIds.has(remotePersonId)) continue;
                const channelInfoId = channel.channelInfoIdHash || channel.idHash;
                if (channelInfoId) {
                  await createAccess([{
                    id: channelInfoId,
                    person: [remotePersonId],
                    hashGroup: [],
                    mode: SET_ACCESS_MODE.ADD
                  }]);
                  granted++;
                }
              } catch (e) { /* skip channels we can't read */ }
            }
          }

          console.log(`[${config.instanceName}] Re-granted access: ${granted} channel grants`);
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, granted }));
          return;
        }

        // POST /sync-groups - Report sync status
        if (path === '/sync-groups' && req.method === 'POST') {
          console.log(`[${config.instanceName}] Checking synced topics...`);

          // Topics sync automatically via CHUM - just report what we have
          const allTopics = await global.chatCoreHandlers.topicModel.topics.all();
          console.log(`[${config.instanceName}] Have ${allTopics.length} topics in registry`);

          res.writeHead(200);
          res.end(JSON.stringify({ success: true, topicCount: allTopics.length }));
          return;
        }

        // POST /groups - Create a new group topic
        if (path === '/groups' && req.method === 'POST') {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
          }
          const data = JSON.parse(body);

          console.log(`[${config.instanceName}] Creating group: ${data.name}`);

          const participants = data.memberPersonIds || [];

          // Create Topic directly via TopicModel with participants
          const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
          console.log(`[${config.instanceName}] Calling topicModel.createTopic...`);
          const topic = await global.chatCoreHandlers.topicModel.createTopic(data.name, participants);
          console.log(`[${config.instanceName}] Topic object created`);
          const topicIdHash = await calculateIdHashOfObj(topic);

          console.log(`[${config.instanceName}] Topic created: ${topicIdHash.substring(0, 16)}`);

          res.writeHead(200);
          res.end(JSON.stringify({
            success: true,
            groupId: topicIdHash
          }));
          return;
        }

        // POST /groups/:groupId/messages - Send message to group
        if (path.startsWith('/groups/') && path.endsWith('/messages') && req.method === 'POST') {
          const groupId = path.split('/')[2];

          let body = '';
          for await (const chunk of req) {
            body += chunk;
          }
          const data = JSON.parse(body);

          console.log(`[${config.instanceName}] Sending message to group ${groupId}: ${data.text}`);

          // Send message via TopicModel
          const room = await global.chatCoreHandlers.topicModel.enterTopicRoom(groupId);
          await room.sendMessage(data.text);

          res.writeHead(200);
          res.end(JSON.stringify({ success: true }));
          return;
        }

        // GET /groups/:groupId/messages - Get messages from group
        if (path.startsWith('/groups/') && path.endsWith('/messages') && req.method === 'GET') {
          const groupId = path.split('/')[2];

          console.log(`[${config.instanceName}] Getting messages from group ${groupId}`);

          // Get messages via TopicModel
          const msgRoom = await global.chatCoreHandlers.topicModel.enterTopicRoom(groupId);
          const messages = await msgRoom.retrieveAllMessages();
          const result = messages.map(m => ({
            text: m.data.text,
            sender: m.data.sender,
            timestamp: m.creationTime
          }));

          res.writeHead(200);
          res.end(JSON.stringify(result));
          return;
        }

        // 404
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'Not found' }));
      } catch (error) {
        console.error(`[${config.instanceName}] HTTP API error:`, error);
        res.writeHead(500);
        res.end(JSON.stringify({ error: error.message }));
      }
    });

    httpServer.listen(config.httpPort, () => {
      const addr = httpServer.address();
      console.log(`[${config.instanceName}] HTTP API: ${addr.port}`);
      resolve();
    });

    httpServer.on('error', reject);
  });
}

async function startServer() {
  try {
    console.log(`[${config.instanceName}] Starting chat.core test server...`);
    console.log(`[${config.instanceName}]   Email: ${config.instanceEmail}`);
    console.log(`[${config.instanceName}]   Storage: ${config.storageDir}`);
    console.log(`[${config.instanceName}]   CommServer: ${config.commServerUrl}`);

    // Initialize ONE.core with recipes
    await initInstance({
      name: config.instanceName,
      email: config.instanceEmail,
      secret: 'test-secret',
      wipeStorage: config.wipeStorage,
      directory: config.storageDir,
      initialRecipes: [...RecipesStable, ...RecipesExperimental]
    });

    const instanceId = getInstanceIdHash();
    console.log(`[${config.instanceName}] ✅ ONE.core initialized: ${instanceId}`);

    // Initialize ObjectEventDispatcher - required for ChannelManager to receive
    // storage events (onNewVersion) when versioned objects are stored
    const { objectEvents } = await import('@refinio/one.models/lib/misc/ObjectEventDispatcher.js');
    objectEventsRef = objectEvents;
    await objectEvents.init();
    console.log(`[${config.instanceName}] ✅ ObjectEventDispatcher initialized`);

    // Initialize LeuteModel
    const LeuteModel = (await import('@refinio/one.models/lib/models/Leute/LeuteModel.js')).default;
    leuteModel = new LeuteModel(config.commServerUrl);
    await leuteModel.init();
    console.log(`[${config.instanceName}] ✅ LeuteModel initialized`);

    // Create ChannelManager
    channelManager = new ChannelManager(leuteModel);
    await channelManager.init();
    console.log(`[${config.instanceName}] ✅ ChannelManager initialized`);

    // Initialize ConnectionsModel
    connectionsModel = new ConnectionsModel(leuteModel, {
      commServerUrl: config.commServerUrl,
      acceptIncomingConnections: true,
      acceptUnknownInstances: true,       // Accept new instances
      acceptUnknownPersons: true,         // Allow Person sync, create certs after
      allowPairing: true,                 // Enable pairing protocol
      establishOutgoingConnections: true,  // Auto-connect to discovered endpoints
      allowDebugRequests: true,
      pairingTokenExpirationDuration: 60000 * 15  // 15 minutes
    });

    // Initialize with no blacklist group
    await connectionsModel.init(null);
    console.log(`[${config.instanceName}] ✅ ConnectionsModel initialized`);

    // CRITICAL: Register onProtocolStart handler to grant access rights for CHUM sync.
    // When CHUM connects, it calls getAccessibleRoots() on the exporter side.
    // Without access rights, the exporter returns an empty list and nothing syncs.
    // This mirrors ConnectionPlan.registerProtocolStartHandler() from the real app.
    const { createAccess } = await import('@refinio/one.core/lib/access.js');
    const { SET_ACCESS_MODE } = await import('@refinio/one.core/lib/storage-base-common.js');
    const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');

    connectionsModel.onProtocolStart(async (initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, protocol) => {
      if (protocol !== 'chum') return;
      console.log(`[${config.instanceName}] 🔔 onProtocolStart: granting access for ${String(remotePersonId).substring(0, 8)}`);

      try {
        // 1. Grant access to our profile (so remote can see our identity)
        const me = await leuteModel.me();
        const mainProfile = await me.mainProfile();
        if (mainProfile?.idHash) {
          await createAccess([{
            id: mainProfile.idHash,
            person: [remotePersonId],
            hashGroup: [],
            mode: SET_ACCESS_MODE.ADD
          }]);
        }

        // 2. Grant access to channels where remote peer is a participant
        const channels = await channelManager.channels();
        for (const channel of channels || []) {
          const participantsHash = channel.participants || channel.participantsHash;
          if (!participantsHash) continue;
          try {
            const hashGroup = await getObject(participantsHash);
            if (!hashGroup?.person) continue;
            const participantIds = new Set(hashGroup.person);
            if (!participantIds.has(remotePersonId)) continue;
            const channelInfoId = channel.channelInfoIdHash || channel.idHash;
            if (channelInfoId) {
              await createAccess([{
                id: channelInfoId,
                person: [remotePersonId],
                hashGroup: [],
                mode: SET_ACCESS_MODE.ADD
              }]);
            }
          } catch (e) { /* skip channels we can't read */ }
        }

        console.log(`[${config.instanceName}] ✅ Access rights granted for ${String(remotePersonId).substring(0, 8)}`);
      } catch (error) {
        console.error(`[${config.instanceName}] ❌ Failed to grant access:`, error);
      }
    });
    console.log(`[${config.instanceName}] ✅ onProtocolStart handler registered`);

    console.log(`[${config.instanceName}] Pairing will create profiles automatically`);

    // CRITICAL: Create TrustKeysCertificates for new CHUM connections
    // Without certificates, Group objects cannot sync via CHUM
    // Track which persons we've already processed
    const processedPersons = new Set();

    connectionsModel.onConnectionsChange(async () => {
      try {
        // Small delay to let connection info settle
        await new Promise(resolve => setTimeout(resolve, 500));

        // Get current connections from leute
        const others = await leuteModel.others();

        for (const someone of others) {
          const personId = await someone.mainIdentity();
          if (!personId) continue;

          const personIdStr = String(personId);

          // Skip if we've already processed this person
          if (processedPersons.has(personIdStr)) continue;

          console.log(`[${config.instanceName}] New connection detected: person ${personIdStr.substring(0, 8)}`);

          try {
            // Get person's profile to find keys
            const profile = await someone.mainProfile();
            if (!profile) {
              console.log(`[${config.instanceName}] No profile for person ${personIdStr.substring(0, 8)}`);
              continue;
            }

            // Get Keys object from profile
            const keysHash = profile.keys;
            if (!keysHash) {
              console.log(`[${config.instanceName}] No keys hash in profile for ${personIdStr.substring(0, 8)}`);
              continue;
            }

            // Create TrustKeysCertificate - this is REQUIRED for Group sync
            const myId = await leuteModel.myMainIdentity();
            await leuteModel.trust.certify(
              'TrustKeysCertificate',
              { data: profile.idHash, keys: keysHash },
              myId
            );

            processedPersons.add(personIdStr);
            console.log(`[${config.instanceName}] ✅ Created TrustKeysCertificate for ${personIdStr.substring(0, 8)}`);
            console.log(`[${config.instanceName}] Group objects can now sync with this person`);
          } catch (personError) {
            console.error(`[${config.instanceName}] Failed to create certificate for person ${personIdStr.substring(0, 8)}:`, personError);
          }
        }
      } catch (error) {
        console.error(`[${config.instanceName}] Failed in onConnectionsChange handler:`, error);
      }
    });
    console.log(`[${config.instanceName}] ✅ Connection certificate handler registered`);

    // Import TopicModel
    const TopicModel = (await import('@refinio/one.models/lib/models/Chat/TopicModel.js')).default;
    const topicModel = new TopicModel(channelManager, leuteModel);
    await topicModel.init();
    console.log(`[${config.instanceName}] ✅ TopicModel initialized`);

    // Store handlers on global for test access
    global.chatCoreHandlers = {
      topicModel,
      connectionsModel,
      models: { leuteModel, channelManager }
    };

    // Start HTTP API server
    await startHttpApi();

    console.log(`[${config.instanceName}] 🚀 chat.core test server ready!`);
    console.log(`[${config.instanceName}] READY`);

    // Keep process alive
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

  } catch (error) {
    console.error(`[${config.instanceName}] ❌ Failed to start:`, error);
    process.exit(1);
  }
}

async function shutdown() {
  console.log(`[${config.instanceName}] Shutting down...`);

  if (httpServer) {
    httpServer.close();
  }

  if (connectionsModel) {
    await connectionsModel.shutdown();
  }

  if (leuteModel) {
    await leuteModel.shutdown();
  }

  if (channelManager) {
    await channelManager.shutdown();
  }

  if (objectEventsRef) {
    await objectEventsRef.shutdown();
  }

  closeInstance();
  console.log(`[${config.instanceName}] ✅ Shutdown complete`);
  process.exit(0);
}

startServer().catch(error => {
  console.error(`[${config.instanceName}] Fatal error:`, error);
  process.exit(1);
});
