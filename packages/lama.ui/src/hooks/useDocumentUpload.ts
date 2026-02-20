// packages/lama.ui/src/hooks/useDocumentUpload.ts
import { useState, useCallback } from 'react'

/**
 * Progress information for document extraction stages
 */
export interface ExtractionProgress {
  stage: 'reading' | 'extracting' | 'analyzing' | 'summarizing' | 'complete' | 'error'
  progress: number // 0-100
  message: string
  error?: string
}

export interface UseDocumentUploadOptions {
  /** Callback to create document AI (for FAB uploads) */
  onCreateDocumentAI?: (params: {
    file: File
    text: string
    onProgress: (progress: ExtractionProgress) => void
  }) => Promise<{ success: boolean; topicId?: string; error?: string }>

  /** Callback to add document to existing chat (for message uploads) */
  onAddToChat?: (params: {
    topicId: string
    file: File
    text: string
    onProgress: (progress: ExtractionProgress) => void
  }) => Promise<{ success: boolean; error?: string }>

  /** Callback when upload starts */
  onUploadStart?: () => void

  /** Callback when upload completes */
  onUploadComplete?: (topicId?: string) => void

  /** Callback on error */
  onError?: (error: string) => void
}

export interface DocumentUploadState {
  isUploading: boolean
  progress: ExtractionProgress | null
  error: string | null
}

export function useDocumentUpload(options: UseDocumentUploadOptions) {
  const [state, setState] = useState<DocumentUploadState>({
    isUploading: false,
    progress: null,
    error: null
  })

  const extractText = useCallback(async (file: File): Promise<string> => {
    const ext = file.name.split('.').pop()?.toLowerCase()

    if (ext === 'txt' || ext === 'md') {
      return await file.text()
    }

    if (ext === 'pdf') {
      // Use dynamic import for PDF extraction
      const { extractPDFText } = await import('../utils/pdf-extractor')
      const result = await extractPDFText(file)
      return result.text
    }

    if (ext === 'docx') {
      // DOCX extraction would need mammoth.js or similar
      // For now, return placeholder - implement in separate task
      throw new Error('DOCX extraction not yet implemented')
    }

    throw new Error(`Unsupported file type: ${ext}`)
  }, [])

  const handleProgress = useCallback((progress: ExtractionProgress) => {
    setState(prev => ({ ...prev, progress }))
  }, [])

  /**
   * Upload document to create new Document AI
   */
  const uploadForNewAI = useCallback(async (file: File) => {
    if (!options.onCreateDocumentAI) {
      console.error('onCreateDocumentAI not provided')
      return
    }

    setState({ isUploading: true, progress: null, error: null })
    options.onUploadStart?.()

    try {
      handleProgress({ stage: 'reading', progress: 10, message: 'Reading document...' })
      const text = await extractText(file)

      const result = await options.onCreateDocumentAI({
        file,
        text,
        onProgress: handleProgress
      })

      if (result.success) {
        setState({ isUploading: false, progress: null, error: null })
        options.onUploadComplete?.(result.topicId)
      } else {
        throw new Error(result.error || 'Failed to create document AI')
      }
    } catch (error: any) {
      const errorMsg = error.message || 'Upload failed'
      setState({ isUploading: false, progress: null, error: errorMsg })
      options.onError?.(errorMsg)
    }
  }, [options, extractText, handleProgress])

  /**
   * Upload document to add to existing chat
   */
  const uploadToChat = useCallback(async (file: File, topicId: string) => {
    if (!options.onAddToChat) {
      console.error('onAddToChat not provided')
      return
    }

    setState({ isUploading: true, progress: null, error: null })
    options.onUploadStart?.()

    try {
      handleProgress({ stage: 'reading', progress: 10, message: 'Reading document...' })
      const text = await extractText(file)

      const result = await options.onAddToChat({
        topicId,
        file,
        text,
        onProgress: handleProgress
      })

      if (result.success) {
        setState({ isUploading: false, progress: null, error: null })
        options.onUploadComplete?.()
      } else {
        throw new Error(result.error || 'Failed to add document to chat')
      }
    } catch (error: any) {
      const errorMsg = error.message || 'Upload failed'
      setState({ isUploading: false, progress: null, error: errorMsg })
      options.onError?.(errorMsg)
    }
  }, [options, extractText, handleProgress])

  const clearError = useCallback(() => {
    setState(prev => ({ ...prev, error: null }))
  }, [])

  return {
    ...state,
    uploadForNewAI,
    uploadToChat,
    clearError
  }
}
