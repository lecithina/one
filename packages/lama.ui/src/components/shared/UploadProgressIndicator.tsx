// packages/lama.ui/src/components/shared/UploadProgressIndicator.tsx
import React from 'react'
import { Loader2, CheckCircle, XCircle, FileText, Brain, MessageSquare } from 'lucide-react'
import './UploadProgressIndicator.css'

// Define ExtractionProgress locally (same as in useDocumentUpload hook and lama.core types)
export interface ExtractionProgress {
  stage: 'reading' | 'extracting' | 'analyzing' | 'summarizing' | 'complete' | 'error'
  progress: number // 0-100
  message: string
  error?: string
}

export interface UploadProgressIndicatorProps {
  progress: ExtractionProgress | null
  isVisible: boolean
  onDismiss?: () => void
}

const stageIcons: Record<string, React.ReactNode> = {
  reading: <FileText size={20} />,
  extracting: <FileText size={20} />,
  analyzing: <Brain size={20} />,
  summarizing: <MessageSquare size={20} />,
  complete: <CheckCircle size={20} />,
  error: <XCircle size={20} />
}

export function UploadProgressIndicator({
  progress,
  isVisible,
  onDismiss
}: UploadProgressIndicatorProps) {
  if (!isVisible || !progress) return null

  const isComplete = progress.stage === 'complete'
  const isError = progress.stage === 'error'
  const showSpinner = !isComplete && !isError

  return (
    <div className={`upload-progress-indicator ${isComplete ? 'complete' : ''} ${isError ? 'error' : ''}`}>
      <div className="upload-progress-icon">
        {showSpinner ? (
          <Loader2 size={20} className="spinning" />
        ) : (
          stageIcons[progress.stage]
        )}
      </div>
      <div className="upload-progress-content">
        <div className="upload-progress-message">{progress.message}</div>
        {!isComplete && !isError && (
          <div className="upload-progress-bar">
            <div
              className="upload-progress-fill"
              style={{ width: `${progress.progress}%` }}
            />
          </div>
        )}
      </div>
      {(isComplete || isError) && onDismiss && (
        <button
          className="upload-progress-dismiss"
          onClick={onDismiss}
          aria-label="Dismiss"
        >
          ×
        </button>
      )}
    </div>
  )
}
