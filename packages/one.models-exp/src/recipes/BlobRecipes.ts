import type {BLOB, CLOB, Recipe} from '@refinio/one.core-exp/lib/recipes.js';
import type {SHA256Hash} from '@refinio/one.core-exp/lib/util/type-checks.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        BlobCollection: BlobCollection;
        BlobDescriptor: BlobDescriptor;
        ClobDescriptor: ClobDescriptor;
    }
}

export interface BlobCollection {
    $type$: 'BlobCollection';
    name: string;
    blobs: SHA256Hash<BlobDescriptor>[];
}

export interface BlobDescriptor {
    $type$: 'BlobDescriptor';
    data: SHA256Hash<BLOB>;
    lastModified: number;
    name: string;
    size: number;
    // https://developer.mozilla.org/en-US/docs/Web/HTTP/Basics_of_HTTP/MIME_types#Types
    type: string;
}

export interface ClobDescriptor {
    $type$: 'ClobDescriptor';
    data: SHA256Hash<CLOB>;
    lastModified: number;
    name: string;
    size: number;
    // https://developer.mozilla.org/en-US/docs/Web/HTTP/Basics_of_HTTP/MIME_types#Types
    type: string;
}

export const BlobCollectionRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'BlobCollection',
    rule: [
        {
            itemprop: 'name',
            itemtype: {type: 'string'}
        },
        {
            itemprop: 'blobs',
            itemtype: {
                type: 'array',
                item: {type: 'referenceToObj', allowedTypes: new Set(['BlobDescriptor'])}
            }
        }
    ]
};

export const BlobDescriptorRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'BlobDescriptor',
    rule: [
        {
            itemprop: 'data',
            itemtype: {type: 'referenceToBlob'}
        },
        {
            itemprop: 'lastModified',
            itemtype: {type: 'number'}
        },
        {
            itemprop: 'name',
            itemtype: {type: 'string'}
        },
        {
            // size in bytes
            itemprop: 'size',
            itemtype: {type: 'number'}
        },
        {
            // https://developer.mozilla.org/en-US/docs/Web/HTTP/Basics_of_HTTP/MIME_types#Types
            itemprop: 'type',
            itemtype: {type: 'string'}
        }
    ]
};

export const ClobDescriptorRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ClobDescriptor',
    rule: [
        {
            itemprop: 'data',
            itemtype: {type: 'referenceToClob'}
        },
        {
            itemprop: 'lastModified',
            itemtype: {type: 'number'}
        },
        {
            itemprop: 'name',
            itemtype: {type: 'string'}
        },
        {
            // size in bytes
            itemprop: 'size',
            itemtype: {type: 'number'}
        },
        {
            // https://developer.mozilla.org/en-US/docs/Web/HTTP/Basics_of_HTTP/MIME_types#Types
            itemprop: 'type',
            itemtype: {type: 'string'}
        }
    ]
};

const BlobRecipes: Recipe[] = [BlobCollectionRecipe, BlobDescriptorRecipe, ClobDescriptorRecipe];

export default BlobRecipes;
