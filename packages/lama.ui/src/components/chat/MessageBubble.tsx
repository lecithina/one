/**
 * MessageBubble
 *
 * Enhanced message bubble component that displays Subject hashtags and trust information.
 * Web-compatible version for LAMA desktop integration.
 */

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Copy, ThumbsUp, ThumbsDown, Check, CheckCheck, ChevronDown, Download, Volume2, VolumeX, X, Share2, Globe, Reply, ImageIcon } from 'lucide-react';
import './MessageBubble.css';
import { UploadButton } from '../shared/UploadButton';
import './FormattedMessageContent.css';
import { MessageContextMenu } from './MessageContextMenu';
import { copyToClipboard } from '../../utils/clipboard';
import './MessageContextMenu.css';
import type { TTSState } from '../../hooks/useTTS';
import { CollapsedTrace } from '../trace/CollapsedTrace';
import { StreamImage } from '../media/StreamImage';
import { useBridge } from '@refinio/ui.core';

// Message data
export interface MessageData {
  id: string;
  text: string;
  senderId: string;
  senderName: string;
  timestamp: Date;
  isOwn: boolean;
  topicName?: string; // The topic/channel this message belongs to

  // Version information
  versionId?: string;
  version?: number;
  previousVersion?: string | null;
  editedAt?: Date | null;
  editReason?: string | null;
  isRetracted?: boolean;
  retractedAt?: Date | null;
  retractReason?: string | null;

  // Format and markup
  format?: 'plain' | 'markdown' | 'html' | 'onecore';
  metadata?: any;

  // Language (ISO 639-1 code from LLM response, e.g., 'en', 'de', 'fr')
  language?: string;

  // Subject hashtags and keywords
  subjects: string[];
  keywords?: string[];

  // Attachments - accepts MessageAttachment[] from storage
  // Note: AI reasoning/thinking is stored as a CLOB attachment named 'thinking.txt'
  attachments?: any[]; // MessageAttachment[] - using any to avoid circular dependency

  // Trust information
  trustLevel: number;
  canDownload?: boolean;

  // Assertion certificate
  assertionCertificate?: string;

  // Content hash for trace lookup (computed from message content)
  dataHash?: string;

  // Reply context
  replyTo?: {
    messageId: string;   // dataHash of original message
    text: string;        // Truncated text preview (~100 chars)
    senderName: string;  // Name of original sender
  };
}

export interface MessageBubbleProps {
  message: MessageData;
  onHashtagClick?: (hashtag: string) => void;
  onAttachmentClick?: (attachmentId: string) => void;
  onDownloadAttachment?: (attachmentId: string) => void;
  theme?: 'light' | 'dark';
  attachmentDescriptors?: Map<string, any>; // Added to pass attachment blob data
  /** Callback to load attachment data on demand (for CLOB/text attachments) */
  onLoadAttachment?: (hash: string) => Promise<{ data: ArrayBuffer; type: string; name: string; size: number } | null>;
  /** Callback when speaker button is clicked. If provided, shows speaker button. */
  onSpeak?: (text: string, messageId: string, language?: string) => Promise<void>;
  /** Callback to stop speaking */
  onStopSpeaking?: () => void;
  /** Whether this message is currently being spoken */
  isSpeaking?: boolean;
  /** TTS state for showing loading indicator. Accepts partial state for external implementations. */
  ttsState?: Pick<TTSState, 'status' | 'progress'> & Partial<Omit<TTSState, 'status' | 'progress'>>;
  /** Callback when document is uploaded from this message */
  onUploadDocument?: (file: File, messageHash?: string) => void;
  /** Callback to share message to glue.one (creates no-trust demand certificate) */
  onShareGlue?: (message: MessageData) => Promise<void>;
  /** Callback to share message to moltbook */
  onShareMolt?: (message: MessageData) => Promise<void>;
  /** Callback when user clicks reply on this message */
  onReply?: (message: MessageData) => void;
  /** Callback to scroll to a specific message (for reply navigation) */
  onScrollToMessage?: (messageId: string) => void;
}

// Subject hashtag chip component
const SubjectHashtagChip: React.FC<{
  hashtag: string;
  onClick?: () => void;
  size?: 'small' | 'normal';
  theme?: 'light' | 'dark';
}> = ({ hashtag, onClick, size = 'normal', theme = 'dark' }) => {
  
  return (
    <button
      className={`hashtag-chip ${size} ${theme} ${onClick ? 'clickable' : ''}`}
      onClick={onClick}
      disabled={!onClick}
    >
      #{hashtag}
    </button>
  );
};

