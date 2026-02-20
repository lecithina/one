import * as React from "react";
import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { cn } from "../../lib/utils";

export interface HashDisplayProps {
  /** The full hash value to display */
  hash: string;
  /** Number of characters to show in abbreviated form (default: 12) */
  abbreviateLength?: number;
  /** Optional label to show before the hash */
  label?: string;
  /** Additional className for the container */
  className?: string;
  /** Use monospace font (default: true) */
  mono?: boolean;
}

/**
 * Displays an abbreviated hash that expands on click to show the full hash with copy functionality.
 */
export function HashDisplay({
  hash,
  abbreviateLength = 12,
  label,
  className,
  mono = true,
}: HashDisplayProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const abbreviated = hash.length > abbreviateLength
    ? hash.slice(0, abbreviateLength) + "..."
    : hash;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await navigator.clipboard.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleToggle = () => {
    setExpanded(!expanded);
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 cursor-pointer",
        "text-xs text-muted-foreground hover:text-foreground transition-colors",
        mono && "font-mono",
        className
      )}
      onClick={handleToggle}
    >
      {label && <span className="font-sans text-muted-foreground">{label}</span>}
      {expanded ? (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-muted/50">
          <span className="break-all">{hash}</span>
          <button
            onClick={handleCopy}
            className="p-0.5 hover:bg-muted rounded transition-colors flex-shrink-0"
            title="Copy hash"
          >
            {copied ? (
              <Check className="h-3 w-3 text-green-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>
        </span>
      ) : (
        <span className="hover:underline">{abbreviated}</span>
      )}
    </span>
  );
}
