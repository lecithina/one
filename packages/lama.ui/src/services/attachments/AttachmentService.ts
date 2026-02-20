/**
 * AttachmentService - Platform-agnostic types/interfaces only
 *
 * This file contains ONLY type definitions.
 * Platform implementations:
 * - lama.browser: browser-ui/src/services/attachments/AttachmentService.ts
 * - lama.cube/electron-ui: electron-ui/src/services/attachments/AttachmentService.ts
 * - lama.cube/main: main/services/attachments/AttachmentService.ts
 */

export interface MessageAttachment {
  hash: string
  type: 'blob' | 'clob' | 'document'
  mimeType: string
  name: string
  size: number
  thumbnailHash?: string
}

export interface AttachmentMetadata {
  name: string
  mimeType: string
  size: number
}

/**
 * Platform-agnostic AttachmentService interface
 * Each platform must implement this interface
 */
export interface IAttachmentService {
  storeAttachment(
    data: ArrayBuffer | Uint8Array | string,
    metadata: {
      name: string
      mimeType: string
      size?: number
    }
  ): Promise<MessageAttachment>

  getAttachment(
    hash: string,
    options?: { type?: 'blob' | 'clob' | 'document'; name?: string; mimeType?: string }
  ): Promise<{
    data: ArrayBuffer
    metadata: AttachmentMetadata
  }>

  getAttachmentMetadata(hash: string): Promise<AttachmentMetadata>

  storeMultiple(
    attachments: Array<{
      data: ArrayBuffer | Uint8Array | string
      metadata: {
        name: string
        mimeType: string
        size?: number
      }
    }>
  ): Promise<MessageAttachment[]>

  processFile(file: File): Promise<MessageAttachment>

  processFiles(files: File[]): Promise<MessageAttachment[]>

  getDataUrl(hash: string): Promise<string>
}
