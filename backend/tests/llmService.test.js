'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createLlmService, detectProvider, isConfiguredApiKey } = require('../src/services/llmService');
const { LlmConfigurationError, LlmProviderError } = require('../src/middleware/errorHandler');

function silentLogger() {
  return { error() {}, warn() {}, info() {}, debug() {} };
}

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      let rawBody = '';
      for await (const chunk of req) {
        rawBody += chunk;
      }
      const parsedBody = rawBody ? JSON.parse(rawBody) : null;
      await handler(req, res, parsedBody);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

test('detectProvider and isConfiguredApiKey handle all supported providers', () => {
  assert.equal(detectProvider({ provider: 'auto', apiKey: 'sk-ant-123' }), 'anthropic');
  assert.equal(detectProvider({ provider: 'auto', apiKey: 'AIzaSy123' }), 'gemini');
  assert.equal(detectProvider({ provider: 'auto', apiKey: 'sk-openai-123' }), 'openai');
  assert.equal(detectProvider({ provider: 'auto', baseUrl: 'https://example.com/v1' }), 'custom');
  assert.equal(detectProvider({ provider: 'gemini', apiKey: 'sk-anything' }), 'gemini');

  assert.equal(isConfiguredApiKey(''), false);
  assert.equal(isConfiguredApiKey('your_llm_api_key_here'), false);
  assert.equal(isConfiguredApiKey('real-key-value'), true);
});

test('createLlmService throws LlmConfigurationError when API key is missing or placeholder', async () => {
  const service = createLlmService({ provider: 'openai', apiKey: 'your_llm_api_key_here' }, silentLogger());
  assert.equal(service.isConfigured(), false);
  await assert.rejects(
    () => service.generateStructuredResponse({ systemPrompt: 'sys', userPrompt: 'usr' }),
    LlmConfigurationError
  );
});

test('createLlmService sends proper OpenAI-compatible HTTP request and parses response', async () => {
  let received = null;
  const mock = await startMockServer((req, res, body) => {
    received = { method: req.method, url: req.url, auth: req.headers.authorization, body };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                status: 'ok',
                schema: { type: 'object', properties: { name: { type: 'string' } } },
              }),
            },
          },
        ],
      })
    );
  });

  try {
    const service = createLlmService(
      { provider: 'openai', apiKey: 'test-openai-key', baseUrl: mock.url, model: 'test-model' },
      silentLogger()
    );
    const result = await service.generateStructuredResponse({
      systemPrompt: 'system-instructions',
      userPrompt: 'build a form',
    });

    assert.equal(received.method, 'POST');
    assert.equal(received.url, '/chat/completions');
    assert.equal(received.auth, 'Bearer test-openai-key');
    assert.equal(received.body.model, 'test-model');
    assert.deepEqual(received.body.response_format, { type: 'json_object' });
    assert.equal(received.body.messages[0].content, 'system-instructions');
    assert.ok(result.includes('"name"'));
  } finally {
    await mock.close();
  }
});

test('createLlmService sends proper Gemini HTTP request and parses response', async () => {
  let received = null;
  const mock = await startMockServer((req, res, body) => {
    received = { url: req.url, key: req.headers['x-goog-api-key'], body };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: '{"status":"clarification_needed","questions":["Q1?","Q2?"]}' }],
            },
          },
        ],
      })
    );
  });

  try {
    const service = createLlmService(
      { provider: 'gemini', apiKey: 'test-gemini-key', baseUrl: mock.url, model: 'gemini-test' },
      silentLogger()
    );
    const result = await service.generateStructuredResponse({
      systemPrompt: 'sys',
      userPrompt: 'vague request',
    });

    assert.equal(received.url, '/models/gemini-test:generateContent');
    assert.equal(received.key, 'test-gemini-key');
    assert.equal(received.body.generationConfig.responseMimeType, 'application/json');
    assert.ok(result.includes('clarification_needed'));
  } finally {
    await mock.close();
  }
});

test('createLlmService sends proper Anthropic tool-use HTTP request and parses structured input', async () => {
  let received = null;
  const mock = await startMockServer((req, res, body) => {
    received = { url: req.url, key: req.headers['x-api-key'], version: req.headers['anthropic-version'], body };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        content: [
          {
            type: 'tool_use',
            name: 'emit_form_response',
            input: {
              status: 'ok',
              schema: { type: 'object', properties: { email: { type: 'string', format: 'email' } } },
            },
          },
        ],
      })
    );
  });

  try {
    const service = createLlmService(
      { provider: 'anthropic', apiKey: 'test-anthropic-key', baseUrl: mock.url, model: 'claude-test' },
      silentLogger()
    );
    const result = await service.generateStructuredResponse({
      systemPrompt: 'sys',
      userPrompt: 'email form',
    });

    assert.equal(received.url, '/messages');
    assert.equal(received.key, 'test-anthropic-key');
    assert.equal(received.version, '2023-06-01');
    assert.equal(received.body.tool_choice.name, 'emit_form_response');
    assert.equal(result.status, 'ok');
  } finally {
    await mock.close();
  }
});

test('createLlmService raises LlmProviderError on upstream HTTP failures', async () => {
  const mock = await startMockServer((req, res) => {
    res.writeHead(429, { 'Content-Type': 'text/plain' });
    res.end('Rate limit exceeded');
  });

  try {
    const service = createLlmService(
      { provider: 'openai', apiKey: 'test-key', baseUrl: mock.url },
      silentLogger()
    );
    await assert.rejects(
      () => service.generateStructuredResponse({ systemPrompt: 'sys', userPrompt: 'usr' }),
      (error) => error instanceof LlmProviderError && error.statusCode === 429
    );
  } finally {
    await mock.close();
  }
});
