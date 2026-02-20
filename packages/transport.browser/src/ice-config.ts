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
 * Get ICE servers with priority: credentials > build-time env > defaults
 *
 * For browser builds, use Vite's import.meta.env with VITE_ prefix:
 * - VITE_WEBRTC_STUN_URLS
 * - VITE_WEBRTC_TURN_URLS
 * - VITE_WEBRTC_TURN_USERNAME
 * - VITE_WEBRTC_TURN_CREDENTIAL
 */
export function getIceServers(
  credentials?: TransportCredentials
): RTCIceServer[] {
  // Priority 1: Explicit credentials
  if (credentials?.turnCredentials) {
    return [credentials.turnCredentials as RTCIceServer]
  }

  // Priority 2: Build-time environment variables (Vite injects these)
  const env = (import.meta as any).env || {}
  const stunUrls = env.VITE_WEBRTC_STUN_URLS
  const turnUrls = env.VITE_WEBRTC_TURN_URLS

  if (stunUrls || turnUrls) {
    const servers: RTCIceServer[] = []

    if (stunUrls) {
      servers.push({ urls: stunUrls.split(',') })
    }

    if (turnUrls) {
      servers.push({
        urls: turnUrls.split(','),
        username: env.VITE_WEBRTC_TURN_USERNAME,
        credential: env.VITE_WEBRTC_TURN_CREDENTIAL
      })
    }

    return servers
  }

  // Priority 3: Default public STUN
  return [{ urls: 'stun:stun.l.google.com:19302' }]
}
