// device.core recipes
export * from './Device.js';
export * from './DeviceCapabilityFilter.js';
export * from './NetworkDeviceInfo.js';
export * from './OneInstanceInfo.js';

// Import recipe definitions for registration
import { DeviceRecipe, DeviceReverseMap } from './Device.js';
import { DeviceCapabilityFilterRecipe } from './DeviceCapabilityFilter.js';
import { NetworkDeviceInfoRecipe, NetworkDeviceInfoReverseMap } from './NetworkDeviceInfo.js';
import { OneInstanceInfoRecipe, OneInstanceInfoReverseMap } from './OneInstanceInfo.js';

// All recipes array for ONE.core registration
export const DeviceCoreRecipes = [
  DeviceRecipe,
  DeviceCapabilityFilterRecipe,
  NetworkDeviceInfoRecipe,
  OneInstanceInfoRecipe
];

// Reverse maps for querying
export const DeviceCoreReverseMaps = [
  DeviceReverseMap,
  NetworkDeviceInfoReverseMap,
  OneInstanceInfoReverseMap
];
