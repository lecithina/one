/**
 * LoginDeploy.native - React Native implementation
 * Uses RN primitives with NativeWind (Tailwind) styling
 */

import React, { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native'
import { User, Lock } from 'lucide-react-native'

// Login prefill mode - native apps set this before rendering LoginDeploy.
// Default: 'demo' for backward compatibility.
let _nativePrefillMode: 'demo' | 'none' | 'lastUsed' = 'demo';
let _nativeLastUsername = '';

export function setNativeLoginPrefill(mode: 'demo' | 'none' | 'lastUsed', lastUsername?: string): void {
  _nativePrefillMode = mode;
  if (lastUsername !== undefined) _nativeLastUsername = lastUsername;
}

interface LoginDeployProps {
  onLogin: (username: string, password: string) => Promise<void>
  logo?: React.ReactNode
}

export function LoginDeploy({ onLogin, logo }: LoginDeployProps) {
  const [username, setUsername] = useState(() => {
    if (_nativePrefillMode === 'demo') return 'demo'
    if (_nativePrefillMode === 'lastUsed') return _nativeLastUsername
    return ''
  })
  const [password, setPassword] = useState(() => {
    if (_nativePrefillMode === 'demo') return 'demo'
    return ''
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async () => {
    if (!username || !password) return

    setIsLoading(true)
    setError(null)

    try {
      console.log('[LoginDeploy] Calling onLogin with username:', username)
      await onLogin(username, password)
      console.log('[LoginDeploy] Login successful')
      _nativeLastUsername = username
    } catch (err: any) {
      console.error('[LoginDeploy] Login failed:', err)
      setError(err.message || 'Login failed')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-gray-100 dark:bg-gray-900"
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-1 justify-center items-center p-6">
          <View className="w-full max-w-md">
            {/* Header */}
            <View className="items-center mb-8">
              {logo}
              <Text className="text-3xl font-bold text-gray-900 dark:text-white mt-4">LAMA</Text>
              <Text className="text-gray-500 dark:text-gray-400 mt-2">Local AI Messaging Assistant</Text>
            </View>

            {/* Login Card */}
            <View className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-xl">
              {/* Username Input */}
              <View className="mb-4">
                <View className="flex-row items-center bg-gray-100 dark:bg-gray-700 rounded-lg px-4 py-3">
                  <User size={20} color="#9ca3af" />
                  <TextInput
                    className="flex-1 ml-3 text-gray-900 dark:text-white text-base"
                    placeholder="Username"
                    placeholderTextColor="#6b7280"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="username"
                    editable={!isLoading}
                  />
                </View>
              </View>

              {/* Password Input */}
              <View className="mb-6">
                <View className="flex-row items-center bg-gray-100 dark:bg-gray-700 rounded-lg px-4 py-3">
                  <Lock size={20} color="#9ca3af" />
                  <TextInput
                    className="flex-1 ml-3 text-gray-900 dark:text-white text-base"
                    placeholder="Password"
                    placeholderTextColor="#6b7280"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="password"
                    editable={!isLoading}
                  />
                </View>
              </View>

              {/* Submit Button */}
              <TouchableOpacity
                className={`rounded-lg py-4 items-center ${
                  isLoading || !username || !password
                    ? 'bg-blue-400'
                    : 'bg-blue-500 active:bg-blue-600'
                }`}
                onPress={handleSubmit}
                disabled={isLoading || !username || !password}
                activeOpacity={0.8}
              >
                {isLoading ? (
                  <View className="flex-row items-center">
                    <ActivityIndicator size="small" color="#fff" />
                    <Text className="text-white font-semibold text-base ml-2">
                      Initializing...
                    </Text>
                  </View>
                ) : (
                  <Text className="text-white font-semibold text-base">Enter</Text>
                )}
              </TouchableOpacity>

              {/* Helper Text */}
              <Text className="text-gray-400 dark:text-gray-500 text-xs text-center mt-4">
                Enter credentials to access or deploy
              </Text>

              {/* Error Message */}
              {error && (
                <View className="mt-4 bg-red-100 dark:bg-red-900/50 rounded-lg p-3">
                  <Text className="text-red-600 dark:text-red-300 text-sm text-center">{error}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
