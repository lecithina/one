/**
 * ONE.core Recipe for Summary objects
 *
 * Summary is a snapshot of a Subject, optionally scoped to a Topic.
 * Identity: subject only (one Summary per Subject)
 *
 * When subject switch is detected, the Summary for the previous subject
 * is created/replaced, then flows into Memory as a new version.
 *
 * Design principles:
 * - Versioned with replacement semantics (same identity = overwrite)
 * - Identity is Subject only
 * - topic is optional: present for chat, absent for document ingestion
 * - prose content from analytics summaryUpdate
 */
export const SummaryRecipe = {
    $type$: 'Recipe',
    name: 'Summary',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^Summary$/ }
        },
        {
            itemprop: 'subject',
            itemtype: { type: 'string' },  // Subject IdHash being summarized
            isId: true
        },
        {
            itemprop: 'topic',
            itemtype: { type: 'string' },  // Topic IdHash (optional - absent for document ingestion)
            optional: true
        },
        {
            itemprop: 'prose',
            itemtype: { type: 'string' }   // LLM-generated summary text
        }
    ]
};