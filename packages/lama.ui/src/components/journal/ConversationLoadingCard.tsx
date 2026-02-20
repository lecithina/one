import { Loader2, FileText } from 'lucide-react'

export interface ExtractionProgress {
  stage: 'reading' | 'extracting' | 'analyzing' | 'summarizing' | 'complete' | 'error'
  progress: number // 0-100
  message: string
  error?: string
}

export interface ConversationLoadingCardProps {
  progress: ExtractionProgress
  documentName: string
}

export function ConversationLoadingCard({ progress, documentName }: ConversationLoadingCardProps) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-lg border border-border/50 bg-card/50 opacity-80">
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
        <FileText className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span className="text-sm font-medium text-foreground truncate">
            {documentName}
          </span>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {progress.message}
        </p>
        <div className="h-1 bg-primary/20 rounded-full mt-2 overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300 ease-out"
            style={{ width: `${progress.progress}%` }}
          />
        </div>
      </div>
    </div>
  )
}
