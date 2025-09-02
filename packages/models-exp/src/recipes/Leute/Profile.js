"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProfileReverseMapsForIdObjects = exports.ProfileReverseMaps = exports.ProfileRecipe = void 0;
const CommunicationEndpoints_js_1 = require("./CommunicationEndpoints.js");
const PersonDescriptions_js_1 = require("./PersonDescriptions.js");
// #### Recipes ####
exports.ProfileRecipe = {
    $type$: 'Recipe',
    name: 'Profile',
    rule: [
        {
            itemprop: 'profileId',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) },
            isId: true
        },
        {
            itemprop: 'owner',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) },
            isId: true
        },
        {
            itemprop: 'nickname',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'communicationEndpoint',
            itemtype: {
                type: 'bag',
                item: { type: 'referenceToObj', allowedTypes: CommunicationEndpoints_js_1.CommunicationEndpointTypeNameSet }
            }
        },
        {
            itemprop: 'personDescription',
            itemtype: {
                type: 'bag',
                item: { type: 'referenceToObj', allowedTypes: PersonDescriptions_js_1.PersonDescriptionTypeNameSet }
            }
        }
    ]
};
// #### Reverse maps ####
exports.ProfileReverseMaps = [
    ['Profile', new Set(['communicationEndpoint', 'personDescription'])]
];
exports.ProfileReverseMapsForIdObjects = [
    ['Profile', new Set(['owner', 'personId'])]
];
exports.default = [exports.ProfileRecipe];
//# sourceMappingURL=Profile.js.map