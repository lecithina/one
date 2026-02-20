# device.core

Device discovery and management for the ONE platform.

## Features

- Discover devices across multiple network types (BTLE, WiFi, Ethernet, ONE.core instances)
- Manage device identity separate from network interfaces
- Trust integration via trust.core
- Capability management via one.discovery Supply/Demand pattern
- Pluggable discovery strategies

## Installation

```bash
npm install @refinio/device.core
```

## Status

**In Development** - See `docs/plans/2024-11-24-device-discovery-design.md` for complete design.

## Architecture

- `recipes/` - ONE.core recipe definitions
- `plans/` - DevicePlan API
- `services/` - Discovery, connection, capability management
- `strategies/` - Pluggable discovery implementations
