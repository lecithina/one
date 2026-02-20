import http from 'http';
import { OneConnectionPlan } from '../plans/OneConnectionPlan.js';
import type LeuteModel from '@refinio/one.models-exp/lib/models/Leute/LeuteModel.js';

/**
 * HTTP REST API Server for refinio.api
 * Provides REST endpoints for connection management, contacts, etc.
 * Later will be wrapped with QUICVC for secure transport
 */
export class HttpRestServer {
  private server: http.Server | null = null;
  private connectionPlan: OneConnectionPlan;
  private leuteModel: LeuteModel;
  private port: number;

  constructor(connectionPlan: OneConnectionPlan, leuteModel: LeuteModel, port: number) {
    this.connectionPlan = connectionPlan;
    this.leuteModel = leuteModel;
    this.port = port;
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer(async (req, res) => {
        // CORS headers
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.writeHead(200);
          res.end();
          return;
        }

        try {
          await this.handleRequest(req, res);
        } catch (error: any) {
          console.error('Request handling error:', error);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: error.message }));
        }
      });

      this.server.listen(this.port, () => {
        console.log(`HTTP REST API listening on port ${this.port}`);
        resolve();
      });

      this.server.on('error', reject);
    });
  }

  async stop(): Promise<void> {
    if (this.server) {
      return new Promise((resolve) => {
        this.server!.close(() => {
          console.log('HTTP REST API stopped');
          resolve();
        });
      });
    }
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = req.url || '/';
    const method = req.method || 'GET';

    console.log(`${method} ${url}`);

    // Health check
    if (url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    // POST /api/connections/create-invite - Create invitation
    if (url === '/api/connections/create-invite' && method === 'POST') {
      console.log('[HttpRestServer] Received POST /api/connections/create-invite');

      try {
        const invite = await this.connectionPlan.createInvite();
        const inviteUrl = `https://one.refinio.net/invite#${encodeURIComponent(JSON.stringify(invite))}`;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ inviteUrl, invitation: invite }));
      } catch (error: any) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message || 'Failed to create invite' }));
      }
      return;
    }

    // POST /api/connections/invite - Accept invitation and establish connection
    if (url === '/api/connections/invite' && method === 'POST') {
      console.log('[HttpRestServer] Received POST /api/connections/invite');
      const body = await this.readBody(req);
      console.log('[HttpRestServer] Request body:', body);
      const data = JSON.parse(body);
      console.log('[HttpRestServer] Parsed JSON:', JSON.stringify(data, null, 2));

      // Parse invitation from URL or direct data
      let inviteData;
      if (data.inviteUrl) {
        const hashPart = data.inviteUrl.split('#')[1];
        const decoded = decodeURIComponent(hashPart);
        inviteData = JSON.parse(decoded);
        console.log('[HttpRestServer] Parsed invite from URL:', JSON.stringify(inviteData, null, 2));
      } else if (data.invitation) {
        inviteData = data.invitation;
        console.log('[HttpRestServer] Using direct invitation data:', JSON.stringify(inviteData, null, 2));
      } else {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Missing inviteUrl or invitation' }));
        return;
      }

      console.log('[HttpRestServer] Calling connectionPlan.connectWithInvite...');
      try {
        const result = await this.connectionPlan.connectWithInvite(
          inviteData.url,
          inviteData.publicKey,
          inviteData.token
        );
        console.log('[HttpRestServer] Result:', JSON.stringify(result, null, 2));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          personId: result.personId,
          instanceId: result.remoteInstanceId,
          connectionId: result.remoteInstanceId
        }));
      } catch (error: any) {
        console.error('[HttpRestServer] Connection failed:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message || 'Connection failed' }));
      }
      return;
    }

    // GET /api/connections/status - Get connection status
    if (url === '/api/connections/status' && method === 'GET') {
      const result = this.connectionPlan.getStatus();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }

    // GET /api/connections - List active connections
    if (url === '/api/connections' && method === 'GET') {
      const connections = this.connectionPlan.listConnections();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(connections));
      return;
    }

    // GET /api/contacts - List contacts
    if (url === '/api/contacts' && method === 'GET') {
      const contacts = await this.leuteModel.others();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(contacts.map((c: any) => ({
        someoneId: c.someoneId,
        mainProfile: c.mainProfile,
        identities: c.identities ? (c.identities instanceof Map ? Array.from(c.identities.entries()) : c.identities) : []
      }))));
      return;
    }

    // 404 for unknown routes
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  }

  private readBody(req: http.IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => {
        body += chunk.toString();
      });
      req.on('end', () => {
        resolve(body);
      });
      req.on('error', reject);
    });
  }
}
