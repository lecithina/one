/**
 * MCPMessageCard
 * Renders MCP-related messages (requests, responses, credentials) in a distinctive format
 */

import { useState } from 'react'
import { Card, CardContent } from '../ui/card'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import {
  Wrench,
  CheckCircle,
  XCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Key,
  Shield
} from 'lucide-react'

export type MCPMessageType = 'request' | 'response' | 'credential'

export interface MCPRequestData {
  type: 'request'
  toolName: string
  parameters: Record<string, unknown>
  targetPersonId: string
  timestamp: number
}

export interface MCPResponseData {
  type: 'response'
  toolName: string
  success: boolean
  content: string
  error?: string
  executionTime: number
  timestamp: number
}

export interface MCPCredentialData {
  type: 'credential'
  providerPersonId: string
  consumerPersonId: string
  allowedTools?: string[]
  issuedAt: number
  revokedAt?: number
}

export type MCPMessageData = MCPRequestData | MCPResponseData | MCPCredentialData

interface MCPMessageCardProps {
  data: MCPMessageData
  senderName?: string
  isOwn?: boolean
}

export function MCPMessageCard({ data, senderName, isOwn }: MCPMessageCardProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  if (data.type === 'request') {
    return <MCPRequestCard data={data} senderName={senderName} isOwn={isOwn} isExpanded={isExpanded} onToggle={() => setIsExpanded(!isExpanded)} />
  }

  if (data.type === 'response') {
    return <MCPResponseCard data={data} senderName={senderName} isOwn={isOwn} isExpanded={isExpanded} onToggle={() => setIsExpanded(!isExpanded)} />
  }

  if (data.type === 'credential') {
    return <MCPCredentialCard data={data} senderName={senderName} isOwn={isOwn} />
  }

  return null
}

function MCPRequestCard({
  data,
  senderName,
  isOwn,
  isExpanded,
  onToggle
}: {
  data: MCPRequestData
  senderName?: string
  isOwn?: boolean
  isExpanded: boolean
  onToggle: () => void
}) {
  return (
    <Card className={`border-l-4 border-l-blue-500 ${isOwn ? 'ml-8' : 'mr-8'}`}>
      <CardContent className="py-3 px-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-full bg-blue-100 dark:bg-blue-900/30">
            <Wrench className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-medium">MCP Tool Request</span>
              <Badge variant="outline" className="text-xs">
                {data.toolName}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {senderName || 'Someone'} requested tool execution
            </p>

            <Button
              variant="ghost"
              size="sm"
              className="mt-2 h-6 text-xs"
              onClick={onToggle}
            >
              {isExpanded ? (
                <>
                  <ChevronUp className="h-3 w-3 mr-1" />
                  Hide parameters
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3 mr-1" />
                  Show parameters
                </>
              )}
            </Button>

            {isExpanded && (
              <pre className="mt-2 p-2 bg-muted rounded-md text-xs overflow-x-auto">
                {JSON.stringify(data.parameters, null, 2)}
              </pre>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {new Date(data.timestamp).toLocaleTimeString()}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function MCPResponseCard({
  data,
  senderName: _senderName,
  isOwn,
  isExpanded,
  onToggle
}: {
  data: MCPResponseData
  senderName?: string
  isOwn?: boolean
  isExpanded: boolean
  onToggle: () => void
}) {
  const success = data.success

  return (
    <Card className={`border-l-4 ${success ? 'border-l-green-500' : 'border-l-red-500'} ${isOwn ? 'ml-8' : 'mr-8'}`}>
      <CardContent className="py-3 px-4">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-full ${success ? 'bg-green-100 dark:bg-green-900/30' : 'bg-red-100 dark:bg-red-900/30'}`}>
            {success ? (
              <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
            ) : (
              <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-medium">MCP Tool Result</span>
              <Badge
                variant={success ? 'default' : 'destructive'}
                className="text-xs"
              >
                {success ? 'Success' : 'Failed'}
              </Badge>
              {data.executionTime > 0 && (
                <span className="text-xs text-muted-foreground">
                  {data.executionTime}ms
                </span>
              )}
            </div>

            {data.error ? (
              <p className="text-xs text-red-600 dark:text-red-400">
                {data.error}
              </p>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-6 text-xs"
                  onClick={onToggle}
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="h-3 w-3 mr-1" />
                      Hide result
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3 w-3 mr-1" />
                      Show result
                    </>
                  )}
                </Button>

                {isExpanded && (
                  <pre className="mt-2 p-2 bg-muted rounded-md text-xs overflow-x-auto max-h-48">
                    {data.content}
                  </pre>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {new Date(data.timestamp).toLocaleTimeString()}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function MCPCredentialCard({
  data,
  senderName: _senderName,
  isOwn
}: {
  data: MCPCredentialData
  senderName?: string
  isOwn?: boolean
}) {
  const isRevoked = !!data.revokedAt

  return (
    <Card className={`border-l-4 ${isRevoked ? 'border-l-orange-500' : 'border-l-purple-500'} ${isOwn ? 'ml-8' : 'mr-8'}`}>
      <CardContent className="py-3 px-4">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-full ${isRevoked ? 'bg-orange-100 dark:bg-orange-900/30' : 'bg-purple-100 dark:bg-purple-900/30'}`}>
            {isRevoked ? (
              <Shield className="h-4 w-4 text-orange-600 dark:text-orange-400" />
            ) : (
              <Key className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-medium">
                {isRevoked ? 'MCP Credential Revoked' : 'MCP Credential Issued'}
              </span>
              <Badge
                variant={isRevoked ? 'secondary' : 'outline'}
                className="text-xs"
              >
                {isRevoked ? 'Revoked' : 'Active'}
              </Badge>
            </div>

            {data.allowedTools && data.allowedTools.length > 0 ? (
              <div className="flex flex-wrap gap-1 mt-2">
                {data.allowedTools.slice(0, 5).map(tool => (
                  <Badge key={tool} variant="secondary" className="text-xs">
                    {tool}
                  </Badge>
                ))}
                {data.allowedTools.length > 5 && (
                  <Badge variant="secondary" className="text-xs">
                    +{data.allowedTools.length - 5} more
                  </Badge>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground mt-1">
                All tools allowed
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            {new Date(isRevoked ? data.revokedAt! : data.issuedAt).toLocaleTimeString()}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default MCPMessageCard
