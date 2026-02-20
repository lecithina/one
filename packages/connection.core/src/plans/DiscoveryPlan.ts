/**
 * DiscoveryPlan - Platform-agnostic device discovery
 *
 * Manages device discovery through BTLE and UDP services.
 * Aggregates discovered devices and provides connection initiation.
 */

import type {
  DiscoveredDevice,
  DiscoveryService,
  BLTEDiscoveryService,
  StartDiscoveryRequest,
  StartDiscoveryResponse,
  StopDiscoveryRequest,
  StopDiscoveryResponse,
  GetDiscoveredDevicesRequest,
  GetDiscoveredDevicesResponse
} from '../types/quicvc-types.js';

export interface DiscoveryPlanConfig {
  /**
   * BTLE discovery service (optional)
   * Provided by connection.btle package
   */
  blteService?: BLTEDiscoveryService;

  /**
   * UDP discovery service (optional)
   * Provided by connection.udp package
   */
  udpService?: DiscoveryService;

  /**
   * Device timeout in milliseconds
   * Devices not seen for this duration are removed
   */
  deviceTimeout?: number;

  /**
   * Cleanup interval in milliseconds
   * How often to check for timed-out devices
   */
  cleanupInterval?: number;
}

export class DiscoveryPlan {
  private readonly blteService?: BLTEDiscoveryService;
  private readonly udpService?: DiscoveryService;
  private readonly deviceTimeout: number;
  private readonly cleanupInterval: number;

  private discoveredDevices: Map<string, DiscoveredDevice> = new Map();
  private isRunning: boolean = false;
  private cleanupTimer?: NodeJS.Timeout;

  // Event callbacks
  private onDeviceDiscoveredCallbacks: Array<(device: DiscoveredDevice) => void> = [];
  private onDeviceLostCallbacks: Array<(deviceId: string) => void> = [];

  constructor(config: DiscoveryPlanConfig) {
    this.blteService = config.blteService;
    this.udpService = config.udpService;
    this.deviceTimeout = config.deviceTimeout ?? 30000; // 30s default
    this.cleanupInterval = config.cleanupInterval ?? 5000; // 5s default

    if (!this.blteService && !this.udpService) {
      throw new Error('At least one discovery service (BTLE or UDP) must be provided');
    }

    this.setupServiceCallbacks();
  }

