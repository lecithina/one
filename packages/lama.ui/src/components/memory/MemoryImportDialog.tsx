/**
 * MemoryImportDialog - Import portable memory HTML documents
 *
 * Flow:
 * 1. User selects file or drops HTML
 * 2. Preview shows memory info, signer, trust status
 * 3. User confirms import (prompted for unknown signers)
 * 4. Memory is imported and restored
 */

import { useState, useRef, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Button } from '../ui/button'
import { usePlans } from '@refinio/ui.core'
import {
  Upload,
  FileText,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Shield,
  ShieldAlert,
  ShieldQuestion,
  User,
  Clock,
  FileCode
} from 'lucide-react'
import { extractPDFText, isPDF } from '../../utils/pdf-extractor'
import { format } from 'date-fns'

interface MemoryImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported?: (result: { memoryHash: string; memoryIdHash: string }) => void
}

type ImportState = 'idle' | 'previewing' | 'extracting' | 'importing' | 'success' | 'error'

interface PreviewData {
  // Existing LAMA memory import fields
  title?: string
  author?: string
  signer?: {
    personId: string
    name?: string
    signingKey: string
    signedAt: number
  }
  signatureValid?: boolean
  signerTrusted?: boolean
  trustReason?: string
  // New: document ingestion fields
  isExternalDocument?: boolean
  documentType?: 'pdf' | 'html' | 'url'
  pageCount?: number
  extractedText?: string
  filename?: string
  documentBlob?: ArrayBuffer
}

