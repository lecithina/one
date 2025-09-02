"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrganisationNameRecipe = exports.EncryptionKeyRecipe = exports.SignKeyRecipe = exports.ProfileImageRecipe = exports.PersonImageRecipe = exports.PersonStatusRecipe = exports.PersonNameRecipe = exports.PersonDescriptionTypeNameSet = void 0;
exports.isDescriptionOfType = isDescriptionOfType;
exports.PersonDescriptionTypeNameSet = new Set([
    'PersonName',
    'ProfileImage',
    'PersonStatus',
    'PersonImage',
    'SignKey',
    'EncryptionKey',
    'OrganisationName'
]);
/**
 * Checks if the description is of a specific description type.
 *
 * @param description
 * @param type
 */
function isDescriptionOfType(description, type) {
    return description.$type$ === type;
}
// #### Recipes ####
exports.PersonNameRecipe = {
    $type$: 'Recipe',
    name: 'PersonName',
    rule: [
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        }
    ]
};
exports.PersonStatusRecipe = {
    $type$: 'Recipe',
    name: 'PersonStatus',
    rule: [
        {
            itemprop: 'value',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'location',
            itemtype: { type: 'string' }
        }
    ]
};
exports.PersonImageRecipe = {
    $type$: 'Recipe',
    name: 'PersonImage',
    rule: [
        {
            itemprop: 'image',
            itemtype: { type: 'referenceToBlob' }
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'location',
            itemtype: { type: 'string' }
        }
    ]
};
exports.ProfileImageRecipe = {
    $type$: 'Recipe',
    name: 'ProfileImage',
    rule: [
        {
            itemprop: 'image',
            itemtype: { type: 'referenceToBlob' }
        }
    ]
};
exports.SignKeyRecipe = {
    $type$: 'Recipe',
    name: 'SignKey',
    rule: [
        {
            itemprop: 'key',
            itemtype: { type: 'string', regexp: /^[A-Za-z0-9+/]{64}$/ }
        }
    ]
};
exports.EncryptionKeyRecipe = {
    $type$: 'Recipe',
    name: 'EncryptionKey',
    rule: [
        {
            itemprop: 'key',
            itemtype: { type: 'string', regexp: /^[A-Za-z0-9+/]{64}$/ }
        }
    ]
};
exports.OrganisationNameRecipe = {
    $type$: 'Recipe',
    name: 'OrganisationName',
    rule: [
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        }
    ]
};
exports.default = [
    exports.PersonNameRecipe,
    exports.ProfileImageRecipe,
    exports.PersonStatusRecipe,
    exports.PersonImageRecipe,
    exports.SignKeyRecipe,
    exports.EncryptionKeyRecipe,
    exports.OrganisationNameRecipe
];
//# sourceMappingURL=PersonDescriptions.js.map