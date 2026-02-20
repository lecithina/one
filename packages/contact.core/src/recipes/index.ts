/**
 * contact.core recipes
 *
 * Base contact management uses one.models' unversioned communication endpoint types:
 * - Email
 * - PhoneNumber
 * - Address
 * - Website
 * - SocialMedia
 *
 * Verification, labels, and metadata are handled by other systems:
 * - Verification: trust.core (certificates, credentials)
 * - Labels: metadata layer
 * - Indexing: cube.core
 */

export const ALL_RECIPES: any[] = []

export const ContactCoreReverseMaps: [string, Set<string>][] = []
