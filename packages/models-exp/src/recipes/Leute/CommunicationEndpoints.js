"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CommunicationEndpointReverseMaps = exports.PhoneNumberRecipe = exports.EmailRecipe = exports.OneInstanceEndpointRecipe = exports.CommunicationEndpointTypeNameSet = void 0;
exports.isEndpointOfType = isEndpointOfType;
exports.CommunicationEndpointTypeNameSet = new Set([
    'OneInstanceEndpoint',
    'Email',
    'PhoneNumber'
]);
/**
 * Checks if the endpoint is of a specific enpoint type.
 *
 * @param endpoint
 * @param type
 */
function isEndpointOfType(endpoint, type) {
    return endpoint.$type$ === type;
}
// #### Recipes ####
exports.OneInstanceEndpointRecipe = {
    $type$: 'Recipe',
    name: 'OneInstanceEndpoint',
    rule: [
        {
            itemprop: 'personId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'instanceId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Instance']) }
        },
        {
            itemprop: 'personKeys',
            itemtype: { type: 'referenceToObj', allowedTypes: new Set(['Keys']) }
        },
        {
            itemprop: 'instanceKeys',
            itemtype: { type: 'referenceToObj', allowedTypes: new Set(['Keys']) }
        },
        {
            itemprop: 'url',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};
exports.EmailRecipe = {
    $type$: 'Recipe',
    name: 'Email',
    rule: [
        {
            itemprop: 'email',
            itemtype: { type: 'string' }
        }
    ]
};
exports.PhoneNumberRecipe = {
    $type$: 'Recipe',
    name: 'PhoneNumber',
    rule: [
        {
            itemprop: 'number',
            itemtype: { type: 'string' }
        }
    ]
};
// #### Reverse maps ####
exports.CommunicationEndpointReverseMaps = [
    ['OneInstanceEndpoint', new Set(['*'])]
];
exports.default = [exports.OneInstanceEndpointRecipe, exports.EmailRecipe, exports.PhoneNumberRecipe];
//# sourceMappingURL=CommunicationEndpoints.js.map