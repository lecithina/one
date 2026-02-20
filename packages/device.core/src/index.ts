// device.core - Device discovery and management
// See docs/plans/2024-11-24-device-discovery-design.md for design

// Recipes
export * from './recipes/index.js';

// Services
export * from './services/displayName.js';

// Plans
export { NetworkDeviceInfoPlan } from './plans/NetworkDeviceInfoPlan.js';
export { DevicePlan } from './plans/DevicePlan.js';
export { DeviceDiscoveryPlan } from './plans/DeviceDiscoveryPlan.js';

export type {
    DiscoverySessionState,
    SessionStateCallback
} from './plans/DeviceDiscoveryPlan.js';

// Adapters
export { QuicVCDiscoveryAdapter } from './adapters/QuicVCDiscoveryAdapter.js';

export type {
    DiscoveryData,
    NetworkDeviceInfoData,
    CreateOrUpdateResponse
} from './plans/NetworkDeviceInfoPlan.js';

export type {
    DiscoveredDevice,
    DeviceIdentityCredential,
    DiscoveryServiceAdapter,
    AdapterLogger
} from './adapters/QuicVCDiscoveryAdapter.js';

export type {
    DevicePlanDependencies,
    RegisterDeviceOptions,
    DeviceData,
    RegisterDeviceResponse,
    DeviceOperationResponse,
    DeviceWithNetworkInfoResponse,
    LocalDeviceResponse
} from './plans/DevicePlan.js';

// Re-export relevant types from dependencies
export type { Supply, Demand } from '@refinio/one.discovery';
