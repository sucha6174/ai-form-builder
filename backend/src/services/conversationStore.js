'use strict';

const { createClient } = require('redis');

const KEY_PREFIX = 'conversation:';

class InMemoryConversationStore {
  constructor() {
    this.type = 'memory';
    this.records = new Map();
    this.connected = true;
  }

  async connect() {
    this.connected = true;
  }

  async close() {
    this.connected = false;
  }

  async isReady() {
    return this.connected;
  }

  async get(conversationId) {
    const raw = this.records.get(conversationId);
    if (!raw) return null;
    return JSON.parse(raw);
  }

  async set(conversation) {
    this.records.set(conversation.conversationId, JSON.stringify(conversation));
  }

  async delete(conversationId) {
    return this.records.delete(conversationId);
  }
}

class RedisConversationStore {
  constructor({ redisUrl, ttlSeconds = 604800, logger }) {
    this.type = 'redis';
    this.redisUrl = redisUrl;
    this.ttlSeconds = ttlSeconds;
    this.logger = logger;
    this.client = createClient({
      url: redisUrl,
      socket: {
        reconnectStrategy: (retries) => {
          if (retries > 10) return new Error('Max Redis reconnection attempts reached');
          return Math.min(retries * 200, 2000);
        },
      },
    });

    this.client.on('error', (err) => {
      this.logger.error('Redis client error', { error: err });
    });

    this.client.on('reconnecting', () => {
      this.logger.warn('Redis client reconnecting');
    });
  }

  async connect() {
    if (!this.client.isOpen) {
      await this.client.connect();
      this.logger.info('Connected to Redis conversation store');
    }
  }

  async close() {
    if (this.client.isOpen) {
      await this.client.quit();
      this.logger.info('Disconnected from Redis conversation store');
    }
  }

  async isReady() {
    if (!this.client.isOpen) return false;
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  _key(conversationId) {
    return `${KEY_PREFIX}${conversationId}`;
  }

  async get(conversationId) {
    const raw = await this.client.get(this._key(conversationId));
    if (!raw) return null;
    return JSON.parse(raw);
  }

  async set(conversation) {
    const payload = JSON.stringify(conversation);
    await this.client.set(this._key(conversation.conversationId), payload, {
      EX: this.ttlSeconds,
    });
  }

  async delete(conversationId) {
    const deleted = await this.client.del(this._key(conversationId));
    return deleted > 0;
  }
}

function createConversationStore(storeConfig, logger) {
  if (storeConfig.type === 'memory') {
    logger.warn('Using in-memory conversation store (data will not persist across restarts)');
    return new InMemoryConversationStore();
  }
  return new RedisConversationStore({
    redisUrl: storeConfig.redisUrl,
    ttlSeconds: storeConfig.ttlSeconds,
    logger,
  });
}

module.exports = {
  InMemoryConversationStore,
  RedisConversationStore,
  createConversationStore,
};
