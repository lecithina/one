import type { TransportCredentials } from '@refinio/transport.core'

/**
 * ICE server configuration from WebRTC
 */
export interface RTCIceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

/**
 * Get ICE servers with priority: credentials > env vars > defaults
 */
export function getIceServers(
  credentials?: TransportCredentials
): RTCIceServer[] {
  // Priority 1: Explicit credentials
  if (credentials?.turnCredentials) {
    return [credentials.turnCredentials as RTCIceServer]
  }

  // Priority 2: Environment variables
  const stunUrls = process.env.WEBRTC_STUN_URLS
  const turnUrls = process.env.WEBRTC_TURN_URLS

  if (stunUrls || turnUrls) {
    const servers: RTCIceServer[] = []

    if (stunUrls) {
      servers.push({ urls: stunUrls.split(',') })
    }

    if (turnUrls) {
      servers.push({
        urls: turnUrls.split(','),
        username: process.env.WEBRTC_TURN_USERNAME,
        credential: process.env.WEBRTC_TURN_CREDENTIAL
      })
    }

    return servers
  }

  // Priority 3: Default public STUN
  return [{ urls: 'stun:stun.l.google.com:19302' }]
}
