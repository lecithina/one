# @transport/browser

Browser WebRTC transport implementation for Refinio ONE.

Uses native `RTCPeerConnection` and `RTCDataChannel` APIs.

## Usage

```typescript
import { WebRTCTransport } from '@transport/browser'

// Provide signaling channel implementation
const signaling = new MySignalingChannel()
const transport = new WebRTCTransport(signaling)

// Listen for incoming connections
const listener = await transport.listen()
listener.on('connection', (conn) => {
  conn.on('data', (data) => console.log('Received:', data))
})

// Connect to peer
const conn = await transport.connect({ host: 'peer-id', port: 0 })
await conn.send(new Uint8Array([1, 2, 3]))
```

## ICE Server Configuration

Priority order:
1. Explicit `TransportCredentials.turnCredentials`
2. Environment variables (`WEBRTC_STUN_URLS`, `WEBRTC_TURN_URLS`)
3. Default public STUN (`stun:stun.l.google.com:19302`)
