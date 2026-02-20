/**
 * StreamImage Component
 *
 * Renders an image from a Stream.
 * Loads single-chunk image stream and displays as blob URL.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, Download, Copy, Share2, Check } from 'lucide-react';

interface StreamImageProps {
    streamId: string;
    alt?: string;
    className?: string;
    style?: React.CSSProperties;
    onLoad?: () => void;
    onError?: (error: Error) => void;
}

/**
 * Hook to load stream image data via HTTP API
 */
function useStreamImage(streamId: string): {
    data: Uint8Array | null;
    loading: boolean;
    error: Error | null;
    base64: string | null;
} {
    const [data, setData] = useState<Uint8Array | null>(null);
    const [base64, setBase64] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function loadImage() {
            try {
                setLoading(true);
                setError(null);

                // Fetch stream data via HTTP API
                const response = await fetch('/api/invoke', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        channel: 'stream:getData',
                        params: { streamId }
                    })
                });

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }

                const result = await response.json();

                if (!result.success) {
                    throw new Error(result.error || 'Failed to load stream');
                }

                if (!cancelled) {
                    // Store base64 data for direct use
                    setBase64(result.data.base64);

                    // Also convert to Uint8Array if needed
                    const binaryString = atob(result.data.base64);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    setData(bytes);
                }

            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err : new Error(String(err)));
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        loadImage();

        return () => {
            cancelled = true;
        };
    }, [streamId]);

    return { data, loading, error, base64 };
}

/**
 * Image skeleton loader
 */
function ImageSkeleton({ className }: { className?: string }) {
    return (
        <div
            className={className}
            style={{
                width: '256px',
                height: '256px',
                backgroundColor: '#2a2a2a',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                animation: 'pulse 1.5s ease-in-out infinite'
            }}
        >
            <span style={{ color: '#666' }}>Loading...</span>
        </div>
    );
}

/**
 * Image error display
 */
function ImageError({ message, className }: { message: string; className?: string }) {
    return (
        <div
            className={className}
            style={{
                width: '256px',
                height: '256px',
                backgroundColor: '#3a2a2a',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
                textAlign: 'center'
            }}
        >
            <span style={{ color: '#f88' }}>{message}</span>
        </div>
    );
}

/**
 * StreamImage Component
 */
export function StreamImage({
    streamId,
    alt = 'Generated image',
    className = 'generated-image',
    style,
    onLoad,
    onError
}: StreamImageProps) {
    const { data: _data, loading, error, base64 } = useStreamImage(streamId);
    const [showMenu, setShowMenu] = useState(false);
    const [copied, setCopied] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    // Create data URL from base64
    const dataUrl = useMemo(() => {
        if (!base64) return null;
        return `data:image/png;base64,${base64}`;
    }, [base64]);

    // Handle error callback
    useEffect(() => {
        if (error && onError) {
            onError(error);
        }
    }, [error, onError]);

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

    // Download handler
    const handleDownload = () => {
        if (!dataUrl) return;

        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `generated-image-${streamId.slice(0, 8)}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setShowMenu(false);
    };

    // Copy to clipboard handler
    const handleCopy = async () => {
        if (!base64) return;

        try {
            // Convert base64 to blob
            const binaryString = atob(base64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: 'image/png' });

            // Use Clipboard API to write image
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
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
        if (!base64) return;

        try {
            // Convert base64 to blob/file for sharing
            const binaryString = atob(base64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }
            const blob = new Blob([bytes], { type: 'image/png' });
            const file = new File([blob], `generated-image-${streamId.slice(0, 8)}.png`, { type: 'image/png' });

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

    if (loading) {
        return <ImageSkeleton className={className} />;
    }

    if (error) {
        return <ImageError message={error.message} className={className} />;
    }

    if (!dataUrl) {
        return <ImageError message="No image data" className={className} />;
    }

    return (
        <div style={{ position: 'relative', display: 'inline-block' }} ref={menuRef}>
            <img
                src={dataUrl}
                alt={alt}
                className={className}
                style={{
                    maxWidth: '100%',
                    borderRadius: '8px',
                    marginTop: '8px',
                    marginBottom: '8px',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                    ...style
                }}
                loading="lazy"
                onLoad={onLoad}
            />

            {/* Menu toggle button - bottom right corner */}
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
                onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
                }}
                onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(0, 0, 0, 0.6)';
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
}

export default StreamImage;
