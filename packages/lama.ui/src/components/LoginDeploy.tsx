/**
 * Login/Deploy Component
 * Enter credentials to either login to existing instance or deploy new one
 * Security through obscurity - credentials determine the instance
 */

import React, { useState, useEffect } from 'react'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card'
import { Alert, AlertDescription } from '../components/ui/alert'
import { Checkbox } from '../components/ui/checkbox'
import { Loader2, Server, ExternalLink, CheckCircle, Database } from 'lucide-react'
import {
  getLoginPrefillMode,
  getLastUsedUsername,
  setLastUsedUsername,
} from '../utils/loginPrefillStorage'

interface LoginDeployProps {
  onLogin: (username: string, password: string, options?: { restoreMemories?: boolean }) => Promise<void>
  /** Optional: Ollama connection test function */
  testOllamaConnection?: (baseUrl: string) => Promise<{ success: boolean }>
  /** Optional: Logo (URL string or React element) - platform-specific */
  logo?: React.ReactNode | string
  /** Show memory restore checkbox (default: false) */
  showMemoryRestoreOption?: boolean
  /** Callback when user wants to configure memory settings after login */
  onConfigureMemorySettings?: () => void
}

export function LoginDeploy({
  onLogin,
  testOllamaConnection,
  logo,
  showMemoryRestoreOption = false,
  onConfigureMemorySettings,
}: LoginDeployProps) {
  // Credential prefill based on stored mode
  const prefillMode = getLoginPrefillMode()
  const [username, setUsername] = useState(() => {
    if (prefillMode === 'demo') return 'demo'
    if (prefillMode === 'lastUsed') return getLastUsedUsername()
    return ''
  })
  const [password, setPassword] = useState(() => {
    if (prefillMode === 'demo') return 'demo'
    return ''
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Memory restore option
  const [restoreMemories, setRestoreMemories] = useState(false)

  // Ollama detection state
  // Initialize checkingOllama to true if testOllamaConnection is provided
  // This prevents flickering from empty -> loading -> detected states
  const [ollamaDetected, setOllamaDetected] = useState<boolean | null>(null)
  const [checkingOllama, setCheckingOllama] = useState(() => !!testOllamaConnection)
  const ollamaCheckDone = React.useRef(false)

  // Check for Ollama on mount only (guarded by ref to prevent double-check in StrictMode)
  useEffect(() => {
    if (ollamaCheckDone.current) return
    ollamaCheckDone.current = true

    const checkOllama = async () => {
      if (!testOllamaConnection) {
        setCheckingOllama(false)
        setOllamaDetected(null)
        return
      }

      try {
        const result = await testOllamaConnection('http://localhost:11434')
        setOllamaDetected(result.success)
      } catch (error) {
        console.log('[LoginDeploy] Ollama check failed:', error)
        setOllamaDetected(false)
      } finally {
        setCheckingOllama(false)
      }
    }

    checkOllama()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // Only run once on mount

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!username || !password) return

    setIsLoading(true)
    setError(null)

    try {
      // Use the provided login function
      console.log('[LoginDeploy] 📤 Calling onLogin with username:', username, 'restoreMemories:', restoreMemories)
      await onLogin(username, password, { restoreMemories })
      console.log('[LoginDeploy] Login successful')

      // Save username for 'lastUsed' mode
      setLastUsedUsername(username)

      // If user checked restore but we need to configure location first, redirect to settings
      if (restoreMemories && onConfigureMemorySettings) {
        onConfigureMemorySettings()
      }
    } catch (error: any) {
      console.error('[LoginDeploy] Login failed:', error)
      setError(error.message || 'Login failed')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-900 p-4">
      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-2xl space-y-6">
          {/* Login Card */}
          <Card className="border-0 shadow-2xl">
            <CardHeader className="pb-3">
              {logo && (
                <div className="mb-2">
                  {typeof logo === 'string' ? (
                    <img src={logo} alt="Logo" className="h-10 w-10 dark:invert" />
                  ) : (
                    logo
                  )}
                </div>
              )}
              <CardTitle className="text-2xl font-bold text-left bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent mb-2">LAMA</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">

              <div className="space-y-3">
                <Input
                  type="text"
                  name="username"
                  autoComplete="username"
                  placeholder="Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isLoading}
                  autoFocus
                  required
                />

                <Input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  required
                />
              </div>

              {/* Memory Restore Option */}
              {showMemoryRestoreOption && (
                <div className="flex items-center space-x-2 py-2">
                  <Checkbox
                    id="restore-memories"
                    checked={restoreMemories}
                    onCheckedChange={(checked) => setRestoreMemories(checked === true)}
                    disabled={isLoading}
                  />
                  <label
                    htmlFor="restore-memories"
                    className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer"
                  >
                    <Database className="h-4 w-4 text-gray-400" />
                    Restore memories after login
                  </label>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={isLoading || !username || !password}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Initializing...
                  </>
                ) : (
                  'Enter'
                )}
              </Button>

              <CardDescription className="text-xs text-center pt-2">
                Enter credentials to access or deploy
              </CardDescription>

                {error && (
                  <div className="mt-4 text-sm text-red-500 text-center">
                    {error}
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

        {/* Ollama Recommendation - Only show if NOT detected */}
        {ollamaDetected === false && (
          <Alert className="bg-green-950 border-green-800">
            <Server className="h-4 w-4 text-green-400" />
            <AlertDescription className="text-green-100">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium mb-1">Local AI with Ollama (Recommended)</p>
                  <p className="text-sm text-green-200">
                    For privacy-focused, offline AI processing. Your conversations stay on your device.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="whitespace-nowrap bg-green-900 border-green-700 text-green-100 hover:bg-green-800"
                  onClick={() => window.open('https://ollama.com/download', '_blank')}
                >
                  <ExternalLink className="h-3 w-3 mr-1" />
                  Download Ollama
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Ollama Detected - Show success message */}
        {ollamaDetected === true && !checkingOllama && (
          <Alert className="bg-green-950 border-green-800">
            <CheckCircle className="h-4 w-4 text-green-400" />
            <AlertDescription className="text-green-100">
              <p className="font-medium">Ollama Detected</p>
              <p className="text-sm text-green-200">
                Local AI is ready. You can configure models after logging in.
              </p>
            </AlertDescription>
          </Alert>
        )}

        {/* Checking Ollama - Show loading state */}
        {checkingOllama && ollamaDetected === null && (
          <Alert className="bg-gray-800 border-gray-700">
            <Loader2 className="h-4 w-4 text-gray-400 animate-spin" />
            <AlertDescription className="text-gray-300">
              <p className="text-sm">Checking for Ollama...</p>
            </AlertDescription>
          </Alert>
        )}
        </div>
      </div>

      {/* Footer Links - Fixed at bottom */}
      <div className="text-center text-xs text-gray-400 space-x-3 pb-4">
        <a
          href="https://refinio.net/impressum/"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-gray-300 underline"
        >
          Impressum
        </a>
        <span>·</span>
        <a
          href="https://refinio.net/datenschutz/"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-gray-300 underline"
        >
          Datenschutz
        </a>
      </div>
    </div>
  )
}
