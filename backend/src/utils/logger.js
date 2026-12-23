'use strict';

const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

const REDACTED_KEYS = new Set([
  'apikey',
  'api_key',
  'llm_api_key',
  'authorization',
  'x-api-key',
  'x-goog-api-key',
  'password',
  'token',
  'secret',
]);

function sanitizeMeta(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(value.code ? { code: value.code } : {}),
    };
  }
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeMeta(item, seen));
  }

  const output = {};
  for (const [key, entry] of Object.entries(value)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      output[key] = '[REDACTED]';
    } else {
      output[key] = sanitizeMeta(entry, seen);
    }
  }
  return output;
}

function createLogger(level = 'info') {
  const threshold = LOG_LEVELS[String(level).toLowerCase()] ?? LOG_LEVELS.info;

  function emit(entryLevel, message, meta) {
    if (LOG_LEVELS[entryLevel] > threshold) return;

    const payload = {
      timestamp: new Date().toISOString(),
      level: entryLevel,
      message,
      ...(meta && Object.keys(meta).length > 0 ? { meta: sanitizeMeta(meta) } : {}),
    };

    const line = JSON.stringify(payload);
    if (entryLevel === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  return {
    error: (message, meta) => emit('error', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    info: (message, meta) => emit('info', message, meta),
    debug: (message, meta) => emit('debug', message, meta),
  };
}

module.exports = { createLogger, sanitizeMeta };
