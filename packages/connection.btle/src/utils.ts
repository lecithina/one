// packages/connection.btle/src/utils.ts

/**
 * Convert base64 string to Uint8Array
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    // Node.js
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  // Browser/React Native
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Convert Uint8Array to base64 string
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    // Node.js
    return Buffer.from(bytes).toString('base64');
  }
  // Browser/React Native
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert hex string to Uint8Array
 */
export function hexToUint8Array(hex: string): Uint8Array {
  const cleanHex = hex.replace(/[^0-9a-fA-F]/g, '');
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(cleanHex.substr(i * 2, 2), 16);
  }
  return bytes;
}

/**
 * Convert Uint8Array to hex string
 */
export function uint8ArrayToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Normalize UUID to standard format (lowercase, with dashes)
 */
export function normalizeUUID(uuid: string): string {
  const clean = uuid.toLowerCase().replace(/-/g, '');
  if (clean.length !== 32) {
    return uuid.toLowerCase();
  }
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

/**
 * Compare two UUIDs (case-insensitive, dash-insensitive)
 */
export function uuidsMatch(uuid1: string, uuid2: string): boolean {
  return normalizeUUID(uuid1) === normalizeUUID(uuid2);
}

/**
 * Chunk data for BLE transmission (respects MTU)
 */
export function chunkData(data: Uint8Array, mtu: number): Uint8Array[] {
  const chunkSize = Math.max(mtu - 3, 20); // Account for ATT header
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += chunkSize) {
    chunks.push(data.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Calculate signal strength category from RSSI
 */
export function rssiToStrength(rssi: number): 'excellent' | 'good' | 'fair' | 'weak' {
  if (rssi >= -50) return 'excellent';
  if (rssi >= -70) return 'good';
  if (rssi >= -85) return 'fair';
  return 'weak';
}
