// packages/lama.ui/src/components/shared/UploadButton.tsx
import React, { useRef } from 'react'
import { Paperclip } from 'lucide-react'
import './UploadButton.css'

export interface UploadButtonProps {
  /** Accepted file types */
  accept?: string
  /** Button size variant */
  size?: 'small' | 'medium' | 'large'
  /** Button style variant */
  variant?: 'icon' | 'fab'
  /** Disabled state */
  disabled?: boolean
  /** Callback when files selected */
  onFilesSelected: (files: File[]) => void
  /** Optional title/tooltip */
  title?: string
  /** Optional className */
  className?: string
}

const DOCUMENT_ACCEPT = '.pdf,.docx,.doc,.txt,.md'

export function UploadButton({
  accept = DOCUMENT_ACCEPT,
  size = 'medium',
  variant = 'icon',
  disabled = false,
  onFilesSelected,
  title = 'Upload document',
  className = ''
}: UploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const handleClick = () => {
    if (!disabled) {
      inputRef.current?.click()
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      onFilesSelected(Array.from(files))
      // Reset input so same file can be selected again
      e.target.value = ''
    }
  }

  const sizeClass = `upload-btn-${size}`
  const variantClass = `upload-btn-${variant}`

  return (
    <>
      <button
        type="button"
        className={`upload-btn ${sizeClass} ${variantClass} ${className}`}
        onClick={handleClick}
        disabled={disabled}
        title={title}
        aria-label={title}
      >
        <Paperclip size={variant === 'fab' ? 24 : size === 'small' ? 14 : 18} />
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleChange}
        style={{ display: 'none' }}
        multiple={false}
      />
    </>
  )
}
