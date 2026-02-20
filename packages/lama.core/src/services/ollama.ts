/**
 * Ollama Integration Service (Platform-Agnostic)
 * Handles communication with local Ollama instance
 * Works in both Node.js and browser environments using native fetch
 */

import { createMessageBus } from '@refinio/one.core-exp/lib/message-bus.js';
import type { LLMCapabilities } from '../models/ai/types.js';

const MessageBus = createMessageBus('Ollama');

// Use native fetch (Node.js 18+ and all browsers)
// No imports needed - fetch and AbortController are global

// Track active requests with AbortControllers
// Map: requestId -> { controller, topicId }
const activeRequests = new Map()

// Map topicId to requestIds for quick lookup
const topicToRequests = new Map()

// Generate unique request ID
let requestCounter = 0
function getRequestId(): any {
  return `ollama-${Date.now()}-${++requestCounter}`
}

/**
 * Cancel all active Ollama requests
 */
export function cancelAllOllamaRequests(): any {
  MessageBus.send('debug', `Cancelling ${activeRequests.size} active requests`)
  for (const [id, data] of activeRequests) {
    try {
      data.controller.abort()
      MessageBus.send('debug', `Cancelled request ${id}`)
    } catch (error) {
      MessageBus.send('error', `Error cancelling request ${id}:`, error)
    }
  }
  activeRequests.clear()
  topicToRequests.clear()
}

/**
 * Cancel streaming for a specific topic
 */
export function cancelStreamingForTopic(topicId: string): boolean {
  MessageBus.send('debug', `Cancelling streaming for topic: ${topicId}`)
  const requestIds = topicToRequests.get(topicId)

  if (!requestIds || requestIds.size === 0) {
    MessageBus.send('debug', `No active requests found for topic: ${topicId}`)
    return false
  }

  let cancelled = false
  for (const requestId of requestIds) {
    const data = activeRequests.get(requestId)
    if (data) {
      try {
        data.controller.abort()
        MessageBus.send('debug', `Cancelled request ${requestId} for topic ${topicId}`)
        activeRequests.delete(requestId)
        cancelled = true
      } catch (error) {
        MessageBus.send('error', `Error cancelling request ${requestId}:`, error)
      }
    }
  }

  topicToRequests.delete(topicId)
  return cancelled
}

/**
 * Check if Ollama is running
 */
async function isOllamaRunning(baseUrl: string = 'http://localhost:11434', authHeaders?: Record<string, string>): Promise<any> {
  try {
    const headers = authHeaders || {};
    const response: any = await fetch(`${baseUrl}/api/tags`, { headers })
    return response.ok
  } catch (error) {
    MessageBus.send('debug', `Service not running on ${baseUrl}`)
    return false
  }
}

/**
 * Preload a model into memory with keep_alive=-1
 * This prevents cold-start delays on first chat request
 */
async function preloadOllamaModel(
  modelName: string,
  baseUrl: string = 'http://localhost:11434',
  authHeaders?: Record<string, string>
): Promise<boolean> {
  console.log(`[Ollama] Preloading model: ${modelName} at ${baseUrl}`);
  try {
    const headers = {
      'Content-Type': 'application/json',
      ...(authHeaders || {})
    };

    // CRITICAL: stream: false to get a single JSON response.
    // Without this, the unconsumed streaming body leaks the connection
    // and blocks Ollama's single-concurrency slot for subsequent requests.
    const response = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelName,
        prompt: '',
        stream: false,
        keep_alive: -1
      })
    });

    // Consume response body to release the connection
    await response.text();

    if (response.ok) {
      console.log(`[Ollama] ✅ Model ${modelName} preloaded successfully`);
      return true;
    } else {
      console.error(`[Ollama] Failed to preload model: ${response.statusText}`);
      return false;
    }
  } catch (error) {
    console.error(`[Ollama] Error preloading model:`, error);
    return false;
  }
}

/**
 * Test if a specific Ollama model is available
 */
