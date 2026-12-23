'use strict';

const dotenv = require('dotenv');

dotenv.config();

function parseBoolean(value, defaultValue) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return defaultValue;
}

function parsePositiveInt(value, defaultValue) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

function parseNonNegativeInt(value, defaultValue) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : defaultValue;
}

function parseFloatInRange(value, defaultValue, min, max) {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return defaultValue;
  }
  return parsed;
}

function loadConfig(overrides = {}) {
  const corsRaw = overrides.corsOrigin ?? process.env.CORS_ORIGIN ?? 'http://localhost:3000,http://localhost:5173';
  const corsOrigins = Array.isArray(corsRaw)
    ? corsRaw
    : String(corsRaw)
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

  return {
    port: parsePositiveInt(overrides.port ?? process.env.API_PORT ?? process.env.PORT, 8080),
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',
    logLevel: overrides.logLevel ?? process.env.LOG_LEVEL ?? 'info',
    corsOrigins,

    llm: {
      provider: (overrides.llm?.provider ?? process.env.LLM_PROVIDER ?? 'auto').trim().toLowerCase(),
      apiKey: (overrides.llm?.apiKey ?? process.env.LLM_API_KEY ?? '').trim(),
      model: (overrides.llm?.model ?? process.env.LLM_MODEL ?? '').trim(),
      baseUrl: (overrides.llm?.baseUrl ?? process.env.LLM_BASE_URL ?? '').trim(),
      timeoutMs: parsePositiveInt(overrides.llm?.timeoutMs ?? process.env.LLM_TIMEOUT_MS, 30000),
      temperature: parseFloatInRange(overrides.llm?.temperature ?? process.env.LLM_TEMPERATURE, 0.2, 0, 1),
    },

    store: {
      type: (overrides.store?.type ?? process.env.STORE_TYPE ?? 'redis').trim().toLowerCase(),
      redisUrl: (overrides.store?.redisUrl ?? process.env.REDIS_URL ?? 'redis://localhost:6379').trim(),
      ttlSeconds: parsePositiveInt(overrides.store?.ttlSeconds ?? process.env.CONVERSATION_TTL_SECONDS, 604800),
    },

    maxSchemaRetries: parseNonNegativeInt(overrides.maxSchemaRetries ?? process.env.MAX_SCHEMA_RETRIES, 2),
    enableMockFailure:
      overrides.enableMockFailure !== undefined
        ? Boolean(overrides.enableMockFailure)
        : parseBoolean(process.env.ENABLE_MOCK_FAILURE, true),
    maxPromptLength: 4000,
    maxHistoryMessages: 20,
    maxVersionsRetained: 25,
  };
}

module.exports = { loadConfig };
