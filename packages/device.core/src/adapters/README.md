# Device Discovery Adapters

This directory contains adapters that bridge external discovery systems to the device.core Plans layer.

## QuicVCDiscoveryAdapter

Adapts QuicVC device discovery events to NetworkDeviceInfo format.

### Purpose

The QuicVCDiscoveryAdapter listens to QuicVC device discovery events (from BTLE, UDP, or manual discovery) and automatically stores discovered devices as NetworkDeviceInfo objects in ONE.core storage.

### Architecture

```
QuicVC Discovery Service
         ↓
   (DiscoveredDevice events)
         ↓
QuicVCDiscoveryAdapter
         ↓
   (transforms to DiscoveryData)
         ↓
NetworkDeviceInfoPlan
         ↓
   (stores as NetworkDeviceInfo)
         ↓
    ONE.core Storage
```

### Usage Example

```typescript
import { QuicVCDiscoveryAdapter } from '@refinio/device.core';
import { NetworkDeviceInfoPlan } from '@refinio/device.core';

// Initialize plan with ONE.core instance
const networkDeviceInfoPlan = new NetworkDeviceInfoPlan(nodeOneCore);

// Create adapter
const adapter = new QuicVCDiscoveryAdapter(networkDeviceInfoPlan);

// Initialize with your discovery service
await adapter.initialize(discoveryService);

// Adapter now automatically handles device discovery events
// and stores them as NetworkDeviceInfo objects

// Later, when shutting down:
await adapter.shutdown();
```

### Discovery Method Mapping

The adapter maps QuicVC discovery methods to NetworkDeviceInfo network types:

| Discovery Method | Network Type |
|-----------------|--------------|
| `btle`          | `btle`       |
| `udp`           | `wifi`       |
| `manual`        | `wifi`       |

### MAC Address Generation

Since QuicVC devices may not always report MAC addresses, the adapter generates deterministic MAC addresses from device IDs:

- Same device ID always produces the same MAC address
- Generated MACs have the locally administered bit set (bit 1 of first byte)
- Format: `XX:XX:XX:XX:XX:XX` (uppercase hex with colons)

### Events Handled

1. **Device Discovered**: Creates or updates NetworkDeviceInfo with latest data
2. **Device Lost**: Logs the event (future: could update status/lastSeen)

### Error Handling

The adapter handles errors gracefully:
- Failed storage operations are logged but don't crash the adapter
- Invalid device data is caught and logged
- Discovery service remains active even if individual device handling fails

### Platform Agnostic

The adapter is platform-agnostic and works with any DiscoveryService implementation:
- No Electron dependencies
- No browser-specific code
- No Node.js-specific code
- Uses dependency injection for the discovery service

### Testing

Comprehensive test suite with 13 tests covering:
- Initialization and event registration
- Device discovery transformation
- Discovery method mapping (UDP, BTLE, manual)
- MAC address generation
- Error handling
- Device lost events
- Shutdown

Run tests:
```bash
npm test QuicVCDiscoveryAdapter.test.ts
```