async function testOllamaModel(modelName: any, baseUrl: string = 'http://localhost:11434', authHeaders?: Record<string, string>): Promise<any> {
  try {
    const headers = {
      'Content-Type': 'application/json',
      ...(authHeaders || {})
    };

    const response: any = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: modelName,
        prompt: 'test',
        stream: false,
        options: {
          num_predict: 1
        }
      })
    })

    return response.ok
  } catch (error) {
    MessageBus.send('error', `Model ${modelName} test failed:`, error)
    return false
  }
}

/**
 * Chat with Ollama using the /api/chat endpoint
 *
 * @param options.format - Optional JSON schema for structured outputs (Ollama native)
 */
async function chatWithOllama(
  modelName: any,
  messages: any,
  options: any = {},
  baseUrl: string = 'http://localhost:11434',
  authHeaders?: Record<string, string>
): Promise<any> {
  console.log('[Ollama] chatWithOllama called:', { modelName, messageCount: messages?.length, baseUrl });
  console.log('[Ollama] Messages:', JSON.stringify(messages, null, 2).substring(0, 1000));

  const requestId = getRequestId()
  const controller = new AbortController()
  const topicId = options.topicId // Extract topicId from options if provided

  // Track this request with its controller and topicId
  activeRequests.set(requestId, { controller, topicId })

  // Track by topicId for quick cancellation
  if (topicId) {
    if (!topicToRequests.has(topicId)) {
      topicToRequests.set(topicId, new Set())
    }
    topicToRequests.get(topicId).add(requestId)
  }

  MessageBus.send('debug', `Starting request ${requestId} to ${baseUrl}${topicId ? ` (topic: ${topicId})` : ''}`)

  try {
    const t0 = Date.now()
    MessageBus.send('debug', `[${requestId}] T+0ms: Request started`)

    // Trust the caller (AIPromptBuilder) to provide properly formatted messages
    // No need to reorganize - messages are already in the correct order
    const formattedMessages = messages

    const startTime = Date.now()
    MessageBus.send('debug', `[${requestId}] T+${Date.now() - t0}ms: Using ${formattedMessages.length} messages from prompt builder`)

    // Prepare headers with auth if provided
    const headers = {
      'Content-Type': 'application/json',
      'Connection': 'keep-alive',
      ...(authHeaders || {})
    };

    // Disable streaming if: format specified OR stream explicitly false
    const useStreaming = options.stream !== false && !options.format;

    // Use the chat endpoint for proper conversation handling
    // Enable thinking for reasoning models. GPT-OSS uses "low"/"medium"/"high"
    // instead of true/false — "low" gives minimal thinking overhead.
    const isGptOss = modelName.toLowerCase().includes('gpt-oss');
    const thinkParam = isGptOss ? 'low' : (options as any).think ?? true;

    const requestBody: any = {
      model: modelName,
      messages: formattedMessages,
      stream: useStreaming,
      keep_alive: -1,  // Keep model loaded indefinitely (prevents 15-20s reload delays)
      think: thinkParam,
      options: {
        temperature: options.temperature || 0.7,
        num_predict: options.max_tokens || 4096,  // Increased default for longer responses
        top_k: 40,
        top_p: 0.95,
        ...(options.num_ctx ? { num_ctx: options.num_ctx } : {})
      }
    };

    // Add context for conversation continuation (KV cache reuse)
    if (options.context && Array.isArray(options.context)) {
      requestBody.context = options.context;
      MessageBus.send('debug', `[${requestId}] Reusing cached context (${options.context.length} tokens) - skipping reprocessing`);
    }

    // DEBUG: Log the actual num_predict value being sent
    MessageBus.send('debug', `[${requestId}] Request config: model=${modelName}, num_predict=${requestBody.options.num_predict}, max_tokens=${options.max_tokens}, messages=${formattedMessages.length}`);

    // Add tools for function calling (OpenAI-compatible format)
    if (options.tools && Array.isArray(options.tools) && options.tools.length > 0) {
      requestBody.tools = options.tools;
      MessageBus.send('debug', `TOOLS: Passing ${options.tools.length} tools to model`);
    }

    // Add format parameter for structured outputs (Ollama native)
    if (options.format) {
      requestBody.format = options.format;
      MessageBus.send('debug', 'STRUCTURED OUTPUT: Using JSON schema, stream disabled');
      MessageBus.send('debug', 'Format schema:', JSON.stringify(options.format, null, 2));
    }

    const requestBodyStr = JSON.stringify(requestBody);
    console.log('[Ollama] REQUEST BODY:', requestBodyStr.substring(0, 2000));

    const response: any = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: requestBodyStr
    })

    MessageBus.send('debug', `[${requestId}] T+${Date.now() - t0}ms: Response received (status: ${response.status})`)

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.statusText}`)
    }

    // Non-streaming response (for structured outputs)
    if (!useStreaming) {
      const json = await response.json()

      // Handle different response formats (reasoning models put output in message.thinking)
      let content = json.message?.content || json.message?.thinking || json.response || json.thinking || ''
      MessageBus.send('debug', `Non-streaming response: ${content.length} chars`)

      if (!content) {
        MessageBus.send('error', 'No content found! Response structure:', JSON.stringify(json, null, 2));
        throw new Error('Ollama generated no response - check response structure above')
      }
      return content
    }

    // Process streaming response using ReadableStream (web standard)
    let fullResponse = ''
    let fullThinking = '' // Separate accumulation for thinking (reasoning models)
    let toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [] // Native tool calls
    let contextArray: number[] | undefined = undefined // Ollama context for caching
    let promptEvalCount: number | undefined = undefined // Prompt tokens from final chunk
    let evalCount: number | undefined = undefined // Completion tokens from final chunk
    let firstChunkTime = null
    let buffer = ''

    const reader = response.body.getReader()
    const decoder = new TextDecoder()

    try {
      while (true) {
        const { done, value } = await reader.read()

        if (done) break

        if (!firstChunkTime) {
          firstChunkTime = Date.now()
          MessageBus.send('debug', `[${requestId}] T+${firstChunkTime - t0}ms: FIRST CHUNK RECEIVED (time to first token)`)
        }

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')

        // Keep the last incomplete line in the buffer
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (!line.trim()) continue

          try {
            const json = JSON.parse(line)

            // DEBUG: Log raw JSON structure for gpt-oss troubleshooting
            console.log(`[Ollama] 🔍 RAW CHUNK done=${json.done}: ${JSON.stringify(json).substring(0, 200)}`)

            // Extract context array for caching (if present)
            if (json.context && Array.isArray(json.context)) {
              contextArray = json.context
            }

            // Extract token counts from final chunk (done: true)
            if (json.prompt_eval_count !== undefined) {
              promptEvalCount = json.prompt_eval_count
            }
            if (json.eval_count !== undefined) {
              evalCount = json.eval_count
            }

            // Handle different response formats:
            // 1. Regular models: json.message.content
            // 2. Reasoning models: json.message.thinking (store separately, NEVER show)
            // 3. Alternative formats: json.response, json.message (if string), json.text
            let content = ''
            let thinking = ''

            // Extract content (what we show to user)
            if (json.message && typeof json.message === 'object' && json.message.content) {
              content = json.message.content
              console.log(`[Ollama] 📝 CONTENT EXTRACTED: "${content.substring(0, 50)}" (${content.length} chars)`)
            } else if (json.message && typeof json.message === 'string') {
              // Sometimes message is directly a string
              content = json.message
            } else if (json.response) {
              // Some models use 'response' field
              content = json.response
            } else if (json.text) {
              // Some models use 'text' field
              content = json.text
            }

            // Extract native tool_calls from models with function calling support
            // These go into toolCalls array for unified handling in llm-manager
            if (json.message?.tool_calls && Array.isArray(json.message.tool_calls)) {
              for (const tc of json.message.tool_calls) {
                if (tc.function?.name) {
                  // Remove "tool:" prefix if present
                  const toolName = tc.function.name.replace(/^tool:/, '');
                  let params: Record<string, unknown> = {};
                  try {
                    // Arguments might be a string or object
                    params = typeof tc.function.arguments === 'string'
                      ? JSON.parse(tc.function.arguments)
                      : tc.function.arguments || {};
                  } catch (e) {
                    console.log(`[Ollama] Failed to parse tool arguments:`, tc.function.arguments);
                  }
                  toolCalls.push({
                    id: tc.id || `call_${Date.now()}`,
                    name: toolName,
                    arguments: params
                  });
                  console.log(`[Ollama] 🔧 NATIVE TOOL CALL extracted: ${toolName}`);
                }
              }
            }

            // Extract thinking separately (reasoning models like gpt-oss, deepseek-r1)
            // CRITICAL: Never use thinking as content - it's internal reasoning
            if (json.message && json.message.thinking) {
              thinking = json.message.thinking
              console.log(`[Ollama] 🧠 THINKING EXTRACTED: "${thinking.substring(0, 30)}..." (${thinking.length} chars)`)
            } else if (json.thinking) {
              thinking = json.thinking
              MessageBus.send('debug', `[Ollama] Found thinking in json.thinking: ${thinking.length} chars`)
            }

            // Log all available fields for debugging reasoning models
            if (!thinking && json.message) {
              const msgKeys = typeof json.message === 'object' ? Object.keys(json.message) : ['(string)']
              MessageBus.send('debug', `[Ollama] json.message keys: ${msgKeys.join(', ')}`)
            }

            // Extract thinking from <think> or <thinking> tags in content (DeepSeek R1, gpt-oss style)
            if (content) {
              const thinkMatch = content.match(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g)
              if (thinkMatch) {
                for (const match of thinkMatch) {
                  const thinkContent = match.replace(/<\/?think(?:ing)?>/g, '')
                  thinking += thinkContent
                }
                // Remove thinking tags from visible content
                content = content.replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g, '').trim()
              }
            }

            // Accumulate content for display
            if (content) {
              fullResponse += content

              // Stream to callback if provided (ONLY stream content, not thinking)
              if ((options as any).onStream) {
                ;(options as any).onStream(content, false)
              }
            }

            // Accumulate thinking separately and stream it via separate callback
            if (thinking) {
              fullThinking += thinking

              // Stream thinking to separate callback if provided
              if ((options as any).onThinkingStream) {
                ;(options as any).onThinkingStream(thinking)
              }
            }

            // Handle Ollama tool call parse errors — when the model outputs text
            // alongside a native tool call, Ollama's parser fails and returns an error
            // chunk. Log it clearly so we know native tools aren't working for this model.
            if (json.error && typeof json.error === 'string' && json.error.includes('error parsing tool call')) {
              console.log(`[Ollama] ⚠️ Native tool call failed - Ollama parse error: ${json.error}`)
              MessageBus.send('alert', `[Ollama] Native tool call parsing failed for model. Consider disabling native tools for this model.`)
            } else if (!content && !thinking && !json.done && !json.error) {
              // Log details for debugging but don't crash
              // (Skip final completion messages with done: true)
              MessageBus.send('alert', 'No content/thinking extracted from JSON. Keys:', Object.keys(json))
            }
          } catch (e: any) {
            MessageBus.send('error', 'Error parsing JSON line:', e.message, 'Line:', line)
          }
        }
      }
    } finally {
      reader.releaseLock()
      console.log(`[Ollama] 🏁 STREAMING LOOP ENDED: fullResponse=${fullResponse.length} chars, fullThinking=${fullThinking.length} chars, toolCalls=${toolCalls.length}`)
    }

    // Process any remaining buffer
    if (buffer.trim()) {
      try {
        const json = JSON.parse(buffer)

        // Extract context from final chunk
        if (json.context && Array.isArray(json.context)) {
          contextArray = json.context
        }

        // Extract token counts from final chunk
        if (json.prompt_eval_count !== undefined) {
          promptEvalCount = json.prompt_eval_count
        }
        if (json.eval_count !== undefined) {
          evalCount = json.eval_count
        }

        let content = ''
        let thinking = ''

        // Extract content
        if (json.message && json.message.content) {
          content = json.message.content
        }

        // Extract native tool_calls from final chunk (Ollama sends tool calls in done:true chunk)
        if (json.message?.tool_calls && Array.isArray(json.message.tool_calls)) {
          for (const tc of json.message.tool_calls) {
            if (tc.function?.name) {
              const toolName = tc.function.name.replace(/^tool:/, '');
              let params: Record<string, unknown> = {};
              try {
                params = typeof tc.function.arguments === 'string'
                  ? JSON.parse(tc.function.arguments)
                  : tc.function.arguments || {};
              } catch (e) {
                console.log(`[Ollama] Failed to parse tool arguments in buffer:`, tc.function.arguments);
              }
              toolCalls.push({
                id: tc.id || `call_${Date.now()}`,
                name: toolName,
                arguments: params
              });
              console.log(`[Ollama] 🔧 NATIVE TOOL CALL extracted from buffer: ${toolName}`);
            }
          }
        }

        // Extract thinking separately (NEVER use as content)
        if (json.message && json.message.thinking) {
          thinking = json.message.thinking
        } else if (json.thinking) {
          thinking = json.thinking
        }

        // Extract thinking from <think> or <thinking> tags in content
        if (content) {
          const thinkMatch = content.match(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g)
          if (thinkMatch) {
            for (const match of thinkMatch) {
              const thinkContent = match.replace(/<\/?think(?:ing)?>/g, '')
              thinking += thinkContent
            }
            content = content.replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g, '').trim()
          }
        }

        // Accumulate content
        if (content) {
          fullResponse += content
          if ((options as any).onStream) {
            (options as any).onStream(content, false)
          }
        }

        // Accumulate thinking and stream it separately
        if (thinking) {
          fullThinking += thinking

          // Stream thinking to separate callback if provided
          if ((options as any).onThinkingStream) {
            (options as any).onThinkingStream(thinking)
          }
        }
      } catch (e: any) {
        MessageBus.send('error', 'Error parsing final JSON:', e.message)
      }
    }

    const responseTime = Date.now() - startTime
    MessageBus.send('debug', `Full response completed in ${responseTime}ms`)

    // Extract <think> tags from fullResponse AFTER streaming completes
    // This handles tags that span multiple chunks (e.g., <think> in chunk 1, </think> in chunk 2)
    if (fullResponse) {
      const thinkMatch = fullResponse.match(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g)
      if (thinkMatch) {
        MessageBus.send('debug', `[Ollama] Extracting ${thinkMatch.length} <think> blocks from fullResponse`)
        for (const match of thinkMatch) {
          const thinkContent = match.replace(/<\/?think(?:ing)?>/g, '')
          fullThinking += thinkContent
        }
        fullResponse = fullResponse.replace(/<think(?:ing)?>([\s\S]*?)<\/think(?:ing)?>/g, '').trim()
        MessageBus.send('debug', `[Ollama] After extraction: content=${fullResponse.length} chars, thinking=${fullThinking.length} chars`)
      }
    }

    // Check if we got EITHER response OR thinking
    const hasResponse = fullResponse && fullResponse !== '';
    const hasThinking = fullThinking && fullThinking !== '';

    if (!hasResponse && !hasThinking) {
      // Completely empty - this is an actual error
      throw new Error('Ollama generated no response - model may not support structured output or failed to generate')
    }

    if (hasResponse) {
      MessageBus.send('debug', `Response: ${fullResponse.length} chars`)
    }
    if (hasThinking) {
      MessageBus.send('debug', `Thinking captured: ${fullThinking.length} chars`)
    }

    // Clean up request tracking
    activeRequests.delete(requestId)
    if (topicId) {
      const requestSet = topicToRequests.get(topicId)
      if (requestSet) {
        requestSet.delete(requestId)
        if (requestSet.size === 0) {
          topicToRequests.delete(topicId)
        }
      }
    }
    MessageBus.send('debug', `Completed request ${requestId}`)
    MessageBus.send('debug', `[Ollama] Response stats - content: ${fullResponse?.length || 0} chars, thinking: ${fullThinking?.length || 0} chars`)

    // Log if we got thinking but no content - helps debug model behavior
    if (fullThinking && !fullResponse) {
      MessageBus.send('debug', `[Ollama] WARNING: Model produced thinking (${fullThinking.length} chars) but no content`);
    }

    // Return structured response with thinking, context, toolCalls, and token counts as metadata
    // If there's any metadata, return object; otherwise return string for backwards compat
    console.log(`[Ollama] 🔧 RETURNING: toolCalls.length=${toolCalls.length}, toolCalls=${JSON.stringify(toolCalls)}`)
    if (fullThinking || contextArray || evalCount !== undefined || toolCalls.length > 0) {
      return {
        content: fullResponse,
        thinking: fullThinking || undefined,
        context: contextArray,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        prompt_eval_count: promptEvalCount,
        eval_count: evalCount,
        _hasThinking: !!fullThinking,
        _hasContext: !!contextArray,
        _hasToolCalls: toolCalls.length > 0
      }
    }
    return fullResponse
  } catch (error) {
    MessageBus.send('error', `Chat error for request ${requestId}:`, error)
    
    // Clean up on error
    activeRequests.delete(requestId)
    if (topicId) {
      const requestSet = topicToRequests.get(topicId)
      if (requestSet) {
        requestSet.delete(requestId)
        if (requestSet.size === 0) {
          topicToRequests.delete(topicId)
        }
      }
    }

    // Handle abort
    if (error.name === 'AbortError') {
      MessageBus.send('debug', `Request ${requestId} was aborted`)
      throw new Error('Request was cancelled')
    }
    
    // Fallback response if Ollama is not available
    if ((error as Error).message.includes('ECONNREFUSED')) {
      return "I'm sorry, but I can't connect to the Ollama service. Please make sure Ollama is running on your system (http://localhost:11434). You can start it with 'ollama serve' in your terminal."
    }
    
    throw error
  }
}

/**
 * Generate completion with Ollama
 */
async function generateWithOllama(
  modelName: any,
  prompt: any,
  options: any = {},
  baseUrl: string = 'http://localhost:11434',
  authHeaders?: Record<string, string>
): Promise<any> {
  return chatWithOllama(modelName, [{ role: 'user', content: prompt }], options, baseUrl, authHeaders)
}

/**
 * Ollama model interfaces
 */
export interface OllamaModel {
  name: string
  size: number
  digest: string
  modified_at: string
  details?: {
    format: string
    family: string
    parameter_size: string
    quantization_level: string
  }
  capabilities?: string[]  // Fetched from /api/show endpoint
}

export interface OllamaModelInfo {
  id: string
  name: string
  displayName: string
  size: string
  sizeBytes: number
  description: string
  capabilities: string[]
  contextLength: number
  parameterSize: string
}

/**
 * Fetch model capabilities from Ollama's /api/show endpoint
 * Returns array like ['completion', 'tools', 'thinking', 'vision']
 *
 * @param modelName - The model name (e.g., 'llama3.2:latest')
 * @param baseUrl - Ollama server URL (default: http://localhost:11434)
 * @param authToken - Optional auth token for authenticated servers
 */
export async function fetchModelCapabilities(
  modelName: string,
  baseUrl: string = 'http://localhost:11434',
  authToken?: string
): Promise<string[]> {
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`
    }

    const response = await fetch(`${baseUrl}/api/show`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: modelName }),
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    if (!response.ok) {
      MessageBus.send('debug', `Failed to fetch capabilities for ${modelName}: ${response.status}`)
      return ['completion'] // Default fallback
    }

    const data = await response.json() as { capabilities?: string[] }
    const capabilities = data.capabilities || ['completion']

    MessageBus.send('debug', `Model ${modelName} capabilities: ${capabilities.join(', ')}`)
    return capabilities
  } catch (error: any) {
    if (error.name === 'AbortError') {
      MessageBus.send('debug', `Timeout fetching capabilities for ${modelName}`)
    } else {
      MessageBus.send('debug', `Error fetching capabilities for ${modelName}: ${error.message}`)
    }
    return ['completion'] // Default fallback
  }
}

