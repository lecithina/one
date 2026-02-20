/**
 * GlueContentProposalCard - Editable card for AI-rewritten content proposals
 *
 * Shows the rewritten post with source info, edit capability, and approve/dismiss actions.
 * Used in the glue.one topic's above-the-chat area.
 */

import { useState } from 'react';
import { Check, X, ExternalLink, Edit, Rss, Play, FileText } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import type { GlueContentProposal } from '@refinio/lama.core/plans/glue-content-proposal-types.js';

interface GlueContentProposalCardProps {
  proposal: GlueContentProposal;
  onApprove: (proposalIdHash: string, publishText: string) => Promise<unknown>;
  onDismiss: (proposalIdHash: string) => Promise<unknown>;
}

const sourceIcons = {
  rss: Rss,
  youtube: Play,
  document: FileText,
} as const;

export function GlueContentProposalCard({
  proposal,
  onApprove,
  onDismiss,
}: GlueContentProposalCardProps) {
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(proposal.rewrittenContent);
  const [submitting, setSubmitting] = useState(false);

  const SourceIcon = sourceIcons[proposal.sourceType] || FileText;

  const handleApprove = async () => {
    setSubmitting(true);
    try {
      await onApprove(proposal.idHash, editText);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = async () => {
    setSubmitting(true);
    try {
      await onDismiss(proposal.idHash);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2">
      {/* Header */}
      <div className="flex items-center gap-2">
        <SourceIcon className="h-4 w-4 text-muted-foreground shrink-0" />
        <Badge variant="outline" className="text-xs">
          {proposal.sourceType}
        </Badge>
        <span className="text-sm font-medium truncate flex-1">
          {proposal.sourceTitle}
        </span>
        {proposal.sourceUrl && (
          <a
            href={proposal.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground hover:text-foreground"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Content - editable or readonly */}
      {editing ? (
        <textarea
          className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-1 focus:ring-ring"
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          disabled={submitting}
        />
      ) : (
        <div
          className="text-sm text-muted-foreground whitespace-pre-wrap cursor-pointer hover:text-foreground transition-colors"
          onClick={() => setEditing(true)}
          title="Click to edit"
        >
          {editText}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 justify-end">
        {!editing ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditing(true)}
            disabled={submitting}
          >
            <Edit className="h-3.5 w-3.5 mr-1" />
            Edit
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditing(false);
              setEditText(proposal.rewrittenContent);
            }}
            disabled={submitting}
          >
            Reset
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={handleDismiss}
          disabled={submitting}
        >
          <X className="h-3.5 w-3.5 mr-1" />
          Dismiss
        </Button>
        <Button
          variant="default"
          size="sm"
          onClick={handleApprove}
          disabled={submitting}
        >
          <Check className="h-3.5 w-3.5 mr-1" />
          Publish
        </Button>
      </div>
    </div>
  );
}
