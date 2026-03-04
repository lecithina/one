import { execFile } from 'child_process';

export interface NetBirdPeer {
  ip: string;
  fqdn: string;
  publicKey: string;
  connStatus: string;
}

export interface NetBirdLocalState {
  ip: string;
  fqdn: string;
  publicKey: string;
  connected: boolean;
}

export type ExecCommand = (
  cmd: string,
  args: string[],
) => Promise<string>;

function defaultExecCommand(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 5000 }, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(stdout);
    });
  });
}

export interface NetBirdClientOptions {
  execCommand?: ExecCommand;
}

/**
 * Client for NetBird mesh network.
 * Queries the local netbird CLI to discover mesh peers.
 */
export class NetBirdClient {
  private execCommand: ExecCommand;

  constructor(options: NetBirdClientOptions = {}) {
    this.execCommand = options.execCommand ?? defaultExecCommand;
  }

  async isRunning(): Promise<boolean> {
    try {
      const output = await this.execCommand('netbird', ['status', '--json']);
      const data = JSON.parse(output);
      return data.managementState === 'Connected' || data.signalState === 'Connected';
    } catch {
      return false;
    }
  }

  async getConnectedPeers(): Promise<NetBirdPeer[]> {
    const output = await this.execCommand('netbird', ['status', '--json']);
    const data = JSON.parse(output);

    const peers = data.peers ?? {};
    // peers is an object keyed by publicKey
    return Object.entries(peers)
      .filter(([, p]: [string, any]) => p.connStatus === 'Connected')
      .map(([publicKey, p]: [string, any]) => ({
        ip: p.netbirdIp,
        fqdn: p.fqdn,
        publicKey,
        connStatus: p.connStatus,
      }));
  }

  async getLocalPeerState(): Promise<NetBirdLocalState | null> {
    try {
      const output = await this.execCommand('netbird', ['status', '--json']);
      const data = JSON.parse(output);

      if (!data.netbirdIp) return null;

      return {
        ip: data.netbirdIp,
        fqdn: data.fqdn ?? '',
        publicKey: data.publicKey ?? '',
        connected: data.managementState === 'Connected',
      };
    } catch {
      return null;
    }
  }
}