/**
 * Convert Ollama capabilities array to LLMCapabilities object
 *
 * Ollama returns capabilities as string array: ['completion', 'tools', 'vision', 'thinking']
 * This function converts to the canonical LLMCapabilities format used throughout the codebase.
 *
 * @param capabilitiesArray - Array from Ollama /api/show (e.g., ['completion', 'tools'])
 * @param contextLength - Optional context window size (defaults to 4096)
 * @returns LLMCapabilities object
 */
export function mapOllamaCapabilities(
  capabilitiesArray: string[],
  contextLength?: number
): LLMCapabilities {
  return {
    contextWindow: contextLength || 4096,
    supportsCompletion: capabilitiesArray.includes('completion'),
    supportsTools: capabilitiesArray.includes('tools'),
    supportsVision: capabilitiesArray.includes('vision'),
    supportsThinking: capabilitiesArray.includes('thinking'),
    supportsStreaming: true, // Ollama always supports streaming
    supportsStructuredOutput: capabilitiesArray.includes('tools'), // Tools implies structured output
    supportsEmbeddings: capabilitiesArray.includes('embed') || capabilitiesArray.includes('embedding'),
    responseStyle: 'balanced'
  }
}

/**
 * Get list of locally available Ollama models with capabilities
 * Fetches model list from /api/tags, then capabilities for each from /api/show
 *
 * @param baseUrl - Ollama server URL (default: http://localhost:11434)
 * @param authToken - Optional auth token for authenticated servers
 */
