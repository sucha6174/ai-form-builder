'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  InMemoryConversationStore,
  RedisConversationStore,
} = require('../src/services/conversationStore');

function silentLogger() {
  return { error() {}, warn() {}, info() {}, debug() {} };
}

test('InMemoryConversationStore performs isolated CRUD operations', async () => {
  const store = new InMemoryConversationStore();
  await store.connect();
  assert.equal(await store.isReady(), true);
  assert.equal(await store.get('missing'), null);

  const convo = {
    conversationId: 'conv-1',
    formId: 'conv-1',
    version: 1,
    currentSchema: { type: 'object', properties: { name: { type: 'string' } } },
    history: [{ role: 'user', content: 'hi' }],
  };
  await store.set(convo);

  const loaded = await store.get('conv-1');
  assert.deepEqual(loaded, convo);

  // Verify returned copy is isolated from stored value
  loaded.version = 99;
  const reloaded = await store.get('conv-1');
  assert.equal(reloaded.version, 1);

  assert.equal(await store.delete('conv-1'), true);
  assert.equal(await store.delete('conv-1'), false);
  assert.equal(await store.get('conv-1'), null);

  await store.close();
  assert.equal(await store.isReady(), false);
});

test(
  'RedisConversationStore persists data against a live Redis instance',
  { skip: !process.env.TEST_REDIS_URL },
  async () => {
    const store = new RedisConversationStore({
      redisUrl: process.env.TEST_REDIS_URL,
      ttlSeconds: 60,
      logger: silentLogger(),
    });
    const testId = `integration-test-${Date.now()}`;

    await store.connect();
    try {
      assert.equal(await store.isReady(), true);
      assert.equal(await store.get(testId), null);

      const record = {
        conversationId: testId,
        formId: testId,
        version: 2,
        currentSchema: { type: 'object', properties: { email: { type: 'string' } } },
        history: [],
      };
      await store.set(record);
      assert.deepEqual(await store.get(testId), record);

      assert.equal(await store.delete(testId), true);
      assert.equal(await store.get(testId), null);
    } finally {
      await store.close();
    }
  }
);
