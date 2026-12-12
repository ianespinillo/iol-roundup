import Anthropic from '@anthropic-ai/sdk';
import { Logger, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AnthropicProvider } from './anthropic.provider.js';
import { DeepSeekProvider } from './deepseek.provider.js';
import { LLM, type LlmProvider } from './llm-provider.js';

export function createLlmProvider({ llm }: AppConfig): LlmProvider | null {
  if (!llm) return null;
  if (llm.provider === 'deepseek') {
    return new DeepSeekProvider({ apiKey: llm.apiKey, model: llm.model });
  }
  // Only the configured key: never a credential found on the machine.
  const client = new Anthropic({ apiKey: llm.apiKey, authToken: null });
  return new AnthropicProvider(client, llm.model);
}

@Module({
  providers: [
    {
      provide: LLM,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        new Logger('LlmModule').log(
          config.llm
            ? `Chat model ${config.llm.model}`
            : 'No LLM_API_KEY: the chat is off',
        );
        return createLlmProvider(config);
      },
    },
  ],
  exports: [LLM],
})
export class LlmModule {}