export function MemoryImportDialog({
  open,
  onOpenChange,
  onImported
}: MemoryImportDialogProps) {
  const { memory, ingestion } = usePlans()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [state, setState] = useState<ImportState>('idle')
  const [htmlContent, setHtmlContent] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreviewData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<{
    memoryHash: string
    memoryIdHash: string
  } | null>(null)

  const reset = useCallback(() => {
    setState('idle')
    setHtmlContent(null)
    setPreview(null)
    setError(null)
    setImportResult(null)
  }, [])

  const handleClose = useCallback(() => {
    onOpenChange(false)
    // Reset after animation
    setTimeout(reset, 200)
  }, [onOpenChange, reset])

  const handlePDFFile = useCallback(async (file: File) => {
    setState('extracting')
    setError(null)

    try {
      const result = await extractPDFText(file)
      const blob = await file.arrayBuffer()

      setPreview({
        title: result.metadata.title || file.name.replace('.pdf', ''),
        author: result.metadata.author,
        isExternalDocument: true,
        documentType: 'pdf',
        pageCount: result.pageCount,
        extractedText: result.text,
        filename: file.name,
        documentBlob: blob
      })
      setState('idle')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract PDF')
      setState('error')
    }
  }, [])

  const handleFileSelect = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    // Reset input for re-selection
    event.target.value = ''

    if (isPDF(file)) {
      await handlePDFFile(file)
    } else {
      // Existing HTML handling
      const reader = new FileReader()
      reader.onload = async (e) => {
        const content = e.target?.result as string
        setHtmlContent(content)
        await loadPreview(content)
      }
      reader.onerror = () => {
        setError('Failed to read file')
        setState('error')
      }
      reader.readAsText(file)
    }
  }, [handlePDFFile])

  const handleDrop = useCallback(async (event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()

    const file = event.dataTransfer.files?.[0]
    if (!file) return

    // Check file type
    const isHtml = file.name.endsWith('.html') || file.type.includes('html')
    const isPdf = isPDF(file)

    if (!isHtml && !isPdf) {
      setError('Please drop an HTML or PDF file')
      setState('error')
      return
    }

    if (isPdf) {
      await handlePDFFile(file)
    } else {
      const reader = new FileReader()
      reader.onload = async (e) => {
        const content = e.target?.result as string
        setHtmlContent(content)
        await loadPreview(content)
      }
      reader.onerror = () => {
        setError('Failed to read file')
        setState('error')
      }
      reader.readAsText(file)
    }
  }, [handlePDFFile])

  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }, [])

  const loadPreview = async (html: string) => {
    setState('previewing')
    setError(null)

    try {
      const result = await memory.previewImport({ html })

      if (!result.success) {
        setError(result.error || 'Failed to preview memory')
        setState('error')
        return
      }

      setPreview({
        title: result.title,
        author: result.author,
        signer: result.signer,
        signatureValid: result.signatureValid,
        signerTrusted: result.signerTrusted,
        trustReason: result.trustReason
      })
      setState('idle')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview memory')
      setState('error')
    }
  }

  const handleImport = async () => {
    if (!htmlContent) return

    setState('importing')
    setError(null)

    try {
      const result = await memory.importMemory({ html: htmlContent })

      if (!result.success) {
        setError(result.error || 'Failed to import memory')
        setState('error')
        return
      }

      setImportResult({
        memoryHash: result.memoryHash!,
        memoryIdHash: result.memoryIdHash!
      })
      setState('success')
      onImported?.({
        memoryHash: result.memoryHash!,
        memoryIdHash: result.memoryIdHash!
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import memory')
      setState('error')
    }
  }

  const handleIngestion = async () => {
    if (!preview?.isExternalDocument || !preview.extractedText) return
    if (!ingestion) {
      setError('Document ingestion not available on this platform')
      setState('error')
      return
    }

    setState('importing')
    setError(null)

    try {
      const result = await ingestion.startIngestion({
        title: preview.title || preview.filename || 'Untitled Document',
        content: preview.extractedText,
        documentBlob: preview.documentBlob,
        mimeType: 'application/pdf',
        filename: preview.filename || 'document.pdf',
        metadata: {
          author: preview.author,
          pageCount: preview.pageCount,
        }
      })

      if (!result.success) {
        setError(result.error || 'Failed to start ingestion')
        setState('error')
        return
      }

      // Success - navigate to the topic
      setImportResult({
        memoryHash: result.topicId!,
        memoryIdHash: result.topicId!
      })
      setState('success')

      // Notify parent and potentially navigate
      onImported?.({
        memoryHash: result.topicId!,
        memoryIdHash: result.topicId!
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start ingestion')
      setState('error')
    }
  }

  const renderTrustBadge = () => {
    if (!preview) return null

    if (!preview.signer) {
      return (
        <div className="flex items-center gap-2 text-muted-foreground">
          <ShieldQuestion className="h-4 w-4" />
          <span className="text-sm">Unsigned document</span>
        </div>
      )
    }

    if (!preview.signatureValid) {
      return (
        <div className="flex items-center gap-2 text-red-600">
          <XCircle className="h-4 w-4" />
          <span className="text-sm">Invalid signature</span>
        </div>
      )
    }

    if (preview.signerTrusted) {
      return (
        <div className="flex items-center gap-2 text-green-600">
          <Shield className="h-4 w-4" />
          <span className="text-sm">Trusted signer</span>
        </div>
      )
    }

    return (
      <div className="flex items-center gap-2 text-amber-600">
        <ShieldAlert className="h-4 w-4" />
        <span className="text-sm">Unknown signer</span>
      </div>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Import Memory</DialogTitle>
          <DialogDescription>
            Import a memory document (.html) or extract knowledge from a PDF
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {/* File Selection / Drop Zone */}
          {!preview && state !== 'success' && (
            <div
              className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
            >
              <Upload className="h-10 w-10 mx-auto mb-4 text-muted-foreground" />
              <p className="text-sm text-muted-foreground mb-2">
                Drop a file here, or click to select
              </p>
              <p className="text-xs text-muted-foreground">
                Accepts .html (LAMA exports) or .pdf (documents for extraction)
              </p>
            </div>
          )}

          {/* External Document Preview (PDF) */}
          {preview && preview.isExternalDocument && state !== 'success' && (
            <div className="space-y-4">
              {/* Document Info */}
              <div className="border rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <FileCode className="h-5 w-5 text-primary mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium truncate">
                      {preview.title || preview.filename || 'Untitled Document'}
                    </h4>
                    <div className="text-sm text-muted-foreground space-y-1 mt-1">
                      {preview.author && (
                        <p>Author: {preview.author}</p>
                      )}
                      {preview.pageCount && (
                        <p>{preview.pageCount} pages</p>
                      )}
                      {preview.extractedText && (
                        <p>{preview.extractedText.length.toLocaleString()} characters extracted</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Text Preview */}
              {preview.extractedText && (
                <div className="border rounded-lg p-4">
                  <h4 className="text-sm font-medium mb-2">Content Preview</h4>
                  <p className="text-sm text-muted-foreground line-clamp-4 break-words whitespace-pre-wrap">
                    {preview.extractedText.slice(0, 500)}...
                  </p>
                </div>
              )}

              {/* Extraction Info */}
              <div className="border border-blue-200 bg-blue-50 dark:bg-blue-950 dark:border-blue-800 rounded-lg p-3">
                <div className="flex items-start gap-2">
                  <FileText className="h-4 w-4 text-blue-600 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-blue-800 dark:text-blue-200">
                      AI Knowledge Extraction
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-300 mt-1">
                      A new conversation will be created where AI will analyze this document
                      and extract subjects, concepts, and key information into your memory.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Preview (LAMA Memory Import) */}
          {preview && !preview.isExternalDocument && state !== 'success' && (
            <div className="space-y-4">
              {/* Memory Info */}
              <div className="border rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <FileText className="h-5 w-5 text-primary mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium truncate">
                      {preview.title || 'Untitled Memory'}
                    </h4>
                    {preview.author && (
                      <p className="text-sm text-muted-foreground">
                        Author: {preview.author}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Signer Info */}
              <div className="border rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-medium">Signature</h4>
                  {renderTrustBadge()}
                </div>

                {preview.signer && (
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">Signed by:</span>
                      <span className="font-mono text-xs truncate">
                        {preview.signer.name || preview.signer.personId.slice(0, 16) + '...'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">Signed:</span>
                      <span>
                        {format(new Date(preview.signer.signedAt), 'PPp')}
                      </span>
                    </div>
                    {preview.trustReason && (
                      <p className="text-xs text-muted-foreground mt-2">
                        {preview.trustReason}
                      </p>
                    )}
                  </div>
                )}

                {!preview.signer && (
                  <p className="text-sm text-muted-foreground">
                    This document is not signed. It cannot be verified.
                  </p>
                )}
              </div>

              {/* Unknown Signer Warning */}
              {preview.signer && preview.signatureValid && !preview.signerTrusted && (
                <div className="border border-amber-200 bg-amber-50 dark:bg-amber-950 dark:border-amber-800 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                        Unknown Signer
                      </p>
                      <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                        The signer is not in your contacts. Importing will add them
                        as an untrusted contact. You can elevate their trust later.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Invalid Signature Warning */}
              {preview.signer && !preview.signatureValid && (
                <div className="border border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 text-red-600 mt-0.5" />
                    <div>
                      <p className="text-sm font-medium text-red-800 dark:text-red-200">
                        Invalid Signature
                      </p>
                      <p className="text-xs text-red-700 dark:text-red-300 mt-1">
                        The signature could not be verified. The document may have
                        been modified or corrupted.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Success State */}
          {state === 'success' && importResult && (
            <div className="text-center py-4">
              <CheckCircle className="h-12 w-12 mx-auto mb-4 text-green-600" />
              <h4 className="font-medium mb-2">Memory Imported</h4>
              <p className="text-sm text-muted-foreground">
                The memory has been successfully imported and is now available.
              </p>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="border border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800 rounded-lg p-3 mt-4">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}

          {/* Loading State */}
          {(state === 'previewing' || state === 'extracting' || state === 'importing') && (
            <div className="flex items-center justify-center py-4">
              <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full mr-2" />
              <span className="text-sm text-muted-foreground">
                {state === 'extracting' ? 'Extracting PDF...' :
                 state === 'previewing' ? 'Loading preview...' : 'Importing...'}
              </span>
            </div>
          )}
        </div>

        <DialogFooter>
          {state === 'success' ? (
            <Button onClick={handleClose}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              {preview && !preview.isExternalDocument && (
                <Button
                  onClick={handleImport}
                  disabled={state === 'importing' || (preview.signer && !preview.signatureValid)}
                >
                  {state === 'importing' ? 'Importing...' : 'Import Memory'}
                </Button>
              )}
              {preview && preview.isExternalDocument && (
                <Button
                  onClick={handleIngestion}
                  disabled={state === 'importing' || !ingestion}
                >
                  {state === 'importing' ? 'Starting...' : 'Extract Knowledge'}
                </Button>
              )}
            </>
          )}
        </DialogFooter>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".html,text/html,.pdf,application/pdf"
          onChange={handleFileSelect}
          className="hidden"
        />
      </DialogContent>
    </Dialog>
  )
}
