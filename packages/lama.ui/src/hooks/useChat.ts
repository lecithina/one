/**
 * useChat - Platform-agnostic hook for Subject-aware messaging
 *
 * This hook enables LLM contacts to develop identity through Subject interactions,
 * building memory patterns and recognizable signatures over time.
 *
 * Uses useBridge() for all platform-specific operations.
 */

import { useState, useEffect, useCallback } from 'react'
import { useBridge, type Message, type LAMABridge } from '@refinio/ui.core'

// Extended bridge type with optional subject methods
interface BridgeWithSubjects extends LAMABridge {
  getSubjectResonance?: (subject: string) => Promise<{ resonance: number; momentum: 'rising' | 'falling' | 'stable' }>
  attachSubject?: (subject: string, hash: string, userId: string, confidence: number, topicId: string) => Promise<void>
  getLLMIdentity?: (contactId: string) => Promise<LLMSubjectIdentity | null>
}

/**
 * Subject resonance information
 */
export interface SubjectResonance {
  subject: string
  resonance: number
  momentum: 'rising' | 'falling' | 'stable'
}

/**
 * Subject-enhanced message with identity context
 */
export interface SubjectMessage extends Message {
  subjects: string[]
  senderSignature?: string
  resonantSubjects?: SubjectResonance[]
}

/**
 * LLM identity through Subjects
 */
export interface LLMSubjectIdentity {
  contactId: string
  name: string
  topSubjects: Array<{ name: string; affinity: number }>
  uniqueSubjects: string[]
  signatureHash: string
  similarContacts: string[]
  messageCount: number
}

/**
 * Hook for Subject-aware chat functionality
 */
export function useChat(
  topicId: string,
  currentUserId: string,
  llmContactId?: string
) {
  const bridge = useBridge() as BridgeWithSubjects
  const [llmIdentity, setLlmIdentity] = useState<LLMSubjectIdentity | null>(null)
  const [suggestedSubjects, setSuggestedSubjects] = useState<Array<{ name: string; confidence: number }>>([])

  /**
   * Extract Subjects from message content (hashtag extraction)
   */
  const extractMessageSubjects = useCallback((content: string): string[] => {
    const hashtagRegex = /#([\w-]+)/g
    const matches: string[] = []
    let match
    while ((match = hashtagRegex.exec(content)) !== null) {
      matches.push(match[1].toLowerCase())
    }
    return [...new Set(matches)]
  }, [])

  /**
   * Get resonance for a subject
   */
  const getSubjectResonance = useCallback(async (subject: string): Promise<SubjectResonance> => {
    if (bridge.getSubjectResonance) {
      const result = await bridge.getSubjectResonance(subject)
      return { subject, ...result }
    }
    return { subject, resonance: 0.5, momentum: 'stable' }
  }, [bridge])

  /**
   * Attach a subject to content
   */
  const attachSubject = useCallback(async (
    subject: string,
    hash: string,
    confidence: number = 0.8
  ): Promise<void> => {
    if (bridge.attachSubject) {
      await bridge.attachSubject(subject, hash, currentUserId, confidence, topicId)
    }
  }, [bridge, currentUserId, topicId])

  /**
   * Build LLM context prompt with Subject awareness
   */
  const buildLLMContext = useCallback(async (
    recentMessages: SubjectMessage[],
    _llmId: string
  ): Promise<string> => {
    // Collect subjects from recent conversation
    const contextSubjects = new Set<string>()
    recentMessages.forEach(msg => {
      msg.subjects.forEach(s => contextSubjects.add(s))
    })

    // Get resonance for context subjects
    const resonances: SubjectResonance[] = []
    for (const subject of contextSubjects) {
      resonances.push(await getSubjectResonance(subject))
    }
    resonances.sort((a, b) => b.resonance - a.resonance)

    // Build context prompt
    let prompt = ''

    // Add identity context if available
    if (llmIdentity && llmIdentity.topSubjects.length > 0) {
      prompt += `Your established interests: ${llmIdentity.topSubjects.slice(0, 5).map(s => `#${s.name}`).join(', ')}\n`

      if (llmIdentity.uniqueSubjects.length > 0) {
        prompt += `Your unique perspectives on: ${llmIdentity.uniqueSubjects.slice(0, 3).map(s => `#${s}`).join(', ')}\n`
      }
    }

    // Add conversation context
    if (resonances.length > 0) {
      const rising = resonances.filter(r => r.momentum === 'rising')
      const stable = resonances.filter(r => r.momentum === 'stable')

      if (rising.length > 0) {
        prompt += `Trending topics: ${rising.slice(0, 3).map(r => `#${r.subject}`).join(', ')}\n`
      }

      if (stable.length > 0) {
        prompt += `Ongoing themes: ${stable.slice(0, 3).map(r => `#${r.subject}`).join(', ')}\n`
      }
    }

    // Add instruction for Subject-aware response
    prompt += '\nConsider using relevant hashtags (#) to mark important concepts in your response.'
    prompt += '\nYour Subject choices help establish your unique perspective and identity.'

    return prompt
  }, [llmIdentity, getSubjectResonance])

  /**
   * Update subject suggestions based on conversation context
   */
  const updateSubjectSuggestions = useCallback(async (messages: SubjectMessage[]) => {
    const recentSubjects = messages
      .slice(-10)
      .flatMap(m => m.subjects)

    const subjectCounts = new Map<string, number>()
    recentSubjects.forEach(s => {
      subjectCounts.set(s, (subjectCounts.get(s) || 0) + 1)
    })

    // Calculate suggestions based on resonance
    const suggestions: Array<{ name: string; confidence: number }> = []
    for (const [subject] of subjectCounts) {
      const resonance = await getSubjectResonance(subject)
      suggestions.push({
        name: subject,
        confidence: resonance.resonance
      })
    }

    suggestions.sort((a, b) => b.confidence - a.confidence)
    setSuggestedSubjects(suggestions.slice(0, 10))
  }, [getSubjectResonance])

  // Initialize LLM identity if present
  useEffect(() => {
    if (llmContactId && bridge.getLLMIdentity) {
      bridge.getLLMIdentity(llmContactId).then(identity => {
        if (identity) {
          setLlmIdentity(identity)
        }
      }).catch((err: unknown) => {
        console.warn('[useChat] Failed to load LLM identity:', err)
      })
    }
  }, [llmContactId, bridge])

  return {
    llmIdentity,
    suggestedSubjects,
    extractMessageSubjects,
    getSubjectResonance,
    attachSubject,
    buildLLMContext,
    updateSubjectSuggestions
  }
}
