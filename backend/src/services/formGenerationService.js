'use strict';

const crypto = require('node:crypto');
const { SYSTEM_PROMPT, buildUserTurnPrompt } = require('../prompts/systemPrompt');
const { parseLlmEnvelope } = require('../utils/schemaValidator');
const {
  LlmConfigurationError,
  SchemaValidationExhaustedError,
} = require('../middleware/errorHandler');

function createFormGenerationService({ config, llmService, conversationStore, logger }) {
  const activeLocks = new Map();

  async function withConversationLock(lockKey, task) {
    const previous = activeLocks.get(lockKey) || Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    activeLocks.set(lockKey, current);

    try {
      await previous;
      return await task();
    } finally {
      release();
      if (activeLocks.get(lockKey) === current) {
        activeLocks.delete(lockKey);
      }
    }
  }

  function createEmptyConversation(conversationId) {
    const now = new Date().toISOString();
    return {
      conversationId,
      formId: conversationId,
      version: 0,
      currentSchema: null,
      history: [],
      versions: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  function trimList(list, maxLength) {
    if (!Array.isArray(list) || list.length <= maxLength) return list;
    return list.slice(list.length - maxLength);
  }

  async function generateForm({ prompt, conversationId, mockFailureCount = 0 }) {
    const resolvedId = conversationId || crypto.randomUUID();
    const effectiveMockFailures = config.enableMockFailure ? Math.max(0, Math.min(mockFailureCount, 10)) : 0;

    return withConversationLock(resolvedId, async () => {
      const existing = await conversationStore.get(resolvedId);
      const conversation = existing || createEmptyConversation(resolvedId);
      const previousSchema = conversation.currentSchema ? structuredClone(conversation.currentSchema) : null;
      const maxAttempts = config.maxSchemaRetries + 1;

      let validationErrors = [];
      let mockFailuresLeft = effectiveMockFailures;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const userPrompt = buildUserTurnPrompt({
          prompt,
          previousSchema,
          history: conversation.history,
          validationErrors,
        });

        let rawResponse;
        if (mockFailuresLeft > 0) {
          mockFailuresLeft -= 1;
          logger.warn('Injecting simulated invalid LLM schema for retry verification', {
            conversationId: resolvedId,
            attempt,
            maxAttempts,
          });
          // Passes through the exact same parser + AJV Draft 7 validator + retry loop
          rawResponse = {
            status: 'ok',
            schema: {
              type: 'invalid_type',
              properties: 'not_an_object',
            },
          };
        } else {
          try {
            rawResponse = await llmService.generateStructuredResponse({
              systemPrompt: SYSTEM_PROMPT,
              userPrompt,
              history: conversation.history,
            });
          } catch (error) {
            // Do not waste retries when the LLM API key is missing/unconfigured
            if (error instanceof LlmConfigurationError) {
              throw error;
            }
            logger.warn('LLM call failed during schema generation attempt', {
              conversationId: resolvedId,
              attempt,
              maxAttempts,
              error,
            });
            validationErrors = [error.message];
            if (attempt === maxAttempts) {
              throw error;
            }
            continue;
          }
        }

        const parsed = parseLlmEnvelope(rawResponse);

        if (parsed.kind === 'clarification') {
          const now = new Date().toISOString();
          conversation.history = trimList(
            [
              ...conversation.history,
              { role: 'user', content: prompt, timestamp: now },
              {
                role: 'assistant',
                content: `Clarification requested: ${parsed.questions.join(' | ')}`,
                timestamp: now,
              },
            ],
            config.maxHistoryMessages
          );
          conversation.updatedAt = now;
          await conversationStore.set(conversation);

          logger.info('Clarification requested by LLM', {
            conversationId: resolvedId,
            questionCount: parsed.questions.length,
            attempt,
          });

          return {
            status: 'clarification_needed',
            conversationId: resolvedId,
            questions: parsed.questions,
          };
        }

        if (parsed.kind === 'schema') {
          const now = new Date().toISOString();
          const nextVersion = (conversation.version || 0) + 1;

          conversation.version = nextVersion;
          conversation.currentSchema = parsed.schema;
          conversation.history = trimList(
            [
              ...conversation.history,
              { role: 'user', content: prompt, timestamp: now },
              {
                role: 'assistant',
                content: `Generated form schema version ${nextVersion} with fields: ${Object.keys(
                  parsed.schema.properties
                ).join(', ')}`,
                timestamp: now,
              },
            ],
            config.maxHistoryMessages
          );
          conversation.versions = trimList(
            [
              ...conversation.versions,
              {
                version: nextVersion,
                prompt,
                schema: parsed.schema,
                timestamp: now,
              },
            ],
            config.maxVersionsRetained
          );
          conversation.updatedAt = now;

          await conversationStore.set(conversation);

          logger.info('Form schema generated and validated', {
            conversationId: resolvedId,
            version: nextVersion,
            attempt,
            fieldCount: Object.keys(parsed.schema.properties).length,
          });

          return {
            formId: conversation.formId,
            conversationId: resolvedId,
            version: nextVersion,
            schema: parsed.schema,
            previousSchema,
          };
        }

        validationErrors = parsed.errors;
        logger.warn('Generated schema failed validation; retrying', {
          conversationId: resolvedId,
          attempt,
          maxAttempts,
          errors: validationErrors,
        });
      }

      throw new SchemaValidationExhaustedError(
        'Failed to generate valid schema after multiple attempts.'
      );
    });
  }

  async function getConversation(conversationId) {
    return conversationStore.get(conversationId);
  }

  async function deleteConversation(conversationId) {
    return conversationStore.delete(conversationId);
  }

  return {
    generateForm,
    getConversation,
    deleteConversation,
  };
}

module.exports = { createFormGenerationService };
