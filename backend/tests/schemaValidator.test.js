'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DRAFT_07_META_URI,
  validateFormSchema,
  normalizeDraft7Schema,
  extractJsonObject,
  parseLlmEnvelope,
} = require('../src/utils/schemaValidator');

test('validateFormSchema accepts a valid Draft 7 contact form schema', () => {
  const schema = normalizeDraft7Schema({
    type: 'object',
    title: 'Contact Form',
    properties: {
      name: { type: 'string', title: 'Name', minLength: 1 },
      email: { type: 'string', title: 'Email', format: 'email' },
    },
    required: ['name', 'email'],
  });

  assert.equal(schema.$schema, DRAFT_07_META_URI);
  const result = validateFormSchema(schema);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('validateFormSchema accepts valid x-show-when conditional schema', () => {
  const schema = normalizeDraft7Schema({
    type: 'object',
    title: 'Newsletter',
    properties: {
      sendNewsletter: { type: 'boolean', title: 'Subscribe to newsletter?' },
      emailFrequency: {
        type: 'string',
        title: 'Email Frequency',
        enum: ['Daily', 'Weekly'],
        'x-show-when': { field: 'sendNewsletter', equals: true },
      },
    },
  });

  const result = validateFormSchema(schema);
  assert.equal(result.valid, true);
});

test('validateFormSchema rejects invalid type and non-object properties', () => {
  const result = validateFormSchema({
    type: 'invalid_type',
    properties: 'not_an_object',
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 2);
});

test('validateFormSchema rejects empty properties object', () => {
  const result = validateFormSchema({
    type: 'object',
    properties: {},
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((err) => err.includes('at least one field')));
});

test('validateFormSchema rejects required field missing from properties', () => {
  const result = validateFormSchema({
    type: 'object',
    properties: {
      email: { type: 'string', format: 'email' },
    },
    required: ['email', 'missingField'],
  });

  assert.equal(result.valid, false);
  assert.ok(result.errors.some((err) => err.includes('missingField')));
});

test('validateFormSchema rejects broken and circular x-show-when references', () => {
  const missingRef = validateFormSchema({
    type: 'object',
    properties: {
      details: {
        type: 'string',
        'x-show-when': { field: 'nonExistent', equals: true },
      },
    },
  });
  assert.equal(missingRef.valid, false);
  assert.ok(missingRef.errors.some((err) => err.includes('unknown field "nonExistent"')));

  const selfRef = validateFormSchema({
    type: 'object',
    properties: {
      toggle: {
        type: 'boolean',
        'x-show-when': { field: 'toggle', equals: true },
      },
    },
  });
  assert.equal(selfRef.valid, false);
  assert.ok(selfRef.errors.some((err) => err.includes('cannot reference itself')));

  const cycleRef = validateFormSchema({
    type: 'object',
    properties: {
      fieldA: {
        type: 'string',
        'x-show-when': { field: 'fieldB', equals: 'yes' },
      },
      fieldB: {
        type: 'string',
        'x-show-when': { field: 'fieldA', equals: 'yes' },
      },
    },
  });
  assert.equal(cycleRef.valid, false);
  assert.ok(cycleRef.errors.some((err) => err.includes('Circular x-show-when')));
});

test('validateFormSchema rejects prototype pollution keys and javascript URI defaults', () => {
  const polluted = JSON.parse('{"type":"object","properties":{"a":{"type":"string"}},"__proto__":{"x":1}}');
  const pollutedResult = validateFormSchema(polluted);
  assert.equal(pollutedResult.valid, false);
  assert.ok(pollutedResult.errors.some((err) => err.includes('__proto__')));

  const unsafeUri = validateFormSchema({
    type: 'object',
    properties: {
      website: { type: 'string', format: 'uri', default: 'javascript:alert(1)' },
    },
  });
  assert.equal(unsafeUri.valid, false);
  assert.ok(unsafeUri.errors.some((err) => err.includes('javascript:')));
});

test('validateFormSchema allows repeated schemas sharing the same $id without collision', () => {
  const schema = normalizeDraft7Schema({
    $id: 'https://example.com/shared-form.schema.json',
    type: 'object',
    properties: {
      name: { type: 'string' },
    },
  });

  assert.equal(validateFormSchema(schema).valid, true);
  assert.equal(validateFormSchema(schema).valid, true);
});

test('extractJsonObject handles fenced markdown JSON and plain objects', () => {
  const fenced = '```json\n{"status":"ok","schema":{"type":"object","properties":{"a":{"type":"string"}}}}\n```';
  const parsed = extractJsonObject(fenced);
  assert.equal(parsed.status, 'ok');
  assert.deepEqual(extractJsonObject({ a: 1 }), { a: 1 });
});

test('parseLlmEnvelope distinguishes clarification, wrapped schema, direct schema, and invalid output', () => {
  const clarification = parseLlmEnvelope(
    JSON.stringify({
      status: 'clarification_needed',
      questions: ['Which fields do you need?', 'Who is the audience?'],
    })
  );
  assert.equal(clarification.kind, 'clarification');
  assert.equal(clarification.questions.length, 2);

  const wrapped = parseLlmEnvelope(
    JSON.stringify({
      status: 'ok',
      schema: { type: 'object', properties: { fullName: { type: 'string', title: 'Full Name' } } },
    })
  );
  assert.equal(wrapped.kind, 'schema');
  assert.equal(wrapped.schema.$schema, DRAFT_07_META_URI);

  const direct = parseLlmEnvelope(
    JSON.stringify({
      type: 'object',
      properties: { email: { type: 'string', format: 'email' } },
    })
  );
  assert.equal(direct.kind, 'schema');
  assert.ok(direct.schema.properties.email);

  const emptyClarification = parseLlmEnvelope(
    JSON.stringify({ status: 'clarification_needed', questions: [] })
  );
  assert.equal(emptyClarification.kind, 'invalid');

  const garbage = parseLlmEnvelope('not valid json at all');
  assert.equal(garbage.kind, 'invalid');
});
