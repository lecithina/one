/**
 * SubjectDescription Recipe
 *
 * Groups Story objects for one Subject, optionally within a Topic.
 * Identity: (subject + topic) if topic present, otherwise subject only.
 *
 * Stories provide provenance: each Story.product points to any ONE object
 * (ChatMessage, Document, PDF, etc.). This is content-agnostic.
 *
 * - topic present: chat context (messages within a conversation)
 * - topic absent: document ingestion (content from outside chat)
 */
export const SubjectDescriptionRecipe = {
    $type$: 'Recipe',
    name: 'SubjectDescription',
    rule: [
        {
            itemprop: 'subject',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Subject']) },
            isId: true
        },
        {
            itemprop: 'topic',
            itemtype: { type: 'string' },  // Topic IdHash (optional - absent for document ingestion)
            isId: true,
            optional: true
        },
        {
            itemprop: 'stories',
            itemtype: {
                type: 'array',
                item: { type: 'referenceToId', allowedTypes: new Set(['Story']) }
            }
        }
    ]
};