  /**
   * Start device discovery
   */
  async startDiscovery(request: StartDiscoveryRequest): Promise<StartDiscoveryResponse> {
    if (this.isRunning) {
      return {
        success: false,
        methods: [],
        error: 'Discovery already running'
      };
    }

    const methods = request.methods ?? ['btle', 'udp'];
    const startedMethods: ('btle' | 'udp')[] = [];
    const errors: string[] = [];

    // Start BTLE discovery
    if (methods.includes('btle') && this.blteService) {
      try {
        await this.blteService.start();
        startedMethods.push('btle');
      } catch (error) {
        errors.push(`BTLE: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Start UDP discovery
    if (methods.includes('udp') && this.udpService) {
      try {
        await this.udpService.start();
        startedMethods.push('udp');
      } catch (error) {
        errors.push(`UDP: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    if (startedMethods.length === 0) {
      return {
        success: false,
        methods: [],
        error: errors.join('; ')
      };
    }

    this.isRunning = true;
    this.startCleanupTimer();

    return {
      success: true,
      methods: startedMethods,
      error: errors.length > 0 ? errors.join('; ') : undefined
    };
  }

  /**
   * Stop device discovery
   */
  async stopDiscovery(_request: StopDiscoveryRequest): Promise<StopDiscoveryResponse> {
    if (!this.isRunning) {
      return {
        success: false,
        error: 'Discovery not running'
      };
    }

    const errors: string[] = [];

    // Stop BTLE
    if (this.blteService) {
      try {
        await this.blteService.stop();
      } catch (error) {
        errors.push(`BTLE: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Stop UDP
    if (this.udpService) {
      try {
        await this.udpService.stop();
      } catch (error) {
        errors.push(`UDP: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    this.isRunning = false;
    this.stopCleanupTimer();

    return {
      success: true,
      error: errors.length > 0 ? errors.join('; ') : undefined
    };
  }

  /**
   * Get currently discovered devices
   */
  async getDiscoveredDevices(
    _request: GetDiscoveredDevicesRequest
  ): Promise<GetDiscoveredDevicesResponse> {
    return {
      devices: Array.from(this.discoveredDevices.values())
    };
  }

  /**
   * Register callback for device discovered events
   */
  onDeviceDiscovered(callback: (device: DiscoveredDevice) => void): void {
    this.onDeviceDiscoveredCallbacks.push(callback);
  }

  /**
   * Register callback for device lost events
   */
  onDeviceLost(callback: (deviceId: string) => void): void {
    this.onDeviceLostCallbacks.push(callback);
  }

  /**
   * Get a specific discovered device
   */
  getDevice(deviceId: string): DiscoveredDevice | undefined {
    return this.discoveredDevices.get(deviceId);
  }

  /**
   * Manually add a device (for testing or manual connections)
   */
  addDevice(device: DiscoveredDevice): void {
    this.handleDeviceDiscovered(device);
  }

  /**
   * Clear all discovered devices
   */
  clearDevices(): void {
    this.discoveredDevices.clear();
  }

  /**
   * Check if discovery is running
   */
  isDiscovering(): boolean {
    return this.isRunning;
  }

  /**
   * Setup callbacks for discovery services
   */
  private setupServiceCallbacks(): void {
    // BTLE callbacks
    if (this.blteService) {
      this.blteService.onDeviceDiscovered((device) => {
        this.handleDeviceDiscovered(device);
      });

      this.blteService.onDeviceLost((deviceId) => {
        this.handleDeviceLost(deviceId);
      });
    }

    // UDP callbacks
    if (this.udpService) {
      this.udpService.onDeviceDiscovered((device: DiscoveredDevice) => {
        this.handleDeviceDiscovered(device);
      });

      this.udpService.onDeviceLost((deviceId: string) => {
        this.handleDeviceLost(deviceId);
      });
    }
  }

  /**
   * Handle device discovered from any service
   */
  private handleDeviceDiscovered(device: DiscoveredDevice): void {
    const existing = this.discoveredDevices.get(device.deviceId);
    const now = Date.now();

    if (existing) {
      // Update existing device
      existing.lastSeen = now;
      existing.address = device.address;
      existing.port = device.port;
      existing.rssi = device.rssi;
      // Don't update credential or discoveryMethod
    } else {
      // New device
      const newDevice: DiscoveredDevice = {
        ...device,
        discoveredAt: now,
        lastSeen: now
      };
      this.discoveredDevices.set(device.deviceId, newDevice);

      // Notify callbacks
      for (const callback of this.onDeviceDiscoveredCallbacks) {
        try {
          callback(newDevice);
        } catch (error) {
          console.error('Error in onDeviceDiscovered callback:', error);
        }
      }
    }
  }

  /**
   * Handle device lost from any service
   */
  private handleDeviceLost(deviceId: string): void {
    const device = this.discoveredDevices.get(deviceId);
    if (device) {
      this.discoveredDevices.delete(deviceId);

      // Notify callbacks
      for (const callback of this.onDeviceLostCallbacks) {
        try {
          callback(deviceId);
        } catch (error) {
          console.error('Error in onDeviceLost callback:', error);
        }
      }
    }
  }

  /**
   * Start cleanup timer to remove stale devices
   */
  private startCleanupTimer(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanupStaleDevices();
    }, this.cleanupInterval);
  }

  /**
   * Stop cleanup timer
   */
  private stopCleanupTimer(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  /**
   * Remove devices that haven't been seen recently
   */
  private cleanupStaleDevices(): void {
    const now = Date.now();
    const staleDevices: string[] = [];

    for (const [deviceId, device] of this.discoveredDevices.entries()) {
      if (now - device.lastSeen > this.deviceTimeout) {
        staleDevices.push(deviceId);
      }
    }

    for (const deviceId of staleDevices) {
      this.handleDeviceLost(deviceId);
    }
  }

  /**
   * Cleanup resources
   */
  async dispose(): Promise<void> {
    if (this.isRunning) {
      await this.stopDiscovery({});
    }
    this.onDeviceDiscoveredCallbacks = [];
    this.onDeviceLostCallbacks = [];
    this.discoveredDevices.clear();
  }
}
