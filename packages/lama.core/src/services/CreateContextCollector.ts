/**
 * CreationContextCollector - Gathers environment context for AI creation
 *
 * Platform-agnostic interface. Platform implementations provide device name
 * from ONE.core instance, not from OS APIs.
 */

import type { CreationContext } from './AICreateService.js';

export interface CreationContextProvider {
  getDeviceName(): Promise<string>;
  getLocale(): string;
}

export class CreationContextCollector {
  constructor(private provider: CreationContextProvider) {}

  async collect(): Promise<CreationContext> {
    const device = await this.provider.getDeviceName();
    const locale = this.provider.getLocale();

    return {
      device,
      locale,
      time: new Date(),
      app: 'assistant'  // Generic name to avoid LLM echoing "Lama"
    };
  }
}
