/**
 * MemoryView - Platform-agnostic component
 *
 * Displays extracted knowledge, subjects, and keywords from conversations.
 * Uses the shared useMemory hook for data access.
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardDescription } from './ui/card'
import { Tag, FileText, RefreshCw, Database, Clock, Link2, GripHorizontal, Brain, Download, Upload, ChevronRight, BookOpen, Lightbulb, Users } from 'lucide-react'
import { useMemory, type MemorySubject, type MemoryObject } from '../hooks/useMemory'
import { formatDistanceToNow, format } from 'date-fns'
import { KnowledgeGraph3D } from './KnowledgeGraph3D'
import { useKnowledgeGraph } from '../hooks/useKnowledgeGraph'
import { AppHeader } from './layout/AppHeader'
import { CardContextMenu } from './ui/card-context-menu'
import { MemoryImportDialog } from './memory/MemoryImportDialog'
import { usePlans } from '@refinio/ui.core'

export interface MemoryViewProps {
  /** App menu items for navigation */
  appMenuItems?: Array<{
    label: string
    onClick: () => void
    icon?: React.ReactNode
  }>
  /** Add space for macOS traffic lights */
  trafficLightSpace?: boolean
}

/**
 * Generate HTML document for a memory subject
 */
function generateSubjectHtml(subject: MemorySubject): string {
  const exportDate = new Date().toISOString()
  const createdDate = subject.createdAt ? format(new Date(subject.createdAt), 'PPpp') : 'Unknown'
  const lastSeenDate = subject.lastSeenAt ? format(new Date(subject.lastSeenAt), 'PPpp') : 'Unknown'

  const escapeHtml = (text: string): string => {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
  }

  const keywordsHtml = subject.keywords.map(k =>
    `<span class="keyword" itemprop="keywords">${escapeHtml(k)}</span>`
  ).join('')

  const sourcesHtml = subject.sources.map(s =>
    `<div class="source" itemscope itemtype="//refin.io/Source">
      <span itemprop="type">${escapeHtml(s.type)}</span>:
      <span itemprop="id">${escapeHtml(s.id)}</span>
      <time itemprop="extractedAt" datetime="${new Date(s.extractedAt).toISOString()}">
        ${format(new Date(s.extractedAt), 'PPpp')}
      </time>
    </div>`
  ).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'unsafe-inline'; img-src data: 'self'; script-src 'none';">
  <title>Memory Subject: ${escapeHtml(subject.description)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      line-height: 1.6;
      margin: 0;
      padding: 0;
      background-color: #f5f5f5;
      color: #333;
    }
    .export-header {
      background: white;
      border-bottom: 3px solid #8b5cf6;
      padding: 30px;
      margin-bottom: 20px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.1);
    }
    .export-title {
      font-size: 1.8em;
      margin: 0 0 10px 0;
      color: #8b5cf6;
    }
    .export-subtitle {
      color: #666;
      margin: 0 0 20px 0;
    }
    .export-meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 15px;
      margin-bottom: 25px;
    }
    .meta-item { display: flex; flex-direction: column; }
    .meta-label {
      font-weight: 600;
      color: #666;
      font-size: 0.9em;
      text-transform: uppercase;
    }
    .meta-value { font-size: 1.1em; margin-top: 5px; }
    .keywords-section {
      margin-bottom: 25px;
    }
    .keywords-title {
      font-size: 1.1em;
      margin: 0 0 10px 0;
      color: #666;
    }
    .keywords-list { display: flex; flex-wrap: wrap; gap: 8px; }
    .keyword {
      background: rgba(139, 92, 246, 0.15);
      color: #8b5cf6;
      border-radius: 20px;
      padding: 6px 14px;
      font-size: 0.9em;
    }
    .sources-section {
      border-top: 1px solid #eee;
      padding-top: 20px;
    }
    .sources-title {
      font-size: 1.1em;
      margin: 0 0 10px 0;
      color: #666;
    }
    .source {
      background: #f8f9fa;
      border: 1px solid #dee2e6;
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
      font-size: 0.9em;
    }
    .export-footer {
      margin-top: 50px;
      background: white;
      border-top: 1px solid #dee2e6;
      padding: 30px;
      text-align: center;
    }
    .export-notice { font-size: 0.9em; color: #666; }
    code {
      background: rgba(0,0,0,0.05);
      padding: 2px 6px;
      border-radius: 4px;
      font-family: Monaco, Consolas, monospace;
      font-size: 0.9em;
    }
    @media print {
      body { background: white; }
      .export-header { box-shadow: none; border-bottom: 2px solid #333; }
    }
  </style>
</head>
<body>
  <header class="export-header" itemscope itemtype="//refin.io/Subject">
    <h1 class="export-title" itemprop="description">${escapeHtml(subject.description)}</h1>
    <p class="export-subtitle">Memory Subject</p>
    <div class="export-meta">
      ${subject.idHash ? `<meta itemprop="idHash" content="${escapeHtml(subject.idHash)}">` : ''}
      <div class="meta-item">
        <span class="meta-label">ID</span>
        <code class="meta-value">${escapeHtml(subject.id || subject.idHash || 'N/A')}</code>
      </div>
      <div class="meta-item">
        <span class="meta-label">Created</span>
        <time class="meta-value" itemprop="createdAt">${createdDate}</time>
      </div>
      <div class="meta-item">
        <span class="meta-label">Last Seen</span>
        <time class="meta-value" itemprop="lastSeenAt">${lastSeenDate}</time>
      </div>
      ${subject.topic ? `
      <div class="meta-item">
        <span class="meta-label">Source Topic</span>
        <span class="meta-value" itemprop="topic">${escapeHtml(subject.topic)}</span>
      </div>` : ''}
    </div>
    ${subject.keywords.length > 0 ? `
    <div class="keywords-section">
      <h2 class="keywords-title">Keywords (${subject.keywords.length})</h2>
      <div class="keywords-list">${keywordsHtml}</div>
    </div>` : ''}
    ${subject.sources.length > 0 ? `
    <div class="sources-section">
      <h2 class="sources-title">Sources (${subject.sources.length})</h2>
      ${sourcesHtml}
    </div>` : ''}
  </header>
  <footer class="export-footer">
    <p class="export-notice">
      Exported from LAMA Memory on ${format(new Date(exportDate), 'PPpp')}.
    </p>
  </footer>
</body>
</html>`
}

/**
 * Trigger download of HTML file
 */
function downloadHtml(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function MemoryView({ appMenuItems = [], trafficLightSpace = false }: MemoryViewProps) {
  const { subjects, memories, stats, loading, error, refresh } = useMemory()
  const { data: graphData, loading: graphLoading, error: graphError } = useKnowledgeGraph()
  const { memory } = usePlans()

  // Import dialog state
  const [importDialogOpen, setImportDialogOpen] = useState(false)

  // Export handler for subjects - uses plan with signed HTML, falls back to local generation
  const handleExportHtml = useCallback(async (subject: MemorySubject) => {
    const safeDescription = subject.description
      .replace(/[^a-z0-9]+/gi, '-')
      .slice(0, 50)
      .toLowerCase()

    // Try to use the plan for signed export
    if (memory?.exportMemory && subject.idHash) {
      try {
        const result = await memory.exportMemory({
          hash: subject.idHash,
          options: { sign: true, embedProfile: true, embedCertificateChain: true }
        })

        if (result.success && result.html) {
          const filename = result.filename || `memory-${safeDescription}-${Date.now()}.html`
          downloadHtml(result.html, filename)
          return
        }
      } catch (err) {
        console.warn('[MemoryView] Signed export failed, falling back to local:', err)
      }
    }

    // Fallback to local HTML generation (unsigned)
    const html = generateSubjectHtml(subject)
    const filename = `memory-subject-${safeDescription}-${Date.now()}.html`
    downloadHtml(html, filename)
  }, [memory])

  // Handle successful import
  const handleImported = useCallback(() => {
    refresh()
  }, [refresh])

  // Resizable hero section state
  const [heroHeight, setHeroHeight] = useState(350)
  const isDragging = useRef(false)
  const startY = useRef(0)
  const startHeight = useRef(0)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging.current = true
    startY.current = e.clientY
    startHeight.current = heroHeight
    e.preventDefault()
  }, [heroHeight])

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return
      const delta = e.clientY - startY.current
      const newHeight = Math.max(150, Math.min(600, startHeight.current + delta))
      setHeroHeight(newHeight)
    }

    const handleMouseUp = () => {
      isDragging.current = false
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [])

  return (
    <div className="h-full flex flex-col">
      <AppHeader title="Memory" menuItems={appMenuItems} trafficLightSpace={trafficLightSpace} />
      <div className="flex-1 flex flex-col p-4 overflow-auto">
      {/* 3D Knowledge Graph Hero */}
      {graphError && (
        <div className="border border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800 rounded-lg p-3 mb-4">
          <p className="text-sm text-red-700 dark:text-red-300">Graph Error: {graphError}</p>
        </div>
      )}
      <div className="flex flex-col mb-4">
        <div style={{ height: heroHeight }} className="border rounded-t-lg overflow-hidden">
          <KnowledgeGraph3D
            data={graphData}
            loading={graphLoading}
          />
        </div>
        {/* Resize Handle */}
        <div
          onMouseDown={handleMouseDown}
          className="h-3 border-x border-b rounded-b-lg bg-muted/50 hover:bg-muted cursor-ns-resize flex items-center justify-center group"
        >
          <GripHorizontal className="h-3 w-3 text-muted-foreground/50 group-hover:text-muted-foreground" />
        </div>
      </div>

      <Card>
        <CardHeader className="py-3">
          <div className="flex items-center justify-between">
            <CardDescription className="mb-0">
              Extracted knowledge, subjects, and keywords from your conversations
            </CardDescription>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setImportDialogOpen(true)}
                className="p-2 rounded-md hover:bg-muted transition-colors"
                title="Import Memory"
              >
                <Upload className="h-4 w-4" />
              </button>
              <button
                onClick={refresh}
                disabled={loading}
                className="p-2 rounded-md hover:bg-muted transition-colors disabled:opacity-50"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Stats Summary */}
          <div className="flex flex-wrap gap-3 mb-6">
            <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-lg">
              <BookOpen className="h-4 w-4 text-violet-500" />
              <span className="text-sm font-medium">{stats.memoryCount} memories</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-lg">
              <Database className="h-4 w-4 text-blue-500" />
              <span className="text-sm font-medium">{stats.subjectCount} subjects</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-lg">
              <Tag className="h-4 w-4 text-green-500" />
              <span className="text-sm font-medium">{stats.keywordCount} keywords</span>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-lg">
              <FileText className="h-4 w-4 text-purple-500" />
              <span className="text-sm font-medium">{stats.topicCount} conversations</span>
            </div>
          </div>

          {/* Error State */}
          {error && (
            <div className="border border-red-200 bg-red-50 rounded-lg p-4 mb-4">
              <p className="text-sm text-red-700">{error}</p>
            </div>
          )}

          {/* Loading State */}
          {loading && (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-muted-foreground">Loading memory...</span>
            </div>
          )}

          {/* Empty State */}
          {!loading && subjects.length === 0 && memories.length === 0 && (
            <div className="space-y-6">
              <div className="border rounded-lg p-6 text-center">
                <Brain className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                <h3 className="font-medium mb-2">No Memories Yet</h3>
                <p className="text-sm text-muted-foreground">
                  Start conversations to build your knowledge base.
                  Subjects and keywords will be extracted automatically.
                </p>
              </div>
            </div>
          )}

          {/* Memories List */}
          {!loading && memories.length > 0 && (
            <div className="space-y-4 mb-6">
              <h3 className="font-medium flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-violet-500" />
                Memories ({memories.length})
              </h3>

              <div className="space-y-3">
                {memories.map((memoryObj) => (
                  <MemoryCard key={memoryObj.idHash} memory={memoryObj} />
                ))}
              </div>
            </div>
          )}

          {/* Subjects List */}
          {!loading && subjects.length > 0 && (
            <div className="space-y-4">
              <h3 className="font-medium flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-500" />
                Subjects ({subjects.length})
              </h3>

              <div className="space-y-3">
                {subjects.map((subject) => (
                  <SubjectCard key={subject.id} subject={subject} onExportHtml={handleExportHtml} />
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      </div>

      {/* Import Dialog */}
      <MemoryImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={handleImported}
      />
    </div>
  )
}

interface SubjectCardProps {
  subject: MemorySubject
  onExportHtml?: (subject: MemorySubject) => void
}

function SubjectCard({ subject, onExportHtml }: SubjectCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const timeAgo = subject.lastSeenAt || subject.createdAt
    ? formatDistanceToNow(new Date(subject.lastSeenAt || subject.createdAt!), { addSuffix: true })
    : null

  return (
    <div
      className="group border rounded-lg p-4 hover:bg-muted/50 transition-colors cursor-pointer"
      onClick={() => setIsExpanded(!isExpanded)}
    >
      {/* Collapsed view: description and time only */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <ChevronRight
            className={`h-4 w-4 text-muted-foreground transition-transform flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}
          />
          <h4 className="font-medium text-sm truncate">{subject.description}</h4>
        </div>

        <div className="flex items-center gap-2 ml-2 flex-shrink-0">
          {timeAgo && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              <span>{timeAgo}</span>
            </div>
          )}
          <CardContextMenu
            config={{
              customActions: [
                {
                  label: 'Export to HTML',
                  icon: Download,
                  onClick: (e?: React.MouseEvent) => {
                    e?.stopPropagation()
                    onExportHtml?.(subject)
                  }
                }
              ]
            }}
          />
        </div>
      </div>

      {/* Expanded view: summary */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-border/50" onClick={(e) => e.stopPropagation()}>
          {/* Summary */}
          {subject.summary && subject.summary !== subject.description && (
            <p className="text-sm text-muted-foreground mb-3">{subject.summary}</p>
          )}

          {/* Keywords */}
          {subject.keywords.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-2">
              {subject.keywords.map((keyword, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-xs"
                  style={{
                    backgroundColor: 'hsl(var(--subject) / 0.15)',
                    color: 'hsl(var(--subject))'
                  }}
                >
                  {keyword}
                </span>
              ))}
            </div>
          )}

          {/* Source Topic */}
          {subject.topic && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Link2 className="h-3 w-3" />
              <span className="truncate" title={subject.topic}>
                {subject.topic}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

interface MemoryCardProps {
  memory: MemoryObject
}

function MemoryCard({ memory }: MemoryCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const timeAgo = memory.createdAt
    ? formatDistanceToNow(new Date(memory.createdAt), { addSuffix: true })
    : null

  return (
    <div
      className="group border rounded-lg p-4 hover:bg-muted/50 transition-colors cursor-pointer border-violet-200 dark:border-violet-800"
      onClick={() => setIsExpanded(!isExpanded)}
    >
      {/* Collapsed view: title and time */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <ChevronRight
            className={`h-4 w-4 text-violet-500 transition-transform flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}
          />
          <BookOpen className="h-4 w-4 text-violet-500 flex-shrink-0" />
          <h4 className="font-medium text-sm truncate">{memory.title}</h4>
        </div>

        <div className="flex items-center gap-2 ml-2 flex-shrink-0">
          {/* Facts & Entities counts */}
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Lightbulb className="h-3 w-3" />
            <span>{memory.factsCount}</span>
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="h-3 w-3" />
            <span>{memory.entitiesCount}</span>
          </div>
          {timeAgo && (
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              <span>{timeAgo}</span>
            </div>
          )}
        </div>
      </div>

      {/* Expanded view: summary and source subjects */}
      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-border/50" onClick={(e) => e.stopPropagation()}>
          {/* Summary */}
          {memory.summary && (
            <p className="text-sm text-muted-foreground mb-3">{memory.summary}</p>
          )}

          {/* Source Subjects count */}
          {memory.sourceSubjects.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Link2 className="h-3 w-3" />
              <span>From {memory.sourceSubjects.length} source subject{memory.sourceSubjects.length !== 1 ? 's' : ''}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
