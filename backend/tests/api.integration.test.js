'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const { InMemoryConversationStore } = require('../src/services/conversationStore');

function silentLogger() {
  return { error() {}, warn() {}, info() {}, debug() {} };
}

function startHttpServer(handler) {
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
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function createTestHarness(llmHandler, configOverrides = {}) {
  const recordedCalls = [];
  const llmServer = await startHttpServer(async (req, res, body) => {
    recordedCalls.push(body);
    const reply = await llmHandler(body, recordedCalls.length);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }],
      })
    );
  });

  const config = loadConfig({
    llm: {
      provider: 'openai',
      apiKey: 'integration-test-key',
      baseUrl: llmServer.url,
      model: 'test-model',
    },
    store: { type: 'memory' },
    maxSchemaRetries: 2,
    enableMockFailure: true,
    ...configOverrides,
  });

  const conversationStore = new InMemoryConversationStore();
  await conversationStore.connect();

  const { app } = createApp({
    config,
    logger: silentLogger(),
    conversationStore,
  });

  const apiServer = await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });

  return {
    baseUrl: apiServer.url,
    recordedCalls,
    close: async () => {
      await apiServer.close();
      await llmServer.close();
      await conversationStore.close();
    },
  };
}

test('GET /health returns exact 200 { status: "healthy" } contract', async () => {
  const harness = await createTestHarness(() => ({ status: 'clarification_needed', questions: ['Q1?'] }));
  try {
    const response = await fetch(`${harness.baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'healthy' });

    const ready = await fetch(`${harness.baseUrl}/health/ready`);
    assert.equal(ready.status, 200);
    const readyBody = await ready.json();
    assert.equal(readyBody.status, 'ready');
    assert.equal(readyBody.llm.configured, true);
  } finally {
    await harness.close();
  }
});

test('POST /api/form/generate supports single-turn creation and multi-turn refinement', async () => {
  const harness = await createTestHarness((body) => {
    const userText = body.messages[1].content;
    if (userText.includes('Also add a password field')) {
      assert.ok(userText.includes('CURRENT SCHEMA'));
      assert.ok(userText.includes('"email"'));
      return {
        status: 'ok',
        schema: {
          $schema: 'http://json-schema.org/draft-07/schema#',
          type: 'object',
          title: 'User Signup',
          properties: {
            email: { type: 'string', title: 'Email', format: 'email' },
            password: { type: 'string', title: 'Password', minLength: 8 },
          },
          required: ['email', 'password'],
        },
      };
    }

    return {
      status: 'ok',
      schema: {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        title: 'User Signup',
        properties: {
          email: { type: 'string', title: 'Email', format: 'email' },
        },
        required: ['email'],
      },
    };
  });

  try {
    const turn1 = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Create a form for user signup with an email field.' }),
    });
    assert.equal(turn1.status, 200);
    const body1 = await turn1.json();
    assert.ok(body1.formId);
    assert.ok(body1.conversationId);
    assert.equal(body1.version, 1);
    assert.equal(body1.previousSchema, null);
    assert.ok(body1.schema.properties.email);

    const turn2 = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Also add a password field.',
        conversationId: body1.conversationId,
      }),
    });
    assert.equal(turn2.status, 200);
    const body2 = await turn2.json();
    assert.equal(body2.conversationId, body1.conversationId);
    assert.equal(body2.version, 2);
    assert.ok(body2.schema.properties.email);
    assert.ok(body2.schema.properties.password);
    assert.ok(body2.previousSchema.properties.email);
    assert.equal(body2.previousSchema.properties.password, undefined);

    // Retrieve persisted conversation
    const fetched = await fetch(`${harness.baseUrl}/api/form/conversations/${body1.conversationId}`);
    assert.equal(fetched.status, 200);
    const convo = await fetched.json();
    assert.equal(convo.version, 2);
    assert.equal(convo.versions.length, 2);
  } finally {
    await harness.close();
  }
});

test('POST /api/form/generate returns clarification_needed for ambiguous prompts', async () => {
  const harness = await createTestHarness(() => ({
    status: 'clarification_needed',
    questions: [
      'Which booking details should be required (date, start/end time, room)?',
      'Do you need attendee capacity or equipment options?',
    ],
  }));

  try {
    const response = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Make a form for booking a meeting room' }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'clarification_needed');
    assert.ok(body.conversationId);
    assert.ok(Array.isArray(body.questions));
    assert.ok(body.questions.length >= 2);
    assert.equal(body.schema, undefined);
  } finally {
    await harness.close();
  }
});

test('POST /api/form/generate handles mock_llm_failure=1 (succeeds) and mock_llm_failure=3 (500)', async () => {
  const harness = await createTestHarness(() => ({
    status: 'ok',
    schema: {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      title: 'Retry Test',
      properties: {
        name: { type: 'string', title: 'Name' },
      },
    },
  }));

  try {
    const retryOk = await fetch(`${harness.baseUrl}/api/form/generate?mock_llm_failure=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Contact form with name' }),
    });
    assert.equal(retryOk.status, 200);
    const okBody = await retryOk.json();
    assert.equal(okBody.version, 1);
    // Ensure validation errors were passed into the LLM retry prompt
    assert.equal(harness.recordedCalls.length, 1);
    assert.ok(harness.recordedCalls[0].messages[1].content.includes('VALIDATION RETRY NOTICE'));

    const retryFail = await fetch(`${harness.baseUrl}/api/form/generate?mock_llm_failure=3`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Contact form with name' }),
    });
    assert.equal(retryFail.status, 500);
    const failBody = await retryFail.json();
    assert.equal(failBody.error, 'Failed to generate valid schema after multiple attempts.');
  } finally {
    await harness.close();
  }
});

