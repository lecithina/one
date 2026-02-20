# @transport/node

Node.js transport implementation for Refinio ONE.

Provides UDP transport using Node.js `dgram` module.

## Usage

```typescript
import { UDPTransport } from '@transport/node'

const transport = new UDPTransport()
await transport.listen({ port: 5000 })

const conn = await transport.connect({ host: 'localhost', port: 5001 })
await conn.send(new Uint8Array([1, 2, 3]))
```
