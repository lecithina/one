/**
 * ChatLayout.native - React Native implementation
 *
 * Native-friendly chat layout without web-only dependencies.
 * Displays a list of conversations/topics.
 */

import { useState, useMemo } from 'react'
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Platform,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Search, MessageSquare, Bot, ChevronRight } from 'lucide-react-native'
import { formatDistanceToNow } from 'date-fns'

export interface Topic {
  id: string
  name?: string
  title?: string
  displayName?: string
  originalName?: string
  lastMessage?: string
  lastMessageTime?: number | Date
  unreadCount?: number
  isAI?: boolean
  // Enrichment fields (aligned with lama.cube)
  isAITopic?: boolean
  modelName?: string
  isProcessing?: boolean
  participants?: Array<{
    id: string
    name?: string
    isAI?: boolean
    isLLM?: boolean
  }>
  enrichedParticipants?: Array<{
    id: string
    name?: string
    isLLM?: boolean
  }>
}

export interface ChatLayoutProps {
  topics?: Topic[]
  isLoading?: boolean
  selectedConversationId?: string
  onConversationChange?: (topicId: string | null) => void
  onCreateTopic?: () => void
}

export function ChatLayout({
  topics = [],
  isLoading = false,
  selectedConversationId,
  onConversationChange,
  onCreateTopic,
}: ChatLayoutProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const insets = useSafeAreaInsets()
  // Extra padding for large title header (approximately 96pt on iOS)
  const headerHeight = Platform.OS === 'ios' ? 96 : 56

  // Filter topics by search query
  const filteredTopics = useMemo(() => {
    if (!searchQuery.trim()) return topics
    const query = searchQuery.toLowerCase()
    return topics.filter(topic => {
      const name = topic.displayName || topic.originalName || topic.name || topic.title || ''
      return name.toLowerCase().includes(query)
    })
  }, [topics, searchQuery])

  const handleTopicPress = (topic: Topic) => {
    onConversationChange?.(topic.id)
  }

  const renderTopic = ({ item: topic }: { item: Topic }) => {
    const name = topic.displayName || topic.originalName || topic.name || topic.title || 'Untitled'
    const isSelected = selectedConversationId === topic.id
    // Check for AI topic using enrichment field or legacy field
    const hasAI = topic.isAITopic || topic.isAI || (Array.isArray(topic.participants) && topic.participants.some(p => p.isAI || p.isLLM))
    const isProcessing = topic.isProcessing ?? false

    // Get participants for avatar display (prefer enrichedParticipants)
    const displayParticipants = topic.enrichedParticipants || topic.participants || []
    const isGroupChat = displayParticipants.length > 2

    // Format time
    let timeStr = ''
    if (topic.lastMessageTime) {
      const time = typeof topic.lastMessageTime === 'number'
        ? new Date(topic.lastMessageTime)
        : topic.lastMessageTime
      timeStr = formatDistanceToNow(time, { addSuffix: true })
    }

    return (
      <TouchableOpacity
        className={`flex-row items-center p-4 border-b border-gray-100 dark:border-gray-700 ${
          isSelected ? 'bg-blue-50 dark:bg-blue-900/30' : 'bg-white dark:bg-gray-800'
        }`}
        onPress={() => handleTopicPress(topic)}
        activeOpacity={0.7}
      >
        {/* Icon - show spinner when processing */}
        <View className={`w-12 h-12 rounded-full items-center justify-center mr-3 ${
          hasAI ? 'bg-purple-100 dark:bg-purple-900' : 'bg-blue-100 dark:bg-blue-900'
        }`}>
          {hasAI ? (
            isProcessing ? (
              <ActivityIndicator size="small" color="#9333ea" />
            ) : (
              <Bot size={24} color="#9333ea" />
            )
          ) : (
            <MessageSquare size={24} color="#3b82f6" />
          )}
        </View>

        {/* Info */}
        <View className="flex-1">
          <View className="flex-row items-center justify-between">
            <View className="flex-1">
              <Text className="text-base font-medium text-black dark:text-white" numberOfLines={1}>
                {name}
              </Text>
              {/* Model name for AI topics */}
              {hasAI && topic.modelName && (
                <Text className="text-[10px] text-purple-500 dark:text-purple-400">
                  {topic.modelName}
                </Text>
              )}
            </View>
            {timeStr && (
              <Text className="text-xs text-gray-400 dark:text-gray-500 ml-2">
                {timeStr}
              </Text>
            )}
          </View>
          {topic.lastMessage && (
            <Text className="text-sm text-gray-500 dark:text-gray-400 mt-1" numberOfLines={1}>
              {topic.lastMessage}
            </Text>
          )}
        </View>

        {/* Participant avatars for group chats */}
        {isGroupChat && (
          <View className="flex-row ml-2">
            {displayParticipants.slice(0, 3).map((p, i) => (
              <View
                key={p.id}
                className={`w-5 h-5 rounded-full border border-white dark:border-gray-800 items-center justify-center ${
                  p.isLLM ? 'bg-purple-100 dark:bg-purple-900' : 'bg-blue-100 dark:bg-blue-900'
                }`}
                style={{ marginLeft: i > 0 ? -6 : 0 }}
              >
                <Text className="text-[8px] text-center font-medium text-gray-600 dark:text-gray-300">
                  {(p.name?.charAt(0) || '?').toUpperCase()}
                </Text>
              </View>
            ))}
            {displayParticipants.length > 3 && (
              <View
                className="w-5 h-5 rounded-full bg-gray-200 dark:bg-gray-600 border border-white dark:border-gray-800 items-center justify-center"
                style={{ marginLeft: -6 }}
              >
                <Text className="text-[8px] text-center font-medium text-gray-600 dark:text-gray-300">
                  +{displayParticipants.length - 3}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Unread badge */}
        {topic.unreadCount && topic.unreadCount > 0 && (
          <View className="ml-2 bg-blue-500 rounded-full px-2 py-1 min-w-[24px] items-center">
            <Text className="text-xs text-white font-medium">
              {topic.unreadCount > 99 ? '99+' : topic.unreadCount}
            </Text>
          </View>
        )}

        {/* Chevron disclosure indicator */}
        <ChevronRight size={20} color="#9ca3af" style={{ marginLeft: 8 }} />
      </TouchableOpacity>
    )
  }

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-gray-900">
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text className="mt-4 text-gray-500 dark:text-gray-400">Loading conversations...</Text>
      </View>
    )
  }

  return (
    <View className="flex-1 bg-gray-50 dark:bg-gray-900">
      {/* Topics List with integrated search */}
      {filteredTopics.length === 0 && !searchQuery ? (
        <View className="flex-1 items-center justify-center p-8" style={{ paddingTop: headerHeight }}>
          <MessageSquare size={48} color="#9ca3af" />
          <Text className="mt-4 text-gray-500 dark:text-gray-400 text-center">
            No conversations yet
          </Text>
          <Text className="mt-2 text-sm text-gray-400 dark:text-gray-500 text-center">
            Tap the + button to start a new chat
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredTopics}
          keyExtractor={(item) => item.id}
          renderItem={renderTopic}
          contentContainerStyle={{
            paddingTop: headerHeight,
            paddingBottom: 80 + insets.bottom, // Tab bar height + safe area
          }}
          contentInsetAdjustmentBehavior="never"
          ListHeaderComponent={
            <View className="px-4 py-3 bg-transparent">
              <View className="flex-row items-center bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-3">
                <Search size={20} color="#9ca3af" />
                <TextInput
                  className="flex-1 ml-3 text-base text-black dark:text-white"
                  placeholder="Search conversations..."
                  placeholderTextColor="#9ca3af"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={{ minHeight: 24 }}
                />
              </View>
            </View>
          }
          ListEmptyComponent={
            searchQuery ? (
              <View className="flex-1 items-center justify-center p-8">
                <Text className="text-gray-500 dark:text-gray-400 text-center">
                  No results for "{searchQuery}"
                </Text>
              </View>
            ) : null
          }
        />
      )}
    </View>
  )
}