test('POST /api/form/generate retries automatically when real LLM output fails AJV validation', async () => {
  const harness = await createTestHarness((body, callNumber) => {
    if (callNumber === 1) {
      return {
        status: 'ok',
        schema: {
          type: 'object',
          properties: {
            email: { type: 'string', format: 'email' },
          },
          required: ['nonExistentField'],
        },
      };
    }

    assert.ok(body.messages[1].content.includes('nonExistentField'));
    return {
      status: 'ok',
      schema: {
        type: 'object',
        properties: {
          email: { type: 'string', format: 'email' },
        },
        required: ['email'],
      },
    };
  });

  try {
    const response = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Simple email form' }),
    });
    assert.equal(response.status, 200);
    assert.equal(harness.recordedCalls.length, 2);
  } finally {
    await harness.close();
  }
});

test('POST /api/form/generate rejects invalid input payloads and unknown conversations return 404', async () => {
  const harness = await createTestHarness(() => ({ status: 'clarification_needed', questions: ['Q1?'] }));
  try {
    const badPrompt = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '   ' }),
    });
    assert.equal(badPrompt.status, 400);

    const badConvId = await fetch(`${harness.baseUrl}/api/form/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Valid prompt', conversationId: '../bad/id' }),
    });
    assert.equal(badConvId.status, 400);

    const missing = await fetch(`${harness.baseUrl}/api/form/conversations/nonexistent-id`);
    assert.equal(missing.status, 404);
  } finally {
    await harness.close();
  }
});

test('concurrent turns on the same conversationId are serialized with incrementing versions', async () => {
  const harness = await createTestHarness(async (body, callNumber) => {
    // Deliberately make call 1 slower than call 2 to confirm locking preserves ordering
    await new Promise((resolve) => setTimeout(resolve, callNumber === 1 ? 60 : 10));
    return {
      status: 'ok',
      schema: {
        type: 'object',
        properties: {
          [`field_${callNumber}`]: { type: 'string', title: `Field ${callNumber}` },
        },
      },
    };
  });

  try {
    const [r1, r2] = await Promise.all([
      fetch(`${harness.baseUrl}/api/form/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Turn 1', conversationId: 'shared-conv' }),
      }).then((r) => r.json()),
      fetch(`${harness.baseUrl}/api/form/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'Turn 2', conversationId: 'shared-conv' }),
      }).then((r) => r.json()),
    ]);

    const versions = [r1.version, r2.version].sort((a, b) => a - b);
    assert.deepEqual(versions, [1, 2]);
  } finally {
    await harness.close();
  }
});
