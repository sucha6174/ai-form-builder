'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SYSTEM_PROMPT, buildUserTurnPrompt } = require('../src/prompts/systemPrompt');

test('SYSTEM_PROMPT covers Draft 7 output contract, ambiguity, x-show-when, and injection defense', () => {
  assert.ok(SYSTEM_PROMPT.includes('http://json-schema.org/draft-07/schema#'));
  assert.ok(SYSTEM_PROMPT.includes('clarification_needed'));
  assert.ok(SYSTEM_PROMPT.includes('x-show-when'));
  assert.ok(SYSTEM_PROMPT.includes('sendNewsletter'));
  assert.ok(SYSTEM_PROMPT.includes('emailFrequency'));
  assert.ok(SYSTEM_PROMPT.includes('untrusted form-specification data'));
});

test('buildUserTurnPrompt includes previous schema, history, delimited user request, and retry errors', () => {
  const prompt = buildUserTurnPrompt({
    prompt: 'Also add a password field.',
    previousSchema: {
      type: 'object',
      properties: { email: { type: 'string', format: 'email' } },
    },
    history: [
      { role: 'user', content: 'Create signup form with email' },
      { role: 'assistant', content: 'Generated form schema version 1 with fields: email' },
    ],
    validationErrors: ['Root schema "type" must be "object"'],
  });

  assert.ok(prompt.includes('CURRENT SCHEMA'));
  assert.ok(prompt.includes('"email"'));
  assert.ok(prompt.includes('RECENT CONVERSATION HISTORY'));
  assert.ok(prompt.includes('<user_request>\nAlso add a password field.\n</user_request>'));
  assert.ok(prompt.includes('VALIDATION RETRY NOTICE'));
  assert.ok(prompt.includes('Root schema "type" must be "object"'));
});
