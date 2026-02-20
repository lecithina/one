/**
 * ContactsView.native - React Native implementation
 *
 * Native-friendly version without Radix UI dependencies.
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native'
import { Search, UserPlus, MessageSquare, User, Bot } from 'lucide-react-native'

export interface Contact {
  id: string
  personId?: string
  name?: string
  displayName?: string
  email?: string
  avatarUrl?: string | null
  status?: 'owner' | 'connected' | 'connecting' | 'disconnected' | 'pending'
  trustLevel?: 'self' | 'direct' | 'indirect' | 'unknown'
  isAI?: boolean
  isConnected?: boolean
  lastSeen?: number
  color?: string
}

export interface ContactsViewProps {
  contacts?: Contact[]
  ownerContact?: Contact | null
  isLoading?: boolean
  onNavigateToChat?: (contactId: string, contactName: string) => void
  onAddContact?: () => void
  onBlockContact?: (contact: Contact) => void
  onEditOwnerProfile?: () => void
  onViewContactProfile?: (contact: Contact) => void
  contentPadding?: { top?: number; bottom?: number }
}

export function ContactsView({
  contacts = [],
  ownerContact,
  isLoading = false,
  onNavigateToChat,
  onAddContact,
  onBlockContact,
  onEditOwnerProfile,
  onViewContactProfile,
  contentPadding,
}: ContactsViewProps) {
  const [searchQuery, setSearchQuery] = useState('')

  // Filter contacts by search query
  const filteredContacts = useMemo(() => {
    if (!searchQuery.trim()) return contacts
    const query = searchQuery.toLowerCase()
    return contacts.filter(contact => {
      const name = contact.displayName || contact.name || ''
      const email = contact.email || ''
      return name.toLowerCase().includes(query) || email.toLowerCase().includes(query)
    })
  }, [contacts, searchQuery])

  // Separate owner from other contacts
  const { owner, otherContacts } = useMemo(() => {
    const owner = ownerContact || contacts.find(c => c.trustLevel === 'self' || c.status === 'owner')
    const others = filteredContacts.filter(c => c.id !== owner?.id)
    return { owner, otherContacts: others }
  }, [filteredContacts, ownerContact, contacts])

  const handleContactPress = (contact: Contact) => {
    if (contact.trustLevel === 'self' || contact.status === 'owner') {
      onEditOwnerProfile?.()
    } else {
      onViewContactProfile?.(contact)
    }
  }

  const handleMessagePress = (contact: Contact) => {
    const contactId = contact.personId || contact.id
    const contactName = contact.displayName || contact.name || 'Unknown'
    onNavigateToChat?.(contactId, contactName)
  }

  const renderContact = ({ item: contact }: { item: Contact }) => {
    const isOwner = contact.trustLevel === 'self' || contact.status === 'owner'
    const displayName = contact.displayName || contact.name || 'Unknown'
    const subtitle = isOwner
      ? 'You'
      : contact.isAI
        ? 'AI Assistant'
        : contact.email || (contact.isConnected ? 'Connected' : 'Not connected')

    return (
      <TouchableOpacity
        className="flex-row items-center p-4 bg-white dark:bg-gray-800 border-b border-gray-100 dark:border-gray-700"
        onPress={() => handleContactPress(contact)}
        activeOpacity={0.7}
      >
        {/* Avatar */}
        <View className={`w-12 h-12 rounded-full items-center justify-center mr-3 ${
          contact.isAI ? 'bg-purple-100 dark:bg-purple-900' : 'bg-blue-100 dark:bg-blue-900'
        }`}>
          {contact.isAI ? (
            <Bot size={24} color="#9333ea" />
          ) : (
            <User size={24} color="#3b82f6" />
          )}
        </View>

        {/* Info */}
        <View className="flex-1">
          <Text className="text-base font-medium text-black dark:text-white">
            {displayName}
          </Text>
          <Text className="text-sm text-gray-500 dark:text-gray-400">
            {subtitle}
          </Text>
        </View>

        {/* Actions */}
        {!isOwner && (
          <TouchableOpacity
            className="p-2 rounded-full bg-blue-50 dark:bg-blue-900"
            onPress={() => handleMessagePress(contact)}
          >
            <MessageSquare size={20} color="#3b82f6" />
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    )
  }

  // All hooks must be called before any early returns
  const ListHeader = useCallback(() => (
    <>
      {/* Search Bar */}
      <View className="p-4 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <View className="flex-row items-center bg-gray-100 dark:bg-gray-700 rounded-lg px-3 py-2">
          <Search size={18} color="#9ca3af" />
          <TextInput
            className="flex-1 ml-2 text-base text-black dark:text-white"
            placeholder="Search contacts..."
            placeholderTextColor="#9ca3af"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {/* Owner Section */}
      {owner && (
        <View className="mb-2">
          <Text className="px-4 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">
            Your Profile
          </Text>
          {renderContact({ item: owner })}
        </View>
      )}

      {/* Contacts Section Header */}
      <Text className="px-4 py-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase">
        Contacts ({otherContacts.length})
      </Text>
    </>
  ), [owner, otherContacts.length, searchQuery])

  const ListEmpty = useCallback(() => (
    <View className="flex-1 items-center justify-center p-8">
      <User size={48} color="#9ca3af" />
      <Text className="mt-4 text-gray-500 dark:text-gray-400 text-center">
        No contacts yet
      </Text>
      <Text className="mt-2 text-sm text-gray-400 dark:text-gray-500 text-center">
        Tap the + button to add contacts
      </Text>
    </View>
  ), [])

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-gray-900">
        <ActivityIndicator size="large" color="#3b82f6" />
        <Text className="mt-4 text-gray-500 dark:text-gray-400">Loading contacts...</Text>
      </View>
    )
  }

  return (
    <View className="flex-1 bg-gray-50 dark:bg-gray-900">
      <FlatList
        data={otherContacts}
        keyExtractor={(item) => item.id}
        renderItem={renderContact}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={ListEmpty}
        contentContainerStyle={{
          paddingTop: contentPadding?.top ?? 0,
          paddingBottom: contentPadding?.bottom ?? 20,
          flexGrow: 1,
        }}
      />
    </View>
  )
}
