/**
 * TypeScript ambient module declaration for ONE object interfaces
 * This creates the ambient module that can be extended by other files
 */

import type { Device } from './src/recipes/Device.js';
import type { DeviceCapabilityFilter } from './src/recipes/DeviceCapabilityFilter.js';
import type { NetworkDeviceInfo } from './src/recipes/NetworkDeviceInfo.js';
import type { OneInstanceInfo } from './src/recipes/OneInstanceInfo.js';

declare module '@OneObjectInterfaces' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {}

    export interface OneIdObjectInterfaces {}

    export interface OneVersionedObjectInterfaces {
        Device: Device;
        DeviceCapabilityFilter: DeviceCapabilityFilter;
        NetworkDeviceInfo: NetworkDeviceInfo;
        OneInstanceInfo: OneInstanceInfo;
    }
}
