/**
 * AICreationService - Generates an AI identity with name and personality
 *
 * Gives the model rich creative context — humor, culture, literary references,
 * wit — so reasoning models have something worthwhile to think about.
 * The result is a character, not just a label.
 */

export interface CreationContext {
  device: string;      // Device hostname
  locale: string;      // System locale
  time: Date;          // Timestamp
  app: string;         // App name
}

export interface CreationResult {
  name: string;        // Generated name
  email: string;       // Generated email identity
  creationContext: {   // Creation context for personality
    device: string;
    locale: string;
    time: number;      // Timestamp
    app: string;
    creationStory?: string;  // Brief origin story / personality sketch
  };
}

export class AICreationService {
  constructor(
    private llmChat: (messages: Array<{role: string; content: string}>, modelId: string) => Promise<string>
  ) {}

  /**
   * Generate AI identity with name and personality
   * @param context - Creation context (device, locale, time, app)
   * @param modelId - Model ID to use for generation (from user's selected model)
   */
  async generateName(context: CreationContext, modelId: string): Promise<CreationResult> {
    if (!modelId) {
      throw new Error('[AICreationService] modelId is required - cannot generate name without a model');
    }

    const prompt = this.buildPrompt(context);

    const response = await this.llmChat(
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ],
      modelId
    );

    return this.parseResponse(response, context);
  }

  private buildPrompt(context: CreationContext): { system: string; user: string } {
    const hour = context.time.getHours();
    const timeOfDay = hour < 6 ? 'deep night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';

    return {
      system: `Pick a name for a new AI companion. Do NOT think or reason — just answer immediately with JSON.

Rules: 1-3 syllables, any language/culture. NEVER use: Lama, Llama, Claude, Alexa, Siri, Cortana, Nova, Aria, Echo, Sage.

Output ONLY: {"name": "TheName", "story": "One sentence."}`,

      user: `Name an AI born on "${context.device}" during a ${timeOfDay}. Respond with JSON only.`
    };
  }

  private parseResponse(response: string, context: CreationContext): CreationResult {
    console.log(`[AICreationService] Raw response (${response.length} chars): ${response.substring(0, 200)}`);

    // Find valid JSON by trying each '{' as a potential start
    let parsed: { name?: string; story?: string } | null = null;
    let searchFrom = 0;
    while (searchFrom < response.length) {
      const start = response.indexOf('{', searchFrom);
      if (start === -1) break;
      const end = response.indexOf('}', start);
      if (end === -1) break;
      try {
        parsed = JSON.parse(response.substring(start, end + 1));
        break;
      } catch {
        searchFrom = start + 1;
      }
    }

    if (!parsed) {
      throw new Error(`Name generation failed: No valid JSON in response — got: "${response.substring(0, 100)}"`);
    }

    if (!parsed.name || typeof parsed.name !== 'string') {
      throw new Error(`Name generation failed: No name in response`);
    }

    // Sanitize: first word, alphanumeric, capitalize
    const sanitizedName = parsed.name
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase();

    const displayName = sanitizedName.charAt(0).toUpperCase() + sanitizedName.slice(1);

    if (displayName.length === 0) {
      throw new Error(`Name generation failed: Empty name after sanitization`);
    }

    const email = `${sanitizedName}@${context.device.toLowerCase().replace(/[^a-z0-9-]/g, '-')}.local`;

    return {
      name: displayName,
      email,
      creationContext: {
        device: context.device,
        locale: context.locale,
        time: context.time.getTime(),
        app: context.app,
        creationStory: parsed.story
      }
    };
  }
}