export async function getLocalOllamaModels(
  baseUrl: string = 'http://localhost:11434',
  authToken?: string
): Promise<OllamaModel[]> {
  try {
    const headers: Record<string, string> = {}
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`
    }

    const response = await fetch(`${baseUrl}/api/tags`, { headers })
    if (!response.ok) {
      throw new Error(`Failed to fetch models: ${response.statusText}`)
    }

    const data = await response.json() as { models?: OllamaModel[] }
    const models = data.models || []

    // Fetch capabilities for each model in parallel
    const modelsWithCapabilities = await Promise.all(
      models.map(async (model) => {
        const capabilities = await fetchModelCapabilities(model.name, baseUrl, authToken)
        return {
          ...model,
          capabilities
        }
      })
    )

    return modelsWithCapabilities
  } catch (error) {
    MessageBus.send('error', 'Failed to fetch local models:', error)
    return []
  }
}

/**
 * Extract parameter size from model name
 */
function extractModelSize(name: string): string {
  const match = name.match(/(\d+\.?\d*)[bB]/);
  if (match) {
    const size = parseFloat(match[1])
    if (size < 1) {
      return `${Math.round(size * 1000)}M`
    }
    return `${size}B`
  }

  // Check for millions
  const mMatch = name.match(/(\d+)m/i);
  if (mMatch) {
    return `${mMatch[1]}M`
  }

  return 'Unknown'
}

/**
 * Parse raw Ollama model into structured model info
 */
export function parseOllamaModel(model: OllamaModel): OllamaModelInfo {
  const sizeGB = (model.size / 1e9).toFixed(1)

  // Use actual model name and details from Ollama
  const displayName = model.name
  const parameterSize = model.details?.parameter_size || extractModelSize(model.name) || 'Unknown'

  // Detect capabilities based on model name
  const capabilities = ['chat', 'completion']
  const nameLower = model.name.toLowerCase()
  if (nameLower.includes('code') || nameLower.includes('coder')) {
    capabilities.push('code', 'code-completion')
  }

  // Build description from model details
  const family = model.details?.family || ''
  const quantization = model.details?.quantization_level || ''

  let description = `${family} ${parameterSize}`.trim()
  if (quantization) {
    description += ` (${quantization})`
  }
  if (!description) {
    description = `Ollama model (${sizeGB}GB)`
  }

  // Estimate context length (default to 4096 for older models)
  let contextLength = 4096
  if (nameLower.includes('llama3')) {
    contextLength = 8192
  } else if (nameLower.includes('mistral')) {
    contextLength = 8192
  } else if (nameLower.includes('qwen')) {
    contextLength = 32768
  }

  return {
    id: model.name,
    name: model.name,
    displayName,
    size: `${sizeGB}GB`,
    sizeBytes: model.size,
    description,
    capabilities,
    contextLength,
    parameterSize
  }
}

/**
 * Generate embedding using Ollama's /api/embeddings endpoint
 *
 * @param modelName - Embedding model (e.g., 'nomic-embed-text')
 * @param text - Text to embed
 * @param baseUrl - Ollama base URL (default: http://localhost:11434)
 * @param authHeaders - Optional auth headers
 * @returns Embedding vector (number[])
 */
export async function embedWithOllama(
  modelName: string,
  text: string,
  baseUrl: string = 'http://localhost:11434',
  authHeaders?: Record<string, string>
): Promise<number[]> {
  console.log(`[Ollama] embedWithOllama called: model=${modelName}, url=${baseUrl}/api/embed`);
  try {
    const headers = {
      'Content-Type': 'application/json',
      ...(authHeaders || {})
    };

    // Use /api/embed endpoint
    console.log(`[Ollama] Sending embed request...`);
    const response = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: modelName,
        input: text  // 'input' not 'prompt' for /api/embed
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama embed API error: ${response.statusText} - ${errorText}`);
    }

    const json = await response.json() as { embeddings?: number[][] };

    // /api/embed returns { embeddings: [[...]] }
    if (!json.embeddings || json.embeddings.length === 0) {
      throw new Error('Ollama returned no embeddings');
    }

    return json.embeddings[0];
  } catch (error: any) {
    if (error.name === 'TimeoutError') {
      MessageBus.send('error', 'Embedding timeout - model may be loading');
    }
    MessageBus.send('error', 'Embedding error:', error);
    throw error;
  }
}

/**
 * Generate embeddings for multiple texts (batch)
 *
 * @param modelName - Embedding model (e.g., 'nomic-embed-text')
 * @param texts - Array of texts to embed
 * @param baseUrl - Ollama base URL
 * @param authHeaders - Optional auth headers
 * @returns Array of embedding vectors
 */
export async function embedBatchWithOllama(
  modelName: string,
  texts: string[],
  baseUrl: string = 'http://localhost:11434',
  authHeaders?: Record<string, string>
): Promise<number[][]> {
  try {
    const headers = {
      'Content-Type': 'application/json',
      ...(authHeaders || {})
    };

    // /api/embed supports batch via input array
    const response = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        model: modelName,
        input: texts
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama embed batch error: ${response.statusText} - ${errorText}`);
    }

    const json = await response.json() as { embeddings?: number[][] };

    if (!json.embeddings || json.embeddings.length !== texts.length) {
      throw new Error(`Ollama returned ${json.embeddings?.length ?? 0} embeddings, expected ${texts.length}`);
    }

    return json.embeddings;
  } catch (error: any) {
    if (error.name === 'TimeoutError') {
      MessageBus.send('error', 'Embedding batch timeout');
    }
    MessageBus.send('error', 'Embedding batch error:', error);
    throw error;
  }
}

export {
  isOllamaRunning,
  testOllamaModel,
  chatWithOllama,
  generateWithOllama,
  preloadOllamaModel
}