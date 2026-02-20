# CLAUDE.md

This file provides guidance to Claude Code when working with device.core.

## Overview

**device.core** is a device discovery and management library for heterogeneous devices (one.core, ESP, BTLE, etc.) built on the ONE platform.

## Directory Structure

```
device.core/
├── src/
│   ├── recipes/           # ONE.core recipe definitions
│   │   ├── Device.ts
│   │   ├── NetworkDeviceInfo.ts
│   │   ├── OneInstanceInfo.ts
│   │   └── DeviceCapabilityFilter.ts
│   ├── services/          # Core services
│   │   └── displayName.ts
│   └── index.ts           # Main exports
├── lib/                   # Build output (co-located with source)
├── package.json
├── tsconfig.json
└── README.md
```

## Build System

```bash
pnpm build   # Compile TypeScript
pnpm watch   # Watch mode
pnpm clean   # Remove lib/
pnpm test    # Run vitest tests
```

## Core Recipes

### Device (Logical Device)
- **ID fields**: `name` (user-given) + `owner` (Person)
- **Purpose**: User-friendly device identity
- **References**: One or more NetworkDeviceInfo/OneInstanceInfo objects

### NetworkDeviceInfo (Physical Network Interfaces)
- **ID field**: `mac` (MAC address - universal for physical devices)
- **Purpose**: Network-specific discovery information
- **Types**: BTLE, WiFi, Ethernet, ESP

### OneInstanceInfo (ONE.core Instances)
- **ID field**: `instanceId` (SHA256IdHash<Instance>)
- **Purpose**: References to ONE.core Instance objects
- **Note**: Cannot use MAC - uses Instance which has name + owner

### DeviceCapabilityFilter (Access Control)
- **ID fields**: `device` + `user`
- **Purpose**: Per-user, per-device capability restrictions
- **Note**: Separate from trust - this is "what can it do?" not "do I trust it?"

## Integration Points

### With one.discovery
- Devices create Supply/Demand objects for capabilities
- Use RegistryPlan for indexing
- Use MatchingPlan for finding devices by capability

### With trust.core
- Reuse TrustRelationship recipe
- Device trust uses same levels: 'self' | 'high' | 'medium' | 'low'
- TrustRelationship.context can indicate "device-trust"

## Discovery State

NetworkDeviceInfo includes discovery state fields:
- `discoveryStatus?: 'new' | 'dismissed' | 'queried' | 'connected' | 'owned'`
- `blocked?: boolean` (orthogonal to status)

See: `docs/plans/2025-11-28-device-discovery-state-design.md`

## Event-Sourced Metadata (Future)

**TODO**: When device info changes, capture contextual metadata:
- GPS location at time of change
- Network SSID / connection context
- Other environmental data

This follows an event-sourcing pattern - device state changes become events with rich context.

## Lifecycle Tracking

**IMPORTANT**: Lifecycle information (firstSeen, lastSeen, status changes) does NOT belong in device recipes.

Instead:
- Use Story objects to track device events
- Use Assembly objects to aggregate lifecycle information
- Device objects remain clean and immutable

## Display Name Generation

Use `computeDeviceDisplayName()` to get human-readable names:
- Priority: manufacturer + model
- Fallback: mDNS name, platform + version, MAC address

## Related Documentation

- Design: `docs/plans/2024-11-24-device-discovery-design.md`
- Implementation plan: `docs/plans/2024-11-24-device-core-implementation.md`
