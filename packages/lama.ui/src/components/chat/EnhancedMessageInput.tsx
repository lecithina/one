/**
 * EnhancedMessageInput
 * 
 * Web-compatible enhanced message input component for LAMA desktop.
 * Converts React Native EnhancedInputToolbar to standard React for Electron.
 * 
 * Features:
 * - Subject hashtag suggestions and detection
 * - Media upload with drag & drop support
 * - Trust-aware attachment handling
 * - HTML5 File API integration
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import './EnhancedMessageInput.css';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { usePlans } from '@refinio/ui.core';
import { extractPDFText, isPDF } from '../../utils/pdf-extractor';
import { AutocompletePopup } from './AutocompletePopup.js';
import { useAutocomplete } from '../../hooks/useAutocomplete.js';
import { useInputHistory } from '../../hooks/useInputHistory.js';
import { CommandProvider } from '../../providers/CommandProvider.js';
import { EmojiProvider } from '../../providers/emoji/EmojiProvider.js';
import { IconProvider } from '../../providers/icons/IconProvider.js';
import { CommandRegistry } from '@refinio/chat.core/services/CommandRegistry.js';
import type { AutocompleteProvider } from '@refinio/chat.core/types/Autocomplete.js';
import type { InputHistoryService } from '@refinio/chat.core/services/InputHistoryService.js';

// Web-compatible interfaces
export interface EnhancedAttachment {
  id: string;
  file: File;
  type: 'image' | 'video' | 'audio' | 'document';
  thumbnail?: string;
  subjects: string[];           // Subject hashtags
  trustLevel: number;           // Trust level (1-5)
  processing: boolean;
  extractedText?: string;       // Extracted text content (for PDFs, documents)
}

export interface HashtagSuggestion {
  hashtag: string;
  confidence: number;
  source: 'chat-context' | 'content-analysis' | 'user-history' | 'trending';
  description?: string;
}

export interface EnhancedMessageInputProps {
  onSendMessage: (text: string, attachments?: EnhancedAttachment[]) => Promise<void>;
  onStopStreaming?: () => void;
  onHashtagClick?: (hashtag: string) => void;
  onTextChange?: (text: string) => void; // Callback for input changes (required for controlled mode)
  placeholder?: string;
  disabled?: boolean;
  theme?: 'light' | 'dark';
  topicId?: string; // Used to detect conversation changes for auto-focus
  isStreaming?: boolean; // Show stop button when streaming
  value?: string; // Controlled mode: parent manages input state
  // Whisper/speech-to-text
  showMicrophoneButton?: boolean; // Show microphone button (default: true)
  whisperReady?: boolean; // Is whisper model loaded
  onMicrophoneClick?: () => void; // Called when mic button clicked (if not provided, shows alert)
  replyingTo?: {
    messageId: string;
    text: string;
    senderName: string;
  } | null;
  onCancelReply?: () => void;
  /** Service for persistent input history */
  historyService?: InputHistoryService;
  /** Called when a command produces output to display (not send) */
  onCommandOutput?: (text: string) => void;
  /** Called when /clear command is executed */
  onClearView?: () => void;
}

// Subject hashtag extractor (simplified web version)
class WebSubjectExtractor {
  extractHashtagsFromText(text: string): string[] {
    const hashtagRegex = /#[\w-]+/g;
    const matches = text.match(hashtagRegex) || [];
    return matches.map(tag => tag.toLowerCase());
  }
  
  extractSubjectsFromFile(file: File): string[] {
    const subjects: string[] = [];
    const filename = file.name.toLowerCase();
    
    // File type subjects
    if (file.type.startsWith('image/')) subjects.push('photo', 'image');
    if (file.type.startsWith('video/')) subjects.push('video', 'media');
    if (file.type.startsWith('audio/')) subjects.push('audio', 'sound');
    if (file.type.includes('pdf')) subjects.push('document', 'pdf');
    
    // Filename subjects
    if (filename.includes('screenshot')) subjects.push('screenshot', 'work');
    if (filename.includes('photo')) subjects.push('photography');
    if (filename.includes('video')) subjects.push('recording');
    if (filename.includes('work') || filename.includes('meeting')) subjects.push('work', 'business');
    if (filename.includes('personal') || filename.includes('family')) subjects.push('personal');
    
    return [...new Set(subjects)];
  }
}

