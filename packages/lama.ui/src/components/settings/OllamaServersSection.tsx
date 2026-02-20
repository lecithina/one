/**
 * OllamaServersSection - Manage multiple Ollama servers
 *
 * Card-based UI for adding, editing, and removing Ollama servers.
 * Each server can be enabled/disabled and tested independently.
 */

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Switch } from '../ui/switch'
import { Alert, AlertDescription } from '../ui/alert'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select'
import {
  ChevronDown,
  ChevronRight,
  Server,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle,
  XCircle,
  Loader2,
  AlertTriangle
} from 'lucide-react'
import { usePlans } from '@refinio/ui.core'

interface OllamaServerConfig {
  id: string
  name: string
  baseUrl: string
  authType?: 'none' | 'bearer'
  enabled: boolean
}

interface ServerStatus {
  tested: boolean
  success?: boolean
  error?: string
  version?: string
}

export interface OllamaServersSectionProps {
  onServersChanged?: () => void
  onModelsDiscovered?: () => void
  defaultCollapsed?: boolean
}

interface ServerCardProps {
  server: OllamaServerConfig
  isExpanded: boolean
  status: ServerStatus
  onToggleExpand: () => void
  onUpdate: (updates: Partial<OllamaServerConfig> & { bearerToken?: string }) => Promise<void>
  onDelete: () => Promise<void>
  onToggleEnabled: (enabled: boolean) => Promise<void>
  onTestConnection: () => Promise<void>
  onDiscover: () => Promise<void>
  isTestingConnection: boolean
  isDiscovering: boolean
  isDeleting: boolean
}