// Downloadable image component with context menu
const DownloadableImage: React.FC<{
  src: string;
  alt?: string;
  style?: React.CSSProperties;
}> = ({ src, alt = 'Generated image', style }) => {
  const [showMenu, setShowMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMenu(false);
      }
    }
    if (showMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showMenu]);

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = src;
    link.download = `generated-image-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowMenu(false);
  };

  // Copy to clipboard handler
  const handleCopy = async () => {
    try {
      // Fetch the image and convert to blob
      const response = await fetch(src);
      const blob = await response.blob();

      // Use Clipboard API to write image
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);

      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      setShowMenu(false);
    } catch (err) {
      console.error('Failed to copy image:', err);
    }
  };

  // Share handler (uses Web Share API)
  const handleShare = async () => {
    try {
      // Fetch the image and convert to file for sharing
      const response = await fetch(src);
      const blob = await response.blob();
      const file = new File([blob], `generated-image-${Date.now()}.png`, { type: blob.type || 'image/png' });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: alt
        });
      } else {
        // Fallback: download the image
        handleDownload();
      }
      setShowMenu(false);
    } catch (err) {
      // User cancelled or share failed
      if ((err as Error).name !== 'AbortError') {
        console.error('Share failed:', err);
      }
      setShowMenu(false);
    }
  };

  // Check if Web Share API with files is supported
  const canShare = typeof navigator !== 'undefined' &&
                   typeof navigator.share === 'function' &&
                   typeof navigator.canShare === 'function';

  return (
    <div style={{ position: 'relative', display: 'inline-block' }} ref={menuRef}>
      <img
        src={src}
        alt={alt}
        style={{
          maxWidth: '100%',
          borderRadius: '8px',
          marginTop: '8px',
          marginBottom: '8px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
          ...style
        }}
      />

      {/* Menu toggle button */}
      <button
        onClick={() => setShowMenu(!showMenu)}
        style={{
          position: 'absolute',
          bottom: '16px',
          right: '8px',
          width: '28px',
          height: '28px',
          borderRadius: '6px',
          backgroundColor: 'rgba(0, 0, 0, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          transition: 'all 0.2s',
          backdropFilter: 'blur(4px)'
        }}
        title="Image options"
      >
        <ChevronDown size={16} color="white" />
      </button>

      {/* Dropdown menu */}
      {showMenu && (
        <div
          style={{
            position: 'absolute',
            bottom: '48px',
            right: '8px',
            backgroundColor: 'rgba(30, 30, 30, 0.95)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '8px',
            padding: '4px',
            minWidth: '140px',
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.4)',
            backdropFilter: 'blur(8px)',
            zIndex: 100
          }}
        >
          <button
            onClick={handleCopy}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '8px 12px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '6px',
              color: 'white',
              fontSize: '13px',
              cursor: 'pointer',
              transition: 'background-color 0.15s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied!' : 'Copy Image'}
          </button>
          {canShare && (
            <button
              onClick={handleShare}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                width: '100%',
                padding: '8px 12px',
                backgroundColor: 'transparent',
                border: 'none',
                borderRadius: '6px',
                color: 'white',
                fontSize: '13px',
                cursor: 'pointer',
                transition: 'background-color 0.15s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <Share2 size={14} />
              Share
            </button>
          )}
          <button
            onClick={handleDownload}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '8px 12px',
              backgroundColor: 'transparent',
              border: 'none',
              borderRadius: '6px',
              color: 'white',
              fontSize: '13px',
              cursor: 'pointer',
              transition: 'background-color 0.15s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <Download size={14} />
            Download PNG
          </button>
        </div>
      )}
    </div>
  );
};

// Fullscreen image viewer overlay
const FullscreenImageViewer: React.FC<{
  imageUrl: string;
  imageName?: string;
  onClose: () => void;
  onDownload?: () => void;
}> = ({ imageUrl, imageName, onClose, onDownload }) => {
  const [copied, setCopied] = useState(false);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy image:', err);
    }
  };

  const handleShare = async () => {
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const file = new File([blob], imageName || `image-${Date.now()}.png`, { type: blob.type || 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: imageName });
      } else if (onDownload) {
        onDownload();
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('Share failed:', err);
      }
    }
  };

  const canShare = typeof navigator !== 'undefined' &&
                   typeof navigator.share === 'function' &&
                   typeof navigator.canShare === 'function';

  return (
    <div className="fullscreen-overlay" onClick={onClose}>
      <div className="fullscreen-image-container" onClick={(e) => e.stopPropagation()}>
        <img src={imageUrl} alt={imageName || 'Image'} className="fullscreen-image" />
      </div>
      <button className="fullscreen-close" onClick={onClose}>
        <X size={24} />
      </button>
      <div className="fullscreen-actions" onClick={(e) => e.stopPropagation()}>
        <button className="fullscreen-action-btn" onClick={handleCopy} title="Copy Image">
          {copied ? <Check size={18} /> : <Copy size={18} />}
          <span>{copied ? 'Copied!' : 'Copy'}</span>
        </button>
        {canShare && (
          <button className="fullscreen-action-btn" onClick={handleShare} title="Share">
            <Share2 size={18} />
            <span>Share</span>
          </button>
        )}
        {onDownload && (
          <button className="fullscreen-action-btn" onClick={onDownload} title="Download">
            <Download size={18} />
            <span>Download</span>
          </button>
        )}
      </div>
    </div>
  );
};

// Inline image component with lazy loading via IntersectionObserver
const InlineImage: React.FC<{
  hash: string;
  name?: string;
  size?: number;
  mimeType?: string;
  attachmentDescriptors?: Map<string, any>;
  onLoadAttachment?: (hash: string) => Promise<{ data: ArrayBuffer; type: string; name: string; size: number } | null>;
  onDownloadAttachment?: (hash: string) => void;
}> = ({ hash, name, size, mimeType, attachmentDescriptors, onLoadAttachment, onDownloadAttachment }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const loadedRef = useRef(false);

  // IntersectionObserver to detect visibility
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Check if descriptor already has data (locally-uploaded images)
  useEffect(() => {
    const descriptor = attachmentDescriptors?.get(hash);
    if (descriptor?.data) {
      const type = descriptor.type || mimeType || 'image/png';
      if (type.startsWith('image/')) {
        const blob = new Blob([descriptor.data], { type });
        const url = URL.createObjectURL(blob);
        setImageUrl(url);
        loadedRef.current = true;
        return () => URL.revokeObjectURL(url);
      }
    }
  }, [hash, attachmentDescriptors, mimeType]);

  // Fetch binary data when visible and not yet loaded
  useEffect(() => {
    if (!isVisible || loadedRef.current || loading || !onLoadAttachment) return;

    setLoading(true);
    onLoadAttachment(hash)
      .then((result) => {
        if (result?.data) {
          const type = result.type || mimeType || 'image/png';
          const blob = new Blob([result.data], { type });
          const url = URL.createObjectURL(blob);
          setImageUrl(url);
          loadedRef.current = true;
        }
      })
      .catch((err) => {
        console.error('[InlineImage] Failed to load:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isVisible, hash, onLoadAttachment, mimeType, loading]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  const formatSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  return (
    <>
      <div ref={containerRef} className="inline-image-container">
        {imageUrl ? (
          <>
            <img
              src={imageUrl}
              alt={name || 'Image attachment'}
              className="inline-image"
              onClick={() => setFullscreen(true)}
            />
            {(name || size) && (
              <div className="inline-image-overlay">
                {name && <span className="inline-image-name">{name}</span>}
                {size && <span className="inline-image-size">{formatSize(size)}</span>}
              </div>
            )}
          </>
        ) : (
          <div className="inline-image-skeleton">
            <ImageIcon size={32} />
            {loading && <span className="inline-image-loading">Loading...</span>}
          </div>
        )}
      </div>
      {fullscreen && imageUrl && (
        <FullscreenImageViewer
          imageUrl={imageUrl}
          imageName={name}
          onClose={() => setFullscreen(false)}
          onDownload={onDownloadAttachment ? () => onDownloadAttachment(hash) : undefined}
        />
      )}
    </>
  );
};

// Trust level indicator
const TrustLevelIndicator: React.FC<{
  trustLevel: number;
  compact?: boolean;
  theme?: 'light' | 'dark';
}> = ({ trustLevel, compact = false }) => {
  
  const getTrustInfo = (level: number) => {
    switch (level) {
      case 1: return { label: 'Acquaintance', color: '#9E9E9E' };
      case 2: return { label: 'Contact', color: '#2196F3' };
      case 3: return { label: 'Colleague', color: '#4CAF50' };
      case 4: return { label: 'Friend', color: '#FF9800' };
      case 5: return { label: 'Close Friend', color: '#E91E63' };
      default: return { label: 'Unknown', color: '#666' };
    }
  };
  
  const { label, color } = getTrustInfo(trustLevel);
  
  if (compact) {
    return (
      <div 
        className="trust-dot"
        style={{ backgroundColor: color }}
        title={label}
      />
    );
  }
  
  return (
    <div className="trust-indicator" style={{ borderColor: color }}>
      <div className="trust-dot" style={{ backgroundColor: color }} />
      <span className="trust-label">{label}</span>
    </div>
  );
};

// Attachment view component
const AttachmentView: React.FC<{
  attachment: any; // MessageAttachment from storage
  onAttachmentClick?: (attachmentId: string) => void;
  onDownloadAttachment?: (attachmentId: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  theme?: 'light' | 'dark';
  attachmentDescriptors?: Map<string, any>;
  onLoadAttachment?: (hash: string) => Promise<{ data: ArrayBuffer; type: string; name: string; size: number } | null>;
}> = ({ attachment: rawAttachment, onAttachmentClick, onDownloadAttachment, onHashtagClick, theme = 'dark', attachmentDescriptors, onLoadAttachment }) => {

  const [isExpanded, setIsExpanded] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [isLoadingContent, setIsLoadingContent] = useState(false);

  // Get attachment ID consistently
  const attachmentId = rawAttachment.hash || rawAttachment.id;

  // Get descriptor if available (has loaded BLOB data with proper metadata)
  const descriptor = attachmentDescriptors?.get(attachmentId);

  // Check if this is a thinking/reasoning attachment (CLOB with name thinking.txt)
  const isThinkingAttachment = rawAttachment.name === 'thinking.txt' && rawAttachment.type === 'CLOB';

  // Normalize MessageAttachment to expected format
  // Use descriptor's metadata as fallback (it comes from BLOB storage with proper mimeType)
  const attachment = React.useMemo(() => {
    // Determine display type from mimeType - prefer descriptor's type (from BLOB storage)
    const mimeType = rawAttachment.mimeType || descriptor?.type || 'application/octet-stream';
    let displayType: 'image' | 'video' | 'audio' | 'document' = 'document';
    if (mimeType.startsWith('image/')) displayType = 'image';
    else if (mimeType.startsWith('video/')) displayType = 'video';
    else if (mimeType.startsWith('audio/')) displayType = 'audio';

    return {
      id: attachmentId,
      name: rawAttachment.name || descriptor?.name || 'Unknown file',
      type: displayType,
      mimeType: mimeType, // Store mimeType for later use
      size: rawAttachment.size || descriptor?.size || 0,
      subjects: [],
      trustLevel: 3,
      url: '',
      thumbnail: undefined
    };
  }, [rawAttachment, descriptor, attachmentId]);

  // Create object URL from attachment descriptor
  React.useEffect(() => {
    if (descriptor && descriptor.data) {
      // Check if it's an image based on the actual MIME type from the descriptor
      const mimeType = descriptor.type || 'application/octet-stream';
      if (mimeType.startsWith('image/')) {
        const blob = new Blob([descriptor.data], { type: mimeType });
        const url = URL.createObjectURL(blob);
        setImageUrl(url);

        // Cleanup on unmount
        return () => {
          URL.revokeObjectURL(url);
        };
      }
    }
  }, [descriptor]);

  // Decode text content for text files
  React.useEffect(() => {
    console.log('[AttachmentView] Checking descriptor for', rawAttachment.name, {
      hasDescriptor: !!descriptor,
      hasData: !!(descriptor?.data),
      dataLength: descriptor?.data?.byteLength,
      attachmentId,
      rawType: rawAttachment.type
    });

    if (descriptor && descriptor.data) {
      const mimeType = descriptor.type || rawAttachment.mimeType || '';
      const fileName = descriptor.name || rawAttachment.name || '';

      // Check if it's a text file
      const isTextFile = mimeType.startsWith('text/') ||
                         mimeType.includes('json') ||
                         mimeType.includes('xml') ||
                         fileName.endsWith('.txt') ||
                         fileName.endsWith('.md') ||
                         fileName.endsWith('.json');

      console.log('[AttachmentView] Text file check:', { mimeType, fileName, isTextFile });

      if (isTextFile) {
        try {
          const text = new TextDecoder().decode(descriptor.data);
          console.log('[AttachmentView] Decoded text content:', text.length, 'chars');
          setTextContent(text);
        } catch (e) {
          console.error('[AttachmentView] Failed to decode text content:', e);
          setTextContent(null);
        }
      }
    }
  }, [descriptor, rawAttachment.mimeType, rawAttachment.name, attachmentId, rawAttachment.type]);

  // Load CLOB data on demand when thinking section is expanded
  React.useEffect(() => {
    // Only load if:
    // 1. This is a thinking attachment
    // 2. The section is expanded
    // 3. We don't have text content yet
    // 4. We're not already loading
    // 5. We have a callback to load data
    if (isThinkingAttachment && isExpanded && !textContent && !isLoadingContent && onLoadAttachment && attachmentId) {
      console.log('[AttachmentView] Loading CLOB data for thinking attachment:', attachmentId);
      setIsLoadingContent(true);

      onLoadAttachment(attachmentId)
        .then((result) => {
          if (result && result.data) {
            try {
              const text = new TextDecoder().decode(result.data);
              console.log('[AttachmentView] Loaded CLOB data:', text.length, 'chars');
              setTextContent(text);
            } catch (e) {
              console.error('[AttachmentView] Failed to decode loaded CLOB:', e);
            }
          } else {
            console.warn('[AttachmentView] No data returned for CLOB:', attachmentId);
          }
        })
        .catch((error) => {
          console.error('[AttachmentView] Failed to load CLOB data:', error);
        })
        .finally(() => {
          setIsLoadingContent(false);
        });
    }
  }, [isThinkingAttachment, isExpanded, textContent, isLoadingContent, onLoadAttachment, attachmentId]);

  const getFileIcon = (type: string) => {
    switch (type) {
      case 'image': return '🖼️';
      case 'video': return '🎥';
      case 'audio': return '🎵';
      case 'document': return '📄';
      default: return '📎';
    }
  };
  
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };
  
  const handleAttachmentClick = () => {
    if (attachment.type === 'image' || attachment.type === 'video') {
      onAttachmentClick?.(attachment.id);
    } else {
      onDownloadAttachment?.(attachment.id);
    }
  };
  
  const isImage = attachment.thumbnail || imageUrl;

  // Special rendering for thinking/reasoning attachments
  if (isThinkingAttachment) {
    const thinkingContent = textContent || '';
    // Use byte size from metadata - available without loading CLOB data
    const byteSize = attachment.size;

    return (
      <div className={`message-thinking ${theme}`}>
        <button
          className="thinking-toggle"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <span className="thinking-toggle-label">
            Reasoning ({formatFileSize(byteSize)})
          </span>
          <ChevronDown
            className={`thinking-toggle-chevron ${isExpanded ? 'expanded' : ''}`}
            size={14}
          />
        </button>
        {isExpanded && (
          <div className="thinking-content">
            {thinkingContent || (isLoadingContent ? 'Loading...' : 'No reasoning data')}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`attachment-view ${isImage ? 'image-bubble' : 'file-attachment'} ${theme} ${isExpanded ? 'expanded' : 'collapsed'}`}>
      {/* Image as bubble background */}
      {isImage && (
        <div 
          className="attachment-image-bubble" 
          onClick={handleAttachmentClick}
          style={{
            backgroundImage: `url(${imageUrl || attachment.thumbnail})`
          }}
        >
          {(attachment.type === 'video' || attachment.type === 'audio') && (
            <div className="play-overlay">
              <div className="play-button">▶</div>
            </div>
          )}
          
          {/* WhatsApp-style chevron in upper right corner */}
          <button 
            className="expand-chevron"
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(!isExpanded);
            }}
            title={isExpanded ? "Show less" : "Show more"}
          >
            <span style={{
              display: 'inline-block',
              transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              fontSize: '16px',
              fontWeight: 'bold',
              color: 'rgba(255,255,255,0.9)'
            }}>
              ⌃
            </span>
          </button>
          
          {/* Tags overlay at bottom left */}
          {attachment.subjects.length > 0 && (
            <div className="tags-overlay">
              {attachment.subjects.slice(0, 3).map((subject: string, index: number) => (
                <span 
                  key={index}
                  className="overlay-tag"
                  onClick={(e) => {
                    e.stopPropagation();
                    onHashtagClick?.(subject);
                  }}
                >
                  {subject}
                </span>
              ))}
            </div>
          )}
          
          {/* Time and checkmarks in bottom right */}
          <div className="message-status-overlay">
            <span className="message-time">15m</span>
            <CheckCheck className="h-3 w-3" style={{ color: '#4FC3F7' }} />
          </div>
          
        </div>
      )}
      
      {/* Non-image attachments */}
      {!isImage && (
        <div className="file-attachment-row">
          <div className="file-attachment-icon">
            {getFileIcon(attachment.type)}
          </div>
          <div className="file-attachment-info">
            <div className="file-attachment-name">{attachment.name}</div>
            <div className="file-attachment-size">{formatFileSize(attachment.size)}</div>
          </div>
          <button
            className="file-attachment-action"
            onClick={(e) => {
              e.stopPropagation();
              onDownloadAttachment?.(attachment.id);
            }}
            title="Download"
          >
            <Download size={18} />
          </button>
          <button
            className={`file-attachment-action ${isExpanded ? 'expanded' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(!isExpanded);
            }}
            title={isExpanded ? 'Show less' : 'Show more'}
          >
            <ChevronDown size={18} />
          </button>
        </div>
      )}
      
      {/* Expandable details */}
      {isExpanded && (
        <div className="attachment-details">
          <div className="detail-row">
            <span className="detail-label">Name:</span>
            <span className="detail-value">{attachment.name}</span>
          </div>
          
          <div className="detail-row">
            <span className="detail-label">Size:</span>
            <span className="detail-value">{formatFileSize(attachment.size)}</span>
          </div>
          
          <div className="detail-row">
            <span className="detail-label">Type:</span>
            <span className="detail-value">{attachment.type}</span>
          </div>
          
          {/* Show attachment subjects as small tags */}
          {attachment.subjects.length > 0 && (
            <div className="detail-row">
              <span className="detail-label">Tags:</span>
              <div className="attachment-subjects">
                {attachment.subjects.map((subject: string, index: number) => (
                  <SubjectHashtagChip
                    key={index}
                    hashtag={subject}
                    onClick={() => onHashtagClick?.(subject)}
                    size="small"
                    theme={theme}
                  />
                ))}
              </div>
            </div>
          )}
          
          <div className="detail-row">
            <span className="detail-label">Trust:</span>
            <TrustLevelIndicator 
              trustLevel={attachment.trustLevel} 
              compact={false}
              theme={theme}
            />
          </div>
          
          {/* Action buttons in details */}
          <div className="detail-row">
            <span className="detail-label">Actions:</span>
            <div className="detail-actions">
              {(attachment.type === 'image' || attachment.type === 'video') && (
                <button 
                  className="detail-action-button"
                  onClick={() => onAttachmentClick?.(attachment.id)}
                  title="View"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
                  </svg>
                  View
                </button>
              )}
              
              <button
                className="detail-action-button"
                onClick={() => onDownloadAttachment?.(attachment.id)}
                title="Download"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/>
                </svg>
                Download
              </button>
            </div>
          </div>

          {/* Text content preview for text files */}
          {textContent && (
            <div className="detail-row" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <span className="detail-label">Content:</span>
              <div className="text-content-preview">{textContent}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};


// Main enhanced message bubble component
export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onHashtagClick,
  onAttachmentClick,
  onDownloadAttachment,
  theme = 'dark',
  attachmentDescriptors,
  onLoadAttachment,
  onSpeak,
  onStopSpeaking,
  isSpeaking = false,
  ttsState,
  onUploadDocument,
  onShareGlue,
  onShareMolt,
  onReply,
  onScrollToMessage
}) => {
  const bridge = useBridge();
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [glueShared, setGlueShared] = useState(false);
  const [moltShared, setMoltShared] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);

  // Swipe-to-reply state
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeThreshold = 80;

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const deltaX = e.touches[0].clientX - touchStartRef.current.x;
    const deltaY = Math.abs(e.touches[0].clientY - touchStartRef.current.y);
    if (deltaY > 30) {
      touchStartRef.current = null;
      setSwipeOffset(0);
      return;
    }
    if (deltaX > 0) {
      setSwipeOffset(Math.min(deltaX, swipeThreshold + 20));
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (swipeOffset >= swipeThreshold && onReply) {
      onReply(message);
    }
    setSwipeOffset(0);
    touchStartRef.current = null;
  }, [swipeOffset, onReply, message]);

  // Handle speak button click
  const handleSpeak = async () => {
    if (!onSpeak) return;

    if (isSpeaking && onStopSpeaking) {
      onStopSpeaking();
      return;
    }

    if (message.isRetracted || !message.text) return;

    // Strip markdown for cleaner speech
    const textToSpeak = message.text
      .replace(/```[\s\S]*?```/g, 'code block')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/#{1,6}\s/g, '')
      .replace(/>\s/g, '')
      .replace(/[-*+]\s/g, '')
      .trim();

    await onSpeak(textToSpeak, message.id, message.language);
  };

  // Handle share to glue.one
  const handleShareGlue = async () => {
    if (!onShareGlue || glueShared) return;
    await onShareGlue(message);
    setGlueShared(true);
  };

  // Handle share to moltbook
  const handleShareMolt = async () => {
    if (!onShareMolt || moltShared) return;
    await onShareMolt(message);
    setMoltShared(true);
  };

  // Memoize markdown rendering to avoid re-parsing on every chunk during streaming
  const renderedMarkdown = useMemo(() => {
    if (message.format === 'markdown' && message.text) {
      return (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            // Custom image component to handle stream URLs and data URLs
            img: ({ src, alt, ref: _ref, ...props }) => {
              // Handle stream: URLs (new media system)
              if (src?.startsWith('stream:')) {
                const streamId = src.slice(7);  // Remove 'stream:' prefix
                return (
                  <StreamImage
                    streamId={streamId}
                    alt={alt || 'Generated image'}
                  />
                );
              }
              // Handle data URLs (base64 images from AI)
              if (src && (src.startsWith('data:image/') || src.startsWith('data:application/'))) {
                return (
                  <DownloadableImage
                    src={src}
                    alt={alt || 'Generated image'}
                  />
                );
              }
              // Regular images
              return <img src={src} alt={alt} style={{ maxWidth: '100%' }} {...props} />;
            }
          }}
          urlTransform={(url) => {
            // Allow stream: and data: URLs for images
            if (url.startsWith('stream:') || url.startsWith('data:')) {
              return url;
            }
            return url;
          }}
        >
          {message.text}
        </ReactMarkdown>
      );
    }
    return null;
  }, [message.text, message.format]);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    console.log('[MessageBubble] Context menu triggered at:', e.clientX, e.clientY);
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const handleCloseContextMenu = () => {
    setContextMenu(null);
  };

  const handleCopy = async () => {
    try {
      await copyToClipboard(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  const handleLike = async () => {
    setLiked(!liked);
    if (disliked) setDisliked(false);

    // Record feedback for all subjects in this message
    if (message.subjects && message.subjects.length > 0 && bridge.recordFeedback) {
      console.log('[MessageBubble] Recording like for subjects:', message.subjects);

      for (const subjectId of message.subjects) {
        try {
          const result = await bridge.recordFeedback(subjectId, 'like');

          if (result.success) {
            console.log('[MessageBubble] Feedback recorded for subject:', subjectId);
          } else {
            console.error('[MessageBubble] Failed to record feedback:', result.error);
          }
        } catch (error) {
          console.error('[MessageBubble] Error recording feedback:', error);
        }
      }
    } else if (!bridge.recordFeedback) {
      console.log('[MessageBubble] recordFeedback not available on bridge');
    } else {
      console.log('[MessageBubble] No subjects to record feedback for');
    }
  };

  const handleDislike = async () => {
    setDisliked(!disliked);
    if (liked) setLiked(false);

    // Record feedback for all subjects in this message
    if (message.subjects && message.subjects.length > 0 && bridge.recordFeedback) {
      console.log('[MessageBubble] Recording dislike for subjects:', message.subjects);

      for (const subjectId of message.subjects) {
        try {
          const result = await bridge.recordFeedback(subjectId, 'dislike');

          if (result.success) {
            console.log('[MessageBubble] Feedback recorded for subject:', subjectId);
          } else {
            console.error('[MessageBubble] Failed to record feedback:', result.error);
          }
        } catch (error) {
          console.error('[MessageBubble] Error recording feedback:', error);
        }
      }
    } else if (!bridge.recordFeedback) {
      console.log('[MessageBubble] recordFeedback not available on bridge');
    } else {
      console.log('[MessageBubble] No subjects to record feedback for');
    }
  };

  // Check if message contains tables or code blocks (for wide layout)
  const hasWideContent = message.text && (
    message.text.includes('```') || // Code blocks
    message.text.includes('|') // Likely a table
  );

  return (
    <>
      <div
        className={`message-bubble ${message.isOwn ? 'own' : 'other'} ${theme} ${hasWideContent ? 'has-wide-content' : ''}`}
        onContextMenu={handleContextMenu}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={swipeOffset > 0 ? { transform: `translateX(${swipeOffset}px)`, transition: 'none' } : { transition: 'transform 0.2s ease' }}
      >
        {!message.isOwn && (
          <div className="message-header">
            <span className="sender-name">{message.senderName}</span>
            {/* Show topic/channel if not General Chat */}
            {message.topicName && message.topicName !== 'General Chat' && (
              <span className="topic-name" style={{ fontSize: '0.75rem', opacity: 0.7, marginLeft: '0.5rem' }}>
                #{message.topicName}
              </span>
            )}
            {/* Show edited indicator */}
            {message.version && message.version > 1 && !message.isRetracted && (
              <span className="edited-indicator" style={{ fontSize: '0.75rem', opacity: 0.6, marginLeft: '0.5rem' }}>
                (edited)
              </span>
            )}
            {/* Show certified indicator */}
            {message.assertionCertificate && (
              <span
                className="certified-indicator"
                style={{
                  fontSize: '0.75rem',
                  marginLeft: '0.5rem',
                  color: theme === 'dark' ? '#4CAF50' : '#2E7D32',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '2px'
                }}
                title={`Certified: ${message.assertionCertificate.substring(0, 8)}...`}
              >
                🔐
              </span>
            )}
            <TrustLevelIndicator
              trustLevel={message.trustLevel}
              compact
              theme={theme}
            />
          </div>
        )}
      
      <div className={`message-content ${expanded ? 'expanded' : ''}`}>
        {/* Reply preview bar */}
        {message.replyTo && (
          <div
            className={`reply-preview-bar ${theme}`}
            onClick={() => onScrollToMessage?.(message.replyTo!.messageId)}
          >
            <div className="reply-preview-accent" />
            <div className="reply-preview-content">
              <span className="reply-preview-sender">{message.replyTo.senderName}</span>
              <span className="reply-preview-text">{message.replyTo.text}</span>
            </div>
          </div>
        )}

        {/* Expand chevron - only show when collapsed */}
        {!expanded && (
          <button
            className="message-expand-chevron"
            onClick={() => setExpanded(true)}
            title="Expand"
          >
            <ChevronDown size={20} />
          </button>
        )}

        <div>
          {/* Inline image attachments — rendered above message text */}
          {!message.isRetracted && message.attachments && message.attachments.length > 0 && (
            <>
              {message.attachments
                .filter((a: any) => {
                  const mime = a.mimeType || '';
                  return mime.startsWith('image/');
                })
                .map((a: any) => (
                  <InlineImage
                    key={a.hash || a.id}
                    hash={a.hash || a.id}
                    name={a.name}
                    size={a.size}
                    mimeType={a.mimeType}
                    attachmentDescriptors={attachmentDescriptors}
                    onLoadAttachment={onLoadAttachment}
                    onDownloadAttachment={onDownloadAttachment}
                  />
                ))}
            </>
          )}

          {message.isRetracted ? (
            <div className="retracted-message" style={{
              opacity: 0.6,
              fontStyle: 'italic',
              color: theme === 'dark' ? '#999' : '#666'
            }}>
              [Message retracted{message.retractReason ? `: ${message.retractReason}` : ''}]
            </div>
          ) : message.text ? (
            <div className="formatted-message-content markdown-content">
              {renderedMarkdown || message.text}
            </div>
          ) : (
            <div style={{color: 'red'}}>[No message text]</div>
          )}

          {/* Timestamp row */}
          <div className="message-timestamp-row">
            <span className="message-time">
              {new Date(message.timestamp).toLocaleTimeString('en-US', {
                hour: 'numeric',
                minute: '2-digit',
                hour12: true
              }).toLowerCase()}
            </span>
            {message.isOwn && <CheckCheck size={12} />}
          </div>


          {/* Collapsible sections in expanded view */}
          {expanded && (
            <>
              {/* Attachments section — non-image attachments only (images shown inline above) */}
              {!message.isRetracted && message.attachments && message.attachments.filter((a: any) => {
                const mime = a.mimeType || '';
                return !mime.startsWith('image/');
              }).length > 0 && (
                <div className="collapsible-section">
                  <button
                    className="section-toggle"
                    onClick={() => setShowAttachments(!showAttachments)}
                  >
                    <span>Attachments ({message.attachments.filter((a: any) => !(a.mimeType || '').startsWith('image/')).length})</span>
                    <ChevronDown size={16} className={showAttachments ? 'rotated' : ''} />
                  </button>
                  {showAttachments && (
                    <div className="section-content">
                      {message.attachments
                        .filter((a: any) => !(a.mimeType || '').startsWith('image/'))
                        .map((attachment: any) => (
                        <AttachmentView
                          key={attachment.hash || attachment.id}
                          attachment={attachment}
                          onAttachmentClick={onAttachmentClick}
                          onDownloadAttachment={onDownloadAttachment}
                          onHashtagClick={onHashtagClick}
                          theme={theme}
                          attachmentDescriptors={attachmentDescriptors}
                          onLoadAttachment={onLoadAttachment}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Trace section - use dataHash (content hash) for trace lookup */}
              {!message.isOwn && !message.isRetracted && message.dataHash && (
                <CollapsedTrace messageId={message.dataHash} />
              )}
            </>
          )}

          {/* Subjects */}
          {!message.isRetracted && message.subjects.length > 0 && (
            <div className="message-subjects">
              {message.subjects.map((subject, index) => (
                <SubjectHashtagChip
                  key={index}
                  hashtag={subject}
                  onClick={() => onHashtagClick?.(subject)}
                  theme={theme}
                />
              ))}
            </div>
          )}
        </div>
      </div>

        {/* Action buttons below card */}
        {message.isOwn ? (
          <div className="message-actions-below">
            <button onClick={() => onReply?.(message)} className="action-btn-small" title="Reply">
              <Reply size={14} />
            </button>
            <button onClick={handleCopy} className="action-btn-small" title="Copy">
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
        ) : (
          <div className="message-actions-below">
            <button onClick={() => onReply?.(message)} className="action-btn-small" title="Reply">
              <Reply size={14} />
            </button>
            <button onClick={handleCopy} className="action-btn-small" title="Copy">
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            <button
              onClick={handleLike}
              className={`action-btn-small ${liked ? 'active-like' : ''}`}
              title="Like"
            >
              <ThumbsUp size={14} fill={liked ? 'currentColor' : 'none'} />
            </button>
            <button
              onClick={handleDislike}
              className={`action-btn-small ${disliked ? 'active-dislike' : ''}`}
              title="Dislike"
            >
              <ThumbsDown size={14} fill={disliked ? 'currentColor' : 'none'} />
            </button>
            {onSpeak && (
              <button
                onClick={handleSpeak}
                className={`action-btn-small ${isSpeaking ? 'active-speak' : ''}`}
                title={isSpeaking ? 'Stop' : 'Speak'}
                disabled={ttsState?.status === 'loading'}
              >
                {isSpeaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            )}
            {onShareGlue && (
              <button
                onClick={handleShareGlue}
                className={`action-btn-small action-btn-glue ${glueShared ? 'active-glue' : ''}`}
                title={glueShared ? 'Shared to glue.one' : 'Share to glue.one'}
                disabled={glueShared}
              >
                <Globe size={14} />
              </button>
            )}
            {onShareMolt && (
              <button
                onClick={handleShareMolt}
                className={`action-btn-small action-btn-molt ${moltShared ? 'active-molt' : ''}`}
                title={moltShared ? 'Shared to moltbook' : 'Share to moltbook'}
                disabled={moltShared}
              >
                <span style={{ fontSize: '12px' }}>🦀</span>
              </button>
            )}
            {onUploadDocument && (
              <UploadButton
                size="small"
                variant="icon"
                title="Add document to chat"
                onFilesSelected={(files) => {
                  if (files[0]) {
                    onUploadDocument(files[0], message.id)
                  }
                }}
              />
            )}
            {expanded && (
              <button
                onClick={() => setExpanded(false)}
                className="action-btn-small"
                title="Close"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {contextMenu && (
        <MessageContextMenu
          message={message}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={handleCloseContextMenu}
          onCopy={(text) => console.log('Copied:', text)}
        />
      )}
    </>
  );
};