// Contextual hashtag suggester (simplified web version)
class WebHashtagSuggester {
  async suggestHashtags(
    currentText: string,
    context: { chatId?: string; fileType?: string }
  ): Promise<HashtagSuggestion[]> {
    const suggestions: HashtagSuggestion[] = [];
    const lowerText = currentText.toLowerCase();
    
    // Content-based suggestions
    const contentPatterns = [
      { words: ['photo', 'picture', 'image'], hashtags: ['#photo', '#photography', '#pic'] },
      { words: ['video', 'recording'], hashtags: ['#video', '#recording', '#media'] },
      { words: ['work', 'project', 'meeting'], hashtags: ['#work', '#project', '#business'] },
      { words: ['food', 'cooking', 'recipe'], hashtags: ['#food', '#cooking', '#recipe'] },
      { words: ['travel', 'trip', 'vacation'], hashtags: ['#travel', '#trip', '#adventure'] },
      { words: ['music', 'song'], hashtags: ['#music', '#song', '#audio'] },
      { words: ['game', 'gaming', 'fun'], hashtags: ['#gaming', '#fun', '#entertainment'] },
      { words: ['nature', 'outdoor'], hashtags: ['#nature', '#outdoor', '#landscape'] },
      { words: ['tech', 'coding', 'software'], hashtags: ['#tech', '#coding', '#programming'] }
    ];
    
    for (const pattern of contentPatterns) {
      const matchingWords = pattern.words.filter(word => lowerText.includes(word));
      if (matchingWords.length > 0) {
        for (const hashtag of pattern.hashtags) {
          suggestions.push({
            hashtag,
            confidence: Math.min(0.8, matchingWords.length * 0.3),
            source: 'content-analysis',
            description: `Detected from: "${matchingWords.join(', ')}"`
          });
        }
      }
    }
    
    // Time-based suggestions
    const now = new Date();
    const hour = now.getHours();
    if (hour >= 6 && hour <= 10) {
      suggestions.push({
        hashtag: '#morning',
        confidence: 0.6,
        source: 'trending',
        description: 'Current time of day'
      });
    } else if (hour >= 17 && hour <= 20) {
      suggestions.push({
        hashtag: '#evening',
        confidence: 0.6,
        source: 'trending',
        description: 'Current time of day'
      });
    }
    
    // File type suggestions
    if (context.fileType) {
      if (context.fileType.startsWith('image/')) {
        suggestions.push({
          hashtag: '#photo',
          confidence: 0.8,
          source: 'content-analysis',
          description: 'Image file detected'
        });
      }
    }
    
    return suggestions.slice(0, 6); // Top 6 suggestions
  }
}

// Attachment preview component (reserved for future use)
export const AttachmentPreview: React.FC<{
  attachment: EnhancedAttachment;
  onRemove: () => void;
  onEditSubjects: () => void;
}> = ({ attachment, onRemove, onEditSubjects }) => {
  
  const getFileIcon = (type: string) => {
    switch (type) {
      case 'image': return '🖼️';
      case 'video': return '🎥';
      case 'audio': return '🎵';
      case 'document': return '📄';
      default: return '📎';
    }
  };
  
  return (
    <div className="attachment-preview">
      <div className="attachment-thumbnail">
        {attachment.thumbnail ? (
          <img src={attachment.thumbnail} alt={attachment.file.name} />
        ) : (
          <div className="attachment-icon">
            {getFileIcon(attachment.type)}
          </div>
        )}
        {attachment.processing && (
          <div className="processing-overlay">
            <div className="spinner"></div>
          </div>
        )}
      </div>
      
      <div className="attachment-info">
        <div className="attachment-name">{attachment.file.name}</div>
        
        <div className="attachment-subjects">
          {attachment.subjects.slice(0, 3).map((subject, index) => (
            <span key={index} className="subject-tag">
              #{subject}
            </span>
          ))}
          {attachment.subjects.length > 3 && (
            <span className="more-subjects">+{attachment.subjects.length - 3}</span>
          )}
        </div>
        
        <div className="attachment-trust">
          Trust Level: {attachment.trustLevel}
        </div>
      </div>
      
      <div className="attachment-actions">
        <button 
          onClick={onEditSubjects}
          className="action-button edit-button"
          title="Edit subjects"
        >
          ✏️
        </button>
        <button 
          onClick={onRemove}
          className="action-button remove-button"
          title="Remove attachment"
        >
          ✕
        </button>
      </div>
    </div>
  );
};

// Hashtag suggestions panel (reserved for future use)
export const HashtagSuggestionsPanel: React.FC<{
  suggestions: HashtagSuggestion[];
  onSelectHashtag: (hashtag: string) => void;
  visible: boolean;
}> = ({ suggestions, onSelectHashtag, visible }) => {
  
  if (!visible || suggestions.length === 0) return null;
  
  return (
    <div className="hashtag-suggestions-panel">
      <div className="suggestions-title">Suggested hashtags:</div>
      <div className="suggestions-container">
        {suggestions.map((suggestion, index) => (
          <button
            key={index}
            className="suggestion-chip"
            onClick={() => onSelectHashtag(suggestion.hashtag)}
            title={suggestion.description}
          >
            {suggestion.hashtag}
            {suggestion.confidence > 0.8 && <span className="high-confidence">⭐</span>}
          </button>
        ))}
      </div>
    </div>
  );
};

// Main enhanced message input component
export const EnhancedMessageInput: React.FC<EnhancedMessageInputProps> = ({
  onSendMessage,
  onStopStreaming,
  onHashtagClick: _onHashtagClick,
  onTextChange,
  placeholder = "Type a message...",
  disabled = false,
  theme = 'light',
  topicId,
  isStreaming = false,
  value,
  showMicrophoneButton: _showMicrophoneButton = true,
  whisperReady: _whisperReady = false,
  onMicrophoneClick: _onMicrophoneClick,
  replyingTo,
  onCancelReply,
  historyService,
  onCommandOutput,
  onClearView
}) => {
  // Controlled mode: use value from parent; Uncontrolled mode: use internal state
  const isControlled = value !== undefined;
  const [internalText, setInternalText] = useState('');
  const messageText = isControlled ? value : internalText;

  const [attachments, setAttachments] = useState<EnhancedAttachment[]>([]);
  
  // Log attachments whenever they change
  useEffect(() => {
    // Attachments state updated
  }, [attachments]);
  // Hashtag suggestions state (used by setters, read for future UI integration)
  const [, setHashtagSuggestions] = useState<HashtagSuggestion[]>([]);
  const [, setShowSuggestions] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevDisabledRef = useRef(disabled);
  const subjectExtractor = new WebSubjectExtractor();
  const hashtagSuggester = new WebHashtagSuggester();

  // Autocomplete providers (memoized)
  const autocompleteProviders = useMemo<AutocompleteProvider[]>(
    () => [new CommandProvider(), new EmojiProvider(), new IconProvider()],
    []
  );

  const autocomplete = useAutocomplete(autocompleteProviders);

  const inputHistory = useInputHistory(topicId, historyService);

  // Voice recording hook
  const audioRecorder = useAudioRecorder();

  // Platform-agnostic plans for local models
  const plans = usePlans();

  // Generate summary for document content using LLM
  const generateDocumentSummary = useCallback(async (extractedText: string, filename: string): Promise<string> => {
    if (!plans.ai) {
      console.warn('[EnhancedMessageInput] AI plan not available, using truncated text');
      return extractedText.slice(0, 500) + '...';
    }

    try {
      const response = await plans.ai.chat({
        messages: [{
          role: 'user',
          content: `Please provide a brief summary (2-3 sentences) of the following document titled "${filename}". Focus on the main topic and key points:\n\n${extractedText.slice(0, 10000)}`
        }],
        stream: false
      });

      if (response.success && response.data?.response) {
        return response.data.response;
      }

      // Fallback to truncated text
      return extractedText.slice(0, 500) + '...';
    } catch (error) {
      console.error('[EnhancedMessageInput] Summary generation failed:', error);
      return extractedText.slice(0, 500) + '...';
    }
  }, [plans.ai]);

  // Auto-focus input when conversation changes
  useEffect(() => {
    if (textareaRef.current && !disabled) {
      textareaRef.current.focus();
    }
  }, [topicId]);

  // Auto-focus when replying to a message
  useEffect(() => {
    if (replyingTo && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [replyingTo]);

  // Restore focus when transitioning from disabled to enabled (after send completes or AI finishes)
  // Track actual disabled state (prop OR internal isUploading OR isStreaming), not just the prop
  useEffect(() => {
    const isActuallyDisabled = disabled || isUploading || isStreaming;
    if (prevDisabledRef.current && !isActuallyDisabled && textareaRef.current) {
      // Small delay to ensure DOM is ready after re-enable
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    }
    prevDisabledRef.current = isActuallyDisabled;
  }, [disabled, isUploading, isStreaming]);

  // Auto-resize textarea when value changes (controlled mode)
  useEffect(() => {
    if (isControlled && textareaRef.current) {
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
          textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
        }
      });
    }
  }, [value, isControlled]);

  // Helper to update text - works in both controlled and uncontrolled modes
  const updateText = useCallback((text: string) => {
    if (isControlled) {
      // Controlled mode: notify parent (which updates value prop)
      onTextChange?.(text);
    } else {
      // Uncontrolled mode: update internal state
      setInternalText(text);
      onTextChange?.(text);
    }

    // Update autocomplete synchronously to avoid race conditions
    const cursorPos = textareaRef.current?.selectionStart ?? text.length;
    autocomplete.handleTextChange(text, cursorPos);
  }, [isControlled, onTextChange, autocomplete]);

  // Handle text input changes and hashtag detection
  const handleTextChange = useCallback(async (text: string) => {
    updateText(text);

    // Auto-resize textarea
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }

    // Check if user is typing a hashtag
    const hashtagMatch = text.match(/#[\w-]*$/);
    if (hashtagMatch) {
      const partialHashtag = hashtagMatch[0];

      if (partialHashtag.length > 1) {
        const suggestions = await hashtagSuggester.suggestHashtags(text, {});

        // Filter suggestions based on partial input
        const filteredSuggestions = suggestions.filter(s =>
          s.hashtag.toLowerCase().includes(partialHashtag.slice(1).toLowerCase())
        );

        setHashtagSuggestions(filteredSuggestions);
        setShowSuggestions(filteredSuggestions.length > 0);
      } else {
        setShowSuggestions(false);
      }
    } else {
      setShowSuggestions(false);
    }
  }, [hashtagSuggester, updateText]);
  
  // Select hashtag from suggestions (reserved for future UI integration)
  // Exported for use by parent components that want to integrate hashtag selection
  const selectHashtag = useCallback((hashtag: string) => {
    const newText = messageText.replace(/#[\w-]*$/, hashtag + ' ');
    updateText(newText);
    setShowSuggestions(false);
    textareaRef.current?.focus();
  }, [messageText, updateText]);
  // Export the function for use in render props pattern
  void selectHashtag;
  
  // Handle file selection - all files become attachments, PDFs get text extracted for AI context
  const handleFileSelection = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setIsUploading(true);

    try {
      const newAttachments: EnhancedAttachment[] = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        // Determine attachment type
        const attachmentType = file.type.startsWith('image/') ? 'image' :
                              file.type.startsWith('video/') ? 'video' :
                              file.type.startsWith('audio/') ? 'audio' : 'document';

        // Extract subjects from filename and type
        const extractedSubjects = subjectExtractor.extractSubjectsFromFile(file);

        // Generate thumbnail for images
        let thumbnail: string | undefined;
        if (attachmentType === 'image') {
          try {
            thumbnail = await generateImageThumbnail(file);
          } catch (err) {
            // Continue without thumbnail
          }
        }

        // For PDFs, extract text content so AI can see it
        let extractedText: string | undefined;
        let documentSummary: string | undefined;
        if (isPDF(file)) {
          try {
            const pdfResult = await extractPDFText(file);
            extractedText = pdfResult.text;
            // Add document-specific subjects
            if (pdfResult.metadata.title) {
              extractedSubjects.push('document');
            }

            // Generate summary for the user to review/edit before sending
            if (extractedText) {
              setIsSummarizing(true);
              try {
                documentSummary = await generateDocumentSummary(extractedText, file.name);
              } finally {
                setIsSummarizing(false);
              }
            }
          } catch (err) {
            console.warn('PDF text extraction failed, attaching without text:', err);
          }
        }

        const attachment: EnhancedAttachment = {
          id: `${Date.now()}_${i}`,
          file,
          type: attachmentType,
          thumbnail,
          subjects: extractedSubjects,
          trustLevel: 3, // Default colleague level
          processing: false,
          extractedText // Include extracted text for AI context
        };

        newAttachments.push(attachment);

        // Pre-fill message with summary for user to review/edit
        if (documentSummary) {
          updateText(documentSummary);
          // Auto-resize textarea to fit summary
          requestAnimationFrame(() => {
            if (textareaRef.current) {
              textareaRef.current.style.height = 'auto';
              textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
              textareaRef.current.focus();
            }
          });
        }
      }

      setAttachments(prev => [...prev, ...newAttachments]);
    } catch (error) {
      console.error('File processing failed:', error);
      alert('Failed to process selected files');
    } finally {
      setIsUploading(false);
    }
  }, [subjectExtractor]);
  
  // Generate image thumbnail
  const generateImageThumbnail = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      
      img.onload = () => {
        // Use larger size for better quality preview
        const maxWidth = 800;
        const maxHeight = 600;
        let { width, height } = img;
        
        // Calculate new dimensions maintaining aspect ratio
        const scale = Math.min(maxWidth / width, maxHeight / height, 1); // Don't upscale
        const newWidth = Math.floor(width * scale);
        const newHeight = Math.floor(height * scale);
        
        canvas.width = newWidth;
        canvas.height = newHeight;
        
        ctx?.drawImage(img, 0, 0, newWidth, newHeight);
        resolve(canvas.toDataURL('image/jpeg', 0.9)); // Higher quality
      };
      
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  };
  
  // Handle drag and drop
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);
  
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFileSelection(e.dataTransfer.files);
  }, [handleFileSelection]);
  
  // Remove attachment
  const removeAttachment = useCallback((attachmentId: string) => {
    setAttachments(prev => prev.filter(a => a.id !== attachmentId));
  }, []);
  
  // Edit attachment subjects (reserved for future UI integration)
  const editAttachmentSubjects = useCallback((attachmentId: string) => {
    // TODO: Show subject editing modal
    const newSubjects = prompt('Enter subjects (space-separated):');
    if (newSubjects) {
      setAttachments(prev => prev.map(a =>
        a.id === attachmentId
          ? { ...a, subjects: newSubjects.split(' ').filter(s => s.trim()) }
          : a
      ));
    }
  }, []);
  // Export the function for use in render props pattern
  void editAttachmentSubjects;

  // Handle voice recording
  const handleVoiceButtonClick = useCallback(async () => {
    if (audioRecorder.state === 'idle') {
      try {
        await audioRecorder.startRecording();
      } catch (err) {
        console.error('Failed to start recording:', err);
      }
    } else if (audioRecorder.state === 'recording') {
      try {
        const result = await audioRecorder.stopRecording();

        // Fail fast if localModels plan is not available
        if (!plans.localModels) {
          throw new Error('Local models not available - voice transcription requires local model support');
        }

        // Check if Whisper is ready
        const readyResponse = await plans.localModels.whisperIsReady();
        if (!readyResponse?.data) {
          throw new Error('Whisper model not ready - please wait for it to load');
        }

        // Transcribe audio - convert Float32Array to regular array for serialization
        const transcriptionResponse = await plans.localModels.whisperTranscribe({
          audio: Array.from(result.audioData),
          language: undefined
        });

        if (!transcriptionResponse?.success) {
          throw new Error(transcriptionResponse?.error || 'Transcription failed');
        }

        const transcription = transcriptionResponse.data;

        if (transcription?.text) {
          // Insert transcribed text at cursor position
          const textarea = textareaRef.current;
          if (textarea) {
            const start = textarea.selectionStart;
            const end = textarea.selectionEnd;
            const currentText = messageText;
            const newText = currentText.substring(0, start) + transcription.text + currentText.substring(end);

            updateText(newText);

            // Move cursor to end of inserted text
            requestAnimationFrame(() => {
              const newCursorPos = start + transcription.text.length;
              textarea.setSelectionRange(newCursorPos, newCursorPos);
              textarea.focus();

              // Auto-resize textarea
              textarea.style.height = 'auto';
              textarea.style.height = `${textarea.scrollHeight}px`;
            });
          }
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error during transcription';
        console.error('Voice transcription failed:', errorMessage);
        // TODO: Show user-facing error notification when toast system is available
      }
    }
  }, [audioRecorder, messageText]);

  // Send message
  const handleSend = useCallback(async () => {
    // Capture current state without clearing yet
    const textToSend = messageText;
    const attachmentsToSend = attachments;

    console.log('[EnhancedMessageInput] handleSend called, messageText:', textToSend, 'attachments:', attachmentsToSend.length);

    if (!textToSend.trim() && attachmentsToSend.length === 0) {
      console.log('[EnhancedMessageInput] Empty message, not sending');
      return;
    }

    // Check for slash command
    const parsed = CommandRegistry.parse(textToSend);
    if (parsed && attachmentsToSend.length === 0) {
      const registry = CommandRegistry.instance;
      const command = registry.getCommand(parsed.name);
      if (command) {
        try {
          const result = await registry.execute(textToSend, {
            topicId: (topicId ?? '') as any,
            userId: '' as any,
            sendMessage: async (text: string) => {
              await onSendMessage(text, []);
            }
          });

          // Clear input
          if (!isControlled) {
            setInternalText('');
          }

          // Handle command result
          if (result.type === 'message') {
            await onSendMessage(result.text, []);
          } else if (result.type === 'action') {
            if (parsed.name === 'clear') {
              onClearView?.();
            }
          } else if (result.type === 'error') {
            onCommandOutput?.(result.message);
          }
        } catch (error) {
          console.error('[EnhancedMessageInput] Command failed:', error);
        }

        // Record in history even for commands
        await inputHistory.addEntry(textToSend);
        return;
      }
    }

    // Original send flow
    try {
      console.log('[EnhancedMessageInput] Setting upload state and calling onSendMessage');
      setIsUploading(true);

      await onSendMessage(textToSend, attachmentsToSend);
      console.log('[EnhancedMessageInput] onSendMessage completed successfully');

      // Only clear after successful send (controlled mode: parent handles clearing)
      if (!isControlled) {
        setInternalText('');
      }
      setAttachments([]);
      setShowSuggestions(false);

      // Reset textarea height (focus restored by useEffect when isUploading becomes false)
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }

      // Record in history
      await inputHistory.addEntry(textToSend);
    } catch (error) {
      console.error('[EnhancedMessageInput] Send failed:', error);
      alert('Failed to send message: ' + (error instanceof Error ? error.message : 'Unknown error'));
    } finally {
      setIsUploading(false);
    }
  }, [messageText, attachments, onSendMessage, isControlled, topicId, inputHistory, onCommandOutput, onClearView])
  
  // Handle key down (onKeyPress is deprecated)
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // 1. Autocomplete gets first priority
    const acResult = autocomplete.handleKeyDown(e.key, e.shiftKey);
    if (acResult) {
      e.preventDefault();
      if (acResult !== 'consumed' && autocomplete.triggerInfo) {
        // An item was selected, apply the action
        const currentText = messageText;
        const {start, end} = autocomplete.triggerInfo;
        if (acResult.type === 'insert') {
          const newText =
            currentText.slice(0, start) +
            acResult.text +
            currentText.slice(end);
          updateText(newText);
        } else if (acResult.type === 'replace') {
          updateText(acResult.text);
        }
      }
      return;
    }

    // 2. History navigation (only when autocomplete is closed)
    if (e.key === 'ArrowUp' && !e.shiftKey) {
      const textarea = textareaRef.current;
      const atStart =
        !textarea ||
        textarea.selectionStart === 0 ||
        messageText.trim() === '';
      if (atStart) {
        const historyText = inputHistory.navigateUp(messageText);
        if (historyText !== undefined) {
          e.preventDefault();
          updateText(historyText);
          return;
        }
      }
    }

    if (e.key === 'ArrowDown' && !e.shiftKey) {
      if (inputHistory.isNavigating) {
        const historyText = inputHistory.navigateDown();
        if (historyText !== undefined) {
          e.preventDefault();
          updateText(historyText);
          return;
        }
      }
    }

    // 3. Original key handlers
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === 'Escape' && replyingTo && onCancelReply) {
      e.preventDefault();
      onCancelReply();
    }
  }, [autocomplete, inputHistory, messageText, handleSend, replyingTo, onCancelReply, updateText]);
  
  const canSend = (messageText.trim().length > 0 || attachments.length > 0) && !isUploading;
  
  return (
    <div className={`enhanced-message-input ${theme} ${isDragOver ? 'drag-over' : ''}`}>
      {/* Hashtag suggestions - DISABLED (unused feature, regression)
      <HashtagSuggestionsPanel
        suggestions={hashtagSuggestions}
        onSelectHashtag={selectHashtag}
        visible={showSuggestions}
      />
      */}

      {/* Autocomplete popup */}
      <AutocompletePopup
        items={autocomplete.items}
        selectedIndex={autocomplete.selectedIndex}
        onSelect={(index) => {
          const triggerInfo = autocomplete.triggerInfo;
          const action = autocomplete.select(index);
          if (action && triggerInfo) {
            const {start, end} = triggerInfo;
            if (action.type === 'insert') {
              const newText =
                messageText.slice(0, start) +
                action.text +
                messageText.slice(end);
              updateText(newText);
            } else if (action.type === 'replace') {
              updateText(action.text);
            }
          }
        }}
        onHover={(index) => {
          autocomplete.setSelectedIndex(index);
        }}
        visible={autocomplete.isOpen}
      />

      {/* Attachment previews */}
      {attachments.length > 0 && (
        <div style={{
          padding: '20px',
          background: '#1a1a1a',
          borderBottom: '1px solid #333'
        }}>
          {attachments.map((attachment) => (
            <div key={attachment.id} style={{
              maxWidth: '600px',
              margin: '0 auto',
              textAlign: 'center'
            }}>
              {attachment.thumbnail && (
                <img 
                  src={attachment.thumbnail} 
                  alt={attachment.file.name}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '400px',
                    borderRadius: '8px',
                    display: 'block',
                    margin: '0 auto 15px'
                  }}
                />
              )}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                gap: '15px'
              }}>
                <div style={{ color: '#fff', fontSize: '16px' }}>
                  {attachment.file.name}
                </div>
                <button
                  onClick={() => removeAttachment(attachment.id)}
                  style={{
                    background: '#ff4444',
                    color: 'white',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '14px'
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      
      {/* Reply banner */}
      {replyingTo && (
        <div className={`reply-banner ${theme}`}>
          <div className="reply-banner-accent" />
          <div className="reply-banner-content">
            <span className="reply-banner-label">Replying to {replyingTo.senderName}</span>
            <span className="reply-banner-text">{replyingTo.text}</span>
          </div>
          <button
            className="reply-banner-close"
            onClick={onCancelReply}
            title="Cancel reply"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round"/>
            </svg>
          </button>
        </div>
      )}

      {/* Input row */}
      <div
        className="input-row"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* File upload button */}
        <button
          className="attach-button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isUploading}
          title="Attach file"
        >
          📎
        </button>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFileSelection(e.target.files);
            }
          }}
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt"
        />

        {/* Text input container with clear button */}
        <div className="relative flex-1">
          <textarea
            ref={textareaRef}
            className="message-textarea"
            value={messageText}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || isUploading}
            rows={1}
          />
          {/* Clear button - integrated into the textarea */}
          {messageText && !disabled && !isUploading && (
            <button
              onClick={() => {
                updateText('');
                if (textareaRef.current) {
                  textareaRef.current.style.height = 'auto';
                  textareaRef.current.focus();
                }
              }}
              className="clear-text-button"
              title="Clear text"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round"/>
              </svg>
            </button>
          )}
        </div>

        {/* Voice recording button */}
        <button
          className={`attach-button mic-button ${audioRecorder.state === 'recording' ? 'recording' : ''} ${audioRecorder.state === 'processing' ? 'processing' : ''}`}
          onClick={handleVoiceButtonClick}
          disabled={disabled || isUploading || audioRecorder.state === 'processing'}
          title={audioRecorder.state === 'recording' ? 'Stop recording' : 'Start voice recording'}
        >
          {audioRecorder.state === 'recording' ? '⏹' : '🎤'}
          {(audioRecorder.state === 'recording' || audioRecorder.state === 'processing') && (
            <span className={`recording-badge ${audioRecorder.state === 'processing' ? 'processing' : ''}`}>
              {audioRecorder.state === 'processing' ? '...' : `${audioRecorder.duration}s`}
            </span>
          )}
        </button>

        {/* Send or Stop button */}
        {isStreaming ? (
          <button
            className="send-button stop-button"
            onClick={onStopStreaming}
            title="Stop streaming"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <rect x="3" y="3" width="10" height="10" rx="1"/>
            </svg>
          </button>
        ) : (
          <button
            className={`send-button ${canSend ? 'active' : ''}`}
            onClick={handleSend}
            disabled={!canSend}
            title="Send message"
          >
            {isUploading ? '⏳' : '➤'}
          </button>
        )}
      </div>
      
      {isDragOver && (
        <div className="drag-overlay">
          <div className="drag-message">Drop files here to attach</div>
        </div>
      )}

      {isSummarizing && (
        <div className="summarizing-overlay">
          <div className="summarizing-message">
            <div className="spinner"></div>
            Generating summary...
          </div>
        </div>
      )}
    </div>
  );
};