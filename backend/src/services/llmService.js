'use strict';

const { LlmConfigurationError, LlmProviderError } = require('../middleware/errorHandler');

const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
  anthropic: 'claude-3-5-sonnet-20241022',
  custom: 'gpt-4o-mini',
};

const DEFAULT_BASE_URLS = {
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  anthropic: 'https://api.anthropic.com/v1',
};

const PLACEHOLDER_KEYS = new Set([
  '',
  'your_llm_api_key_here',
  'your_api_key_here',
  'replace_me',
  'changeme',
]);

function isConfiguredApiKey(apiKey) {
  if (typeof apiKey !== 'string') return false;
  return !PLACEHOLDER_KEYS.has(apiKey.trim().toLowerCase());
}

function detectProvider(llmConfig) {
  const explicit = (llmConfig.provider || 'auto').toLowerCase();
  if (['openai', 'gemini', 'anthropic', 'custom'].includes(explicit)) {
    return explicit;
  }

  if (llmConfig.baseUrl) {
    return 'custom';
  }

  const key = (llmConfig.apiKey || '').trim();
  if (key.startsWith('sk-ant-')) return 'anthropic';
  if (key.startsWith('AIza')) return 'gemini';
  return 'openai';
}

function normalizeBaseUrl(url, fallback) {
  return (url || fallback || '').replace(/\/+$/, '');
}

function createLlmService(llmConfig, logger, fetchImpl = globalThis.fetch) {
  const provider = detectProvider(llmConfig);
  const model = llmConfig.model || DEFAULT_MODELS[provider] || DEFAULT_MODELS.openai;
  const timeoutMs = llmConfig.timeoutMs || 30000;
  const temperature = llmConfig.temperature ?? 0.2;

  function ensureApiKey() {
    if (!isConfiguredApiKey(llmConfig.apiKey)) {
      throw new LlmConfigurationError(
        'LLM_API_KEY is not configured. Set a valid API key in backend/.env to generate forms.'
      );
    }
  }

  async function callOpenAiCompatible(systemPrompt, userPrompt) {
    const baseUrl = normalizeBaseUrl(llmConfig.baseUrl, DEFAULT_BASE_URLS.openai);
    const endpoint = `${baseUrl}/chat/completions`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${llmConfig.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const errorText = await safeReadText(response);
      throw new LlmProviderError(
        `LLM provider (${provider}) returned HTTP ${response.status}: ${errorText.slice(0, 240)}`,
        response.status === 429 ? 429 : 502
      );
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new LlmProviderError(`LLM provider (${provider}) returned an empty completion.`);
    }
    return content;
  }

  async function callGemini(systemPrompt, userPrompt) {
    const baseUrl = normalizeBaseUrl(llmConfig.baseUrl, DEFAULT_BASE_URLS.gemini);
    const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': llmConfig.apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const errorText = await safeReadText(response);
      throw new LlmProviderError(
        `LLM provider (gemini) returned HTTP ${response.status}: ${errorText.slice(0, 240)}`
      );
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string' || !text.trim()) {
      throw new LlmProviderError('LLM provider (gemini) returned an empty response.');
    }
    return text;
  }

  async function callAnthropic(systemPrompt, userPrompt) {
    const baseUrl = normalizeBaseUrl(llmConfig.baseUrl, DEFAULT_BASE_URLS.anthropic);
    const endpoint = `${baseUrl}/messages`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': llmConfig.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        temperature,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        tools: [
          {
            name: 'emit_form_response',
            description:
              'Emit either a valid JSON Schema Draft 7 form definition or clarification questions.',
            input_schema: {
              type: 'object',
              properties: {
                status: {
                  type: 'string',
                  enum: ['ok', 'clarification_needed'],
                },
                schema: { type: 'object' },
                questions: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['status'],
            },
          },
        ],
        tool_choice: { type: 'tool', name: 'emit_form_response' },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      const errorText = await safeReadText(response);
      throw new LlmProviderError(
        `LLM provider (anthropic) returned HTTP ${response.status}: ${errorText.slice(0, 240)}`
      );
    }

    const data = await response.json();
    const toolBlock = Array.isArray(data?.content)
      ? data.content.find((block) => block.type === 'tool_use' && block.name === 'emit_form_response')
      : null;

    if (toolBlock && toolBlock.input && typeof toolBlock.input === 'object') {
      return toolBlock.input;
    }

    const textBlock = Array.isArray(data?.content)
      ? data.content.find((block) => block.type === 'text')
      : null;

    if (textBlock?.text) {
      return textBlock.text;
    }

    throw new LlmProviderError('LLM provider (anthropic) returned an empty response.');
  }

  async function generateStructuredResponse({ systemPrompt, userPrompt }) {
    ensureApiKey();

    logger.debug('Dispatching request to LLM provider', { provider, model });

    try {
      if (provider === 'gemini') {
        return await callGemini(systemPrompt, userPrompt);
      }
      if (provider === 'anthropic') {
        return await callAnthropic(systemPrompt, userPrompt);
      }
      return await callOpenAiCompatible(systemPrompt, userPrompt);
    } catch (error) {
      if (error instanceof LlmConfigurationError || error instanceof LlmProviderError) {
        throw error;
      }
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        throw new LlmProviderError(`LLM provider (${provider}) request timed out after ${timeoutMs}ms.`, 504);
      }
      throw new LlmProviderError(`Failed to reach LLM provider (${provider}): ${error.message}`);
    }
  }

  return {
    provider,
    model,
    isConfigured: () => isConfiguredApiKey(llmConfig.apiKey),
    generateStructuredResponse,
  };
}

async function safeReadText(response) {
  try {
    return await response.text();
  } catch {
    return '';
  }
}

module.exports = {
  createLlmService,
  detectProvider,
  isConfiguredApiKey,
  DEFAULT_MODELS,
};
