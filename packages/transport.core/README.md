# @transport/core

Platform-agnostic transport layer interfaces for Refinio ONE.

Pure TypeScript interfaces with no platform dependencies.

## Usage

```typescript
import { Transport, Connection, Listener } from '@transport/core'
```

See implementation packages:
- `@transport/node` - Node.js implementation (UDP, WebRTC)
- `@transport/browser` - Browser implementation (WebRTC only)