function OllamaServerCard({
  server,
  isExpanded,
  status,
  onToggleExpand,
  onUpdate,
  onDelete,
  onToggleEnabled,
  onTestConnection,
  onDiscover,
  isTestingConnection,
  isDiscovering,
  isDeleting
}: ServerCardProps) {
  const [editedName, setEditedName] = useState(server.name)
  const [editedUrl, setEditedUrl] = useState(server.baseUrl)
  const [editedAuthType, setEditedAuthType] = useState<'none' | 'bearer'>(server.authType || 'none')
  const [bearerToken, setBearerToken] = useState('')
  const [hasChanges, setHasChanges] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    setEditedName(server.name)
    setEditedUrl(server.baseUrl)
    setEditedAuthType(server.authType || 'none')
    setBearerToken('')
    setHasChanges(false)
  }, [server])

  const checkChanges = (name: string, url: string, authType: 'none' | 'bearer', token: string) => {
    const changed = name !== server.name ||
      url !== server.baseUrl ||
      authType !== (server.authType || 'none') ||
      (authType === 'bearer' && token.length > 0)
    setHasChanges(changed)
  }

  const handleSave = async () => {
    setIsSaving(true)
    try {
      await onUpdate({
        name: editedName,
        baseUrl: editedUrl,
        authType: editedAuthType,
        bearerToken: editedAuthType === 'bearer' ? bearerToken : undefined
      })
      setBearerToken('')
      setHasChanges(false)
    } finally {
      setIsSaving(false)
    }
  }

  const getStatusBadge = () => {
    if (!status.tested) {
      return <Badge variant="outline" className="text-xs text-muted-foreground">Not tested</Badge>
    }
    if (status.success) {
      return (
        <Badge variant="outline" className="text-xs text-green-600">
          <CheckCircle className="h-3 w-3 mr-1" />
          Connected{status.version ? ` (${status.version})` : ''}
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="text-xs text-red-600">
        <XCircle className="h-3 w-3 mr-1" />
        Failed
      </Badge>
    )
  }

  return (
    <Card className="border">
      <CardContent className="p-4">
        {/* Collapsed header */}
        <div
          className="flex items-center justify-between cursor-pointer"
          onClick={onToggleExpand}
        >
          <div className="flex items-center space-x-3">
            <Server className="h-5 w-5 text-blue-500" />
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-medium">{server.name}</span>
                {getStatusBadge()}
              </div>
              <span className="text-xs text-muted-foreground">{server.baseUrl}</span>
            </div>
          </div>

          <div className="flex items-center space-x-2" onClick={e => e.stopPropagation()}>
            <Switch
              checked={server.enabled}
              onCheckedChange={onToggleEnabled}
              aria-label="Enable server"
            />
            {isExpanded ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </div>

        {/* Expanded content */}
        {isExpanded && (
          <div className="mt-4 space-y-4 pt-4 border-t" onClick={e => e.stopPropagation()}>
            {/* Name */}
            <div className="space-y-2">
              <Label htmlFor={`name-${server.id}`}>Name</Label>
              <Input
                id={`name-${server.id}`}
                value={editedName}
                onChange={e => {
                  setEditedName(e.target.value)
                  checkChanges(e.target.value, editedUrl, editedAuthType, bearerToken)
                }}
                placeholder="Server name"
              />
            </div>

            {/* URL */}
            <div className="space-y-2">
              <Label htmlFor={`url-${server.id}`}>URL</Label>
              <Input
                id={`url-${server.id}`}
                value={editedUrl}
                onChange={e => {
                  setEditedUrl(e.target.value)
                  checkChanges(editedName, e.target.value, editedAuthType, bearerToken)
                }}
                placeholder="http://localhost:11434"
              />
            </div>

            {/* Auth Type */}
            <div className="space-y-2">
              <Label>Authentication</Label>
              <Select
                value={editedAuthType}
                onValueChange={(value: 'none' | 'bearer') => {
                  setEditedAuthType(value)
                  checkChanges(editedName, editedUrl, value, bearerToken)
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="bearer">Bearer Token</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Bearer Token (conditional) */}
            {editedAuthType === 'bearer' && (
              <div className="space-y-2">
                <Label htmlFor={`token-${server.id}`}>Bearer Token</Label>
                <Input
                  id={`token-${server.id}`}
                  type="password"
                  value={bearerToken}
                  onChange={e => {
                    setBearerToken(e.target.value)
                    checkChanges(editedName, editedUrl, editedAuthType, e.target.value)
                  }}
                  placeholder="Enter token to update..."
                />
              </div>
            )}

            {/* Error display */}
            {status.tested && !status.success && status.error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{status.error}</AlertDescription>
              </Alert>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center space-x-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onTestConnection}
                  disabled={isTestingConnection || isDiscovering}
                >
                  {isTestingConnection ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-1" />
                  )}
                  Test
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onDiscover}
                  disabled={isTestingConnection || isDiscovering}
                >
                  {isDiscovering ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-1" />
                  )}
                  Discover
                </Button>
              </div>

              <div className="flex items-center space-x-2">
                {hasChanges && (
                  <Button
                    size="sm"
                    onClick={handleSave}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    ) : null}
                    Save
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={onDelete}
                  disabled={isDeleting}
                >
                  {isDeleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

interface AddServerCardProps {
  onAdd: (server: { name: string; baseUrl: string; authType: 'none' | 'bearer'; bearerToken?: string }) => Promise<void>
  onCancel: () => void
  isAdding: boolean
  existingUrls?: string[]
}

function AddServerCard({ onAdd, onCancel, isAdding, existingUrls }: AddServerCardProps) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('http://')
  const [authType, setAuthType] = useState<'none' | 'bearer'>('none')
  const [bearerToken, setBearerToken] = useState('')
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError('Name is required')
      return
    }

    // Proper URL validation
    const trimmedUrl = url.trim()
    try {
      new URL(trimmedUrl)
    } catch {
      setError('Invalid URL format')
      return
    }

    // Check for duplicate URLs
    if (existingUrls?.includes(trimmedUrl)) {
      setError('A server with this URL already exists')
      return
    }

    setError(null)
    await onAdd({
      name: name.trim(),
      baseUrl: trimmedUrl,
      authType,
      bearerToken: authType === 'bearer' ? bearerToken : undefined
    })
  }

  return (
    <Card className="border border-dashed border-primary/50">
      <CardContent className="p-4 space-y-4">
        <div className="flex items-center space-x-2">
          <Plus className="h-5 w-5 text-primary" />
          <span className="font-medium">New Server</span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-name">Name</Label>
          <Input
            id="new-name"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Home Server"
            autoFocus
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="new-url">URL</Label>
          <Input
            id="new-url"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="http://192.168.1.100:11434"
          />
        </div>

        <div className="space-y-2">
          <Label>Authentication</Label>
          <Select value={authType} onValueChange={(v: 'none' | 'bearer') => setAuthType(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="bearer">Bearer Token</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {authType === 'bearer' && (
          <div className="space-y-2">
            <Label htmlFor="new-token">Bearer Token</Label>
            <Input
              id="new-token"
              type="password"
              value={bearerToken}
              onChange={e => setBearerToken(e.target.value)}
              placeholder="Enter bearer token"
            />
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex justify-end space-x-2">
          <Button variant="outline" onClick={onCancel} disabled={isAdding}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isAdding}>
            {isAdding ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : null}
            Add Server
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function OllamaServersSection({
  onServersChanged,
  onModelsDiscovered,
  defaultCollapsed = false
}: OllamaServersSectionProps) {
  const { llmConfig } = usePlans()
  const [collapsed, setCollapsed] = useState(defaultCollapsed)
  const [servers, setServers] = useState<OllamaServerConfig[]>([])
  const [serverStatuses, setServerStatuses] = useState<Record<string, ServerStatus>>({})
  const [expandedServerId, setExpandedServerId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isDiscoveringAll, setIsDiscoveringAll] = useState(false)
  const [testingServerId, setTestingServerId] = useState<string | null>(null)
  const [discoveringServerId, setDiscoveringServerId] = useState<string | null>(null)
  const [deletingServerId, setDeletingServerId] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)

  const loadServers = async () => {
    if (!llmConfig) return
    try {
      const result = await (llmConfig as any).getOllamaServers?.()
      if (result?.success) {
        setServers(result.servers)
      }
    } catch (error) {
      console.error('[OllamaServersSection] Failed to load servers:', error)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (llmConfig) {
      loadServers()
    }
  }, [llmConfig])

  const handleAddServer = async (server: {
    name: string
    baseUrl: string
    authType: 'none' | 'bearer'
    bearerToken?: string
  }) => {
    if (!llmConfig) return
    setIsAdding(true)
    try {
      const result = await (llmConfig as any).addOllamaServer?.(server)
      if (result?.success) {
        await loadServers()
        setShowAddForm(false)
        onServersChanged?.()
      }
    } finally {
      setIsAdding(false)
    }
  }

  const handleUpdateServer = async (id: string, updates: Partial<OllamaServerConfig> & { bearerToken?: string }) => {
    if (!llmConfig) return
    try {
      const result = await (llmConfig as any).updateOllamaServer?.({ id, updates })
      if (!result?.success) {
        console.error('[OllamaServersSection] Update failed:', result?.error)
      }
      await loadServers()
      onServersChanged?.()
    } catch (error) {
      console.error('[OllamaServersSection] Update error:', error)
    }
  }

  const handleDeleteServer = async (id: string) => {
    if (!llmConfig) return
    setDeletingServerId(id)
    try {
      const result = await (llmConfig as any).removeOllamaServer?.({ id })
      if (!result?.success) {
        console.error('[OllamaServersSection] Delete failed:', result?.error)
      }
      await loadServers()
      onServersChanged?.()
    } catch (error) {
      console.error('[OllamaServersSection] Delete error:', error)
    } finally {
      setDeletingServerId(null)
    }
  }

  const handleToggleEnabled = async (id: string, enabled: boolean) => {
    if (!llmConfig) return
    try {
      const result = await (llmConfig as any).setOllamaServerEnabled?.({ id, enabled })
      if (!result?.success) {
        console.error('[OllamaServersSection] Toggle enabled failed:', result?.error)
      }
      await loadServers()
      onServersChanged?.()
    } catch (error) {
      console.error('[OllamaServersSection] Toggle enabled error:', error)
    }
  }

  const handleTestConnection = async (server: OllamaServerConfig) => {
    if (!llmConfig) return
    setTestingServerId(server.id)
    try {
      const result = await (llmConfig as any).testConnection?.({ server: server.baseUrl })
      setServerStatuses(prev => ({
        ...prev,
        [server.id]: {
          tested: true,
          success: result?.success,
          error: result?.error,
          version: result?.version
        }
      }))
    } finally {
      setTestingServerId(null)
    }
  }

  const handleDiscoverServer = async (server: OllamaServerConfig) => {
    if (!llmConfig) return
    setDiscoveringServerId(server.id)
    try {
      const result = await (llmConfig as any).discoverOllamaModels?.({ serverUrl: server.baseUrl })
      if (result?.success) {
        onModelsDiscovered?.()
      }
      setServerStatuses(prev => ({
        ...prev,
        [server.id]: {
          tested: true,
          success: result?.success,
          error: result?.error
        }
      }))
    } finally {
      setDiscoveringServerId(null)
    }
  }

  const handleDiscoverAll = async () => {
    if (!llmConfig) return
    setIsDiscoveringAll(true)
    try {
      const result = await (llmConfig as any).discoverAllOllamaModels?.()
      if (result?.success || result?.count > 0) {
        onModelsDiscovered?.()
      }
    } finally {
      setIsDiscoveringAll(false)
    }
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center space-x-2">
            <Server className="h-4 w-4" />
            <span>Ollama Servers</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() => setCollapsed(!collapsed)}
      >
        <CardTitle className="text-base flex items-center justify-between">
          <div className="flex items-center space-x-2">
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            <Server className="h-4 w-4" />
            <span>Ollama Servers</span>
            <Badge variant="outline" className="text-xs">
              {servers.filter(s => s.enabled).length}/{servers.length} enabled
            </Badge>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={e => {
              e.stopPropagation()
              handleDiscoverAll()
            }}
            disabled={isDiscoveringAll || discoveringServerId !== null}
          >
            {isDiscoveringAll ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-1" />
            )}
            Discover All
          </Button>
        </CardTitle>
      </CardHeader>

      {!collapsed && (
        <CardContent className="space-y-3 pt-0">
          <p className="text-xs text-muted-foreground">
            Configure Ollama servers to discover and use local AI models.
          </p>

          {/* Server list */}
          {servers.length === 0 && !showAddForm ? (
            <Alert>
              <Server className="h-4 w-4" />
              <AlertDescription>
                No Ollama servers configured. Add a server to discover local AI models.
              </AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-2">
              {servers.map(server => (
                <OllamaServerCard
                  key={server.id}
                  server={server}
                  isExpanded={expandedServerId === server.id}
                  status={serverStatuses[server.id] || { tested: false }}
                  onToggleExpand={() => setExpandedServerId(
                    expandedServerId === server.id ? null : server.id
                  )}
                  onUpdate={updates => handleUpdateServer(server.id, updates)}
                  onDelete={() => handleDeleteServer(server.id)}
                  onToggleEnabled={enabled => handleToggleEnabled(server.id, enabled)}
                  onTestConnection={() => handleTestConnection(server)}
                  onDiscover={() => handleDiscoverServer(server)}
                  isTestingConnection={testingServerId === server.id}
                  isDiscovering={discoveringServerId === server.id}
                  isDeleting={deletingServerId === server.id}
                />
              ))}
            </div>
          )}

          {/* Add server form */}
          {showAddForm ? (
            <AddServerCard
              onAdd={handleAddServer}
              onCancel={() => setShowAddForm(false)}
              isAdding={isAdding}
              existingUrls={servers.map(s => s.baseUrl)}
            />
          ) : (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setShowAddForm(true)}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Server
            </Button>
          )}
        </CardContent>
      )}
    </Card>
  )
}
