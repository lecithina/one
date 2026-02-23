/**
 * PlansContext - Platform-agnostic Plan access for UI components
 *
 * This context provides access to all lama.core/chat.core/connection.core Plans
 * via a single React Context. Components use Plans directly (Plans ARE the facade).
 *
 * Each platform provides Plans via dependency injection:
 * - lama.browser: Model instance has all Plans
 * - lama.cube: IPC wrappers that match Plan interfaces
 * - lama.thin: Native bridge wrappers that match Plan interfaces
 */

import { createContext, useContext, type ReactNode } from 'react'
import type { LAMAPlans } from '../types/plans.js'

/**
 * Extended Plans context with platform-specific helpers
 *
 * Includes both the Plans facade and additional platform context
 * that UI components commonly need.
 */
export interface LAMAPlansContext extends LAMAPlans {
  /** Current user's person ID (for filtering participants, etc.) */
  ownerId?: string | null

  /** Check if a topic is currently loading/generating welcome message */
  isTopicLoading?: (topicId: string) => boolean
}

/**
 * React Context holding LAMA Plans and platform context
 */
const PlansContext = createContext<LAMAPlansContext | null>(null)

/**
 * PlansProvider - Provides Plans to all child components
 *
 * @param plans - LAMAPlans instance from platform (Model, IPC wrapper, etc.)
 * @param children - React children
 *
 * @example
 * // lama.browser
 * const model = useModel()
 * const plans: LAMAPlans = {
 *   ai: model.aiPlan,
 *   llmConfig: model.llmConfigPlan,
 *   chat: model.chatPlan,
 *   // ... etc
 * }
 * <PlansProvider plans={plans}>
 *   <App />
 * </PlansProvider>
 *
 * @example
 * // lama.cube (Electron)
 * const plans: LAMAPlans = {
 *   llmConfig: {
 *     getAllConfigs: () => window.electronAPI.invoke('llmConfig:getAll'),
 *     // ... wrap all methods
 *   },
 *   // ... etc
 * }
 * <PlansProvider plans={plans}>
 *   <App />
 * </PlansProvider>
 */
export function PlansProvider({ plans, children }: {
  plans: LAMAPlansContext
  children: ReactNode
}) {
  return (
    <PlansContext.Provider value={plans}>
      {children}
    </PlansContext.Provider>
  )
}

/**
 * usePlans - Access LAMA Plans from any component
 *
 * Returns all Plans as a single object. Components can destructure
 * only the Plans they need.
 *
 * @throws {Error} If used outside of PlansProvider
 *
 * @example
 * // Use single Plan
 * function LLMSettings() {
 *   const { llmConfig } = usePlans()
 *   const configs = await llmConfig.getAllConfigs()
 *   // ...
 * }
 *
 * @example
 * // Use multiple Plans
 * function ChatView() {
 *   const { chat, contacts, topicAnalysis } = usePlans()
 *   await chat.sendMessage(...)
 *   const contactList = await contacts.list()
 *   // ...
 * }
 *
 * @example
 * // Check for optional Plans (platform-specific)
 * function SettingsView() {
 *   const plans = usePlans()
 *   return (
 *     <>
 *       <LLMSettings llmConfig={plans.llmConfig} />
 *       {plans.storage && <StorageQuota storage={plans.storage} />}
 *       {plans.subscription && <SubscriptionSettings subscription={plans.subscription} />}
 *     </>
 *   )
 * }
 */
export function usePlans(): LAMAPlansContext {
  const plans = useContext(PlansContext)

  if (!plans) {
    // Return empty context — allows shared components (e.g. JournalView)
    // to work in apps that pass data via props without a PlansProvider.
    return {} as LAMAPlansContext
  }

  return plans
}

/**
 * usePlan - Access a single Plan by key (convenience helper)
 *
 * @param key - Plan key from LAMAPlans interface
 * @returns Single Plan instance
 *
 * @example
 * function LLMSettings() {
 *   const llmConfig = usePlan('llmConfig')
 *   const configs = await llmConfig.getAllConfigs()
 * }
 */
export function usePlan<K extends keyof LAMAPlansContext>(key: K): NonNullable<LAMAPlansContext[K]> {
  const plans = usePlans()
  const plan = plans[key]

  if (!plan) {
    throw new Error(
      `Plan '${String(key)}' is not available on this platform. ` +
      'This is likely a platform-specific Plan that is not provided.'
    )
  }

  return plan
}
