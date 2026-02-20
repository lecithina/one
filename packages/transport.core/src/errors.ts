/**
 * Base error class for all transport errors
 * Follows "fail fast, no fallbacks" principle
 */
export class TransportError extends Error {
  constructor(
    message: string,
    public readonly code: TransportErrorCode,
    public readonly address?: any
  ) {
    super(message)
    this.name = 'TransportError'
    Error.captureStackTrace?.(this, TransportError)
  }
}

/**
 * Standard transport error codes
 */
export enum TransportErrorCode {
  CONNECTION_REFUSED = 'CONNECTION_REFUSED',
  NETWORK_UNREACHABLE = 'NETWORK_UNREACHABLE',
  TIMEOUT = 'TIMEOUT',
  ADDRESS_IN_USE = 'ADDRESS_IN_USE',
  CONNECTION_RESET = 'CONNECTION_RESET',
  CONNECTION_CLOSED = 'CONNECTION_CLOSED',
  INVALID_ADDRESS = 'INVALID_ADDRESS',
  NOT_CONNECTED = 'NOT_CONNECTED',
  ALREADY_LISTENING = 'ALREADY_LISTENING'
}
