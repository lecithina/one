/**
 * Browser-compatible Anthropic API client using fetch()
 * No Node.js SDK dependencies - pure HTTP implementation
 *
 * CORS Support: Anthropic enables CORS with 'anthropic-dangerous-direct-browser-access' header
 * See: https://simonwillison.net/2024/Aug/23/anthropic-dangerous-direct-browser-access/
 */

export interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AnthropicChatOptions {
  apiKey: string;
  model: string;
  messages: AnthropicMessage[];
  system?: string | Array<{
    type: 'text';
    text: string;
    cache_control?: { type: 'ephemeral' };
  }>;
  max_tokens?: number;
  temperature?: number;
  tools?: any[];
  onStream?: (chunk: string) => void;
  signal?: AbortSignal;
  proxyUrl?: string; // Optional proxy (not needed with CORS header)
}

/**
 * Chat with Anthropic API using fetch() - works in browser and Node.js
 */
export async function chatWithAnthropicHTTP(options: AnthropicChatOptions): Promise<string> {
  const {
    apiKey,
    model,
    messages,
    system,
    max_tokens = 4096,
    temperature = 0.7,
    tools,
    onStream,
    signal
  } = options;

  const requestBody: any = {
    model,
    max_tokens,
    temperature,
    messages: messages.map(m => ({ role: m.role, content: m.content }))
  };

  if (system) {
    requestBody.system = system;
  }

  if (tools && tools.length > 0) {
    requestBody.tools = tools;
  }

  // Streaming vs non-streaming
  if (onStream) {
    requestBody.stream = true;
  }

  // Use proxy if provided (for browser CORS), otherwise direct API call
  const apiUrl = options.proxyUrl
    ? `${options.proxyUrl}/https://api.anthropic.com/v1/messages`
    : 'https://api.anthropic.com/v1/messages';

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      'anthropic-dangerous-direct-browser-access': 'true' // Enable CORS support
    },
    body: JSON.stringify(requestBody),
    signal
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${errorText}`);
  }

  // Non-streaming response
  if (!onStream) {
    const data = await response.json();

    // Extract text content from content blocks
    if (data.content && Array.isArray(data.content)) {
      const textBlocks = data.content.filter((block: any) => block.type === 'text');
      return textBlocks.map((block: any) => block.text).join('');
    }

    throw new Error('Unexpected response format from Anthropic API');
  }

  // Streaming response
  if (!response.body) {
    throw new Error('Response body is null');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullResponse = '';

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');

      // Keep the last incomplete line in the buffer
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.trim() || !line.startsWith('data: ')) continue;

        const data = line.slice(6); // Remove 'data: ' prefix

        if (data === '[DONE]') continue;

        try {
          const event = JSON.parse(data);

          // Handle content_block_delta events
          if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
            const chunk = event.delta.text;
            fullResponse += chunk;
            onStream(chunk);
          }
        } catch (e) {
          // Ignore JSON parse errors for incomplete chunks
          console.warn('[AnthropicHTTP] Failed to parse event:', data.substring(0, 100));
        }
      }
    }

    // DEBUG: Trace final accumulated response
    console.log('[AnthropicHTTP] 🔍 TRACE streaming complete:', {
      fullResponseLength: fullResponse.length,
      fullResponsePreview: fullResponse.substring(0, 100),
      fullResponseIsEmpty: fullResponse === ''
    });

    return fullResponse;
  } finally {
    reader.releaseLock();
  }
}

/**
 * Test an Anthropic API key by listing models
 */
export async function testAnthropicApiKey(apiKey: string): Promise<boolean> {
  try {
    const response = await fetch('https://api.anthropic.com/v1/models', {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      }
    });

    return response.ok;
  } catch (error) {
    console.error('[AnthropicHTTP] API key test failed:', error);
    return false;
  }
}

export interface AnthropicModelInfo {
  id: string;
  display_name: string;
  type: string;
  created_at: string;
}

/**
 * List available models from Anthropic API (GET /v1/models)
 */
export async function listAnthropicModels(apiKey: string): Promise<AnthropicModelInfo[]> {
  const models: AnthropicModelInfo[] = [];
  let hasMore = true;
  let afterId: string | undefined;

  while (hasMore) {
    const url = new URL('https://api.anthropic.com/v1/models');
    url.searchParams.set('limit', '100');
    if (afterId) {
      url.searchParams.set('after_id', afterId);
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      }
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Anthropic models API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    if (data.data && Array.isArray(data.data)) {
      models.push(...data.data);
    }

    hasMore = data.has_more === true;
    if (hasMore && data.last_id) {
      afterId = data.last_id;
    } else {
      hasMore = false;
    }
  }

  return models;
}
