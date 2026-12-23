'use strict';

const Ajv = require('ajv');
const addFormats = require('ajv-formats');

const DRAFT_07_META_URI = 'http://json-schema.org/draft-07/schema#';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SCHEMA_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object', 'null']);

const ajv = new Ajv({
  allErrors: true,
  strict: false,
  validateFormats: true,
});
addFormats(ajv);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasForbiddenKeys(value, path = '$', seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = hasForbiddenKeys(value[i], `${path}[${i}]`, seen);
      if (hit) return hit;
    }
    return null;
  }

  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return `${path}.${key}`;
    }
    const hit = hasForbiddenKeys(value[key], `${path}.${key}`, seen);
    if (hit) return hit;
  }
  return null;
}

function hasUnsafeUriDefault(value, path = '$', seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return null;
  if (seen.has(value)) return null;
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = hasUnsafeUriDefault(value[i], `${path}[${i}]`, seen);
      if (hit) return hit;
    }
    return null;
  }

  if (typeof value.default === 'string' && /^\s*javascript\s*:/i.test(value.default)) {
    return `${path}.default`;
  }

  for (const key of Object.keys(value)) {
    const hit = hasUnsafeUriDefault(value[key], `${path}.${key}`, seen);
    if (hit) return hit;
  }
  return null;
}

function detectConditionalCycle(properties) {
  const graph = new Map();
  for (const [key, prop] of Object.entries(properties)) {
    if (isPlainObject(prop) && isPlainObject(prop['x-show-when']) && typeof prop['x-show-when'].field === 'string') {
      graph.set(key, prop['x-show-when'].field);
    }
  }

  for (const startKey of graph.keys()) {
    const visited = new Set([startKey]);
    let current = graph.get(startKey);
    while (current) {
      if (visited.has(current)) {
        return `Circular x-show-when dependency detected involving "${startKey}" and "${current}"`;
      }
      visited.add(current);
      current = graph.get(current);
    }
  }
  return null;
}

function normalizeDraft7Schema(schema) {
  if (!isPlainObject(schema)) return schema;
  return {
    $schema: DRAFT_07_META_URI,
    ...schema,
  };
}

function validateFormSchema(schema) {
  const errors = [];

  if (!isPlainObject(schema)) {
    return { valid: false, errors: ['Schema must be a JSON object'] };
  }

  const forbiddenPath = hasForbiddenKeys(schema);
  if (forbiddenPath) {
    return { valid: false, errors: [`Forbidden property key detected at ${forbiddenPath}`] };
  }

  const unsafeDefaultPath = hasUnsafeUriDefault(schema);
  if (unsafeDefaultPath) {
    return { valid: false, errors: [`Unsafe javascript: URI default detected at ${unsafeDefaultPath}`] };
  }

  // Validate against official JSON Schema Draft 7 meta-schema
  const metaValid = ajv.validateSchema(schema);
  if (!metaValid && Array.isArray(ajv.errors)) {
    for (const err of ajv.errors) {
      errors.push(`Draft-07 meta-schema error at ${err.instancePath || '/'}: ${err.message}`);
    }
  }

  // Ensure form root is an object with concrete properties
  if (schema.type !== 'object') {
    errors.push(`Root schema "type" must be "object", received ${JSON.stringify(schema.type)}`);
  }

  if (!isPlainObject(schema.properties)) {
    errors.push('Root schema must include a "properties" object');
  } else {
    const propertyNames = Object.keys(schema.properties);
    if (propertyNames.length === 0) {
      errors.push('Schema "properties" must define at least one field');
    }

    for (const [fieldName, fieldDef] of Object.entries(schema.properties)) {
      if (!isPlainObject(fieldDef)) {
        errors.push(`Property "${fieldName}" must be a JSON object definition`);
        continue;
      }

      if (fieldDef.type !== undefined) {
        const types = Array.isArray(fieldDef.type) ? fieldDef.type : [fieldDef.type];
        const invalidTypes = types.filter((t) => !VALID_SCHEMA_TYPES.has(t));
        if (invalidTypes.length > 0) {
          errors.push(`Property "${fieldName}" has invalid JSON Schema type(s): ${invalidTypes.join(', ')}`);
        }
      } else if (!fieldDef.enum && !fieldDef.oneOf && !fieldDef.anyOf && !fieldDef.allOf && !fieldDef.const) {
        errors.push(`Property "${fieldName}" should declare a valid "type" or enum/combinator`);
      }

      if (fieldDef['x-show-when'] !== undefined) {
        const condition = fieldDef['x-show-when'];
        if (!isPlainObject(condition)) {
          errors.push(`Property "${fieldName}" has invalid "x-show-when": must be an object`);
        } else {
          if (typeof condition.field !== 'string' || condition.field.trim() === '') {
            errors.push(`Property "${fieldName}" has invalid "x-show-when.field": must be a non-empty string`);
          } else if (!Object.prototype.hasOwnProperty.call(schema.properties, condition.field)) {
            errors.push(
              `Property "${fieldName}" references unknown field "${condition.field}" in "x-show-when"`
            );
          } else if (condition.field === fieldName) {
            errors.push(`Property "${fieldName}" cannot reference itself in "x-show-when"`);
          }
          if (!Object.prototype.hasOwnProperty.call(condition, 'equals')) {
            errors.push(`Property "${fieldName}" has invalid "x-show-when": missing "equals" value`);
          }
        }
      }
    }

    const cycleError = detectConditionalCycle(schema.properties);
    if (cycleError) {
      errors.push(cycleError);
    }

    if (schema.required !== undefined) {
      if (!Array.isArray(schema.required)) {
        errors.push('Schema "required" must be an array of field names');
      } else {
        for (const reqField of schema.required) {
          if (typeof reqField !== 'string') {
            errors.push(`Schema "required" entry must be a string, received ${typeof reqField}`);
          } else if (!Object.prototype.hasOwnProperty.call(schema.properties, reqField)) {
            errors.push(`Schema "required" references unknown field "${reqField}"`);
          }
        }
      }
    }
  }

  // Ensure schema compiles cleanly for runtime validation (catches invalid regex patterns etc.)
  // Use a fresh Ajv instance so repeated schemas with identical $id values never collide.
  if (errors.length === 0) {
    try {
      const runtimeValidator = new Ajv({
        allErrors: true,
        strict: false,
        validateFormats: true,
      });
      addFormats(runtimeValidator);
      runtimeValidator.compile(schema);
    } catch (compileError) {
      errors.push(`Schema compilation failed: ${compileError.message}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function extractJsonObject(raw) {
  if (isPlainObject(raw)) return raw;
  if (typeof raw !== 'string') {
    throw new Error('LLM response was neither a JSON object nor a string');
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('LLM returned an empty response');
  }

  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate);
    if (!isPlainObject(parsed)) {
      throw new Error('Parsed LLM JSON must be an object');
    }
    return parsed;
  } catch (directError) {
    // Fallback: attempt to extract the outermost JSON object block
    const startIdx = candidate.indexOf('{');
    const endIdx = candidate.lastIndexOf('}');
    if (startIdx !== -1 && endIdx > startIdx) {
      const sliced = candidate.slice(startIdx, endIdx + 1);
      const parsed = JSON.parse(sliced);
      if (!isPlainObject(parsed)) {
        throw new Error('Extracted LLM JSON must be an object');
      }
      return parsed;
    }
    throw new Error(`Invalid JSON from LLM: ${directError.message}`);
  }
}

function parseLlmEnvelope(raw) {
  let payload;
  try {
    payload = extractJsonObject(raw);
  } catch (error) {
    return { kind: 'invalid', errors: [error.message] };
  }

  if (payload.status === 'clarification_needed') {
    const questions = Array.isArray(payload.questions)
      ? payload.questions.filter((q) => typeof q === 'string' && q.trim().length > 0).map((q) => q.trim())
      : [];

    if (questions.length === 0) {
      return {
        kind: 'invalid',
        errors: ['Clarification response must include a non-empty "questions" array of strings'],
      };
    }

    return {
      kind: 'clarification',
      questions,
    };
  }

  if (payload.status === 'ok' && payload.schema !== undefined) {
    const normalized = normalizeDraft7Schema(payload.schema);
    const validation = validateFormSchema(normalized);
    if (!validation.valid) {
      return { kind: 'invalid', errors: validation.errors };
    }
    return { kind: 'schema', schema: normalized };
  }

  // Handle providers/models that return the Draft 7 schema object directly
  if (payload.type !== undefined || payload.properties !== undefined) {
    const normalized = normalizeDraft7Schema(payload);
    const validation = validateFormSchema(normalized);
    if (!validation.valid) {
      return { kind: 'invalid', errors: validation.errors };
    }
    return { kind: 'schema', schema: normalized };
  }

  return {
    kind: 'invalid',
    errors: [
      'Response must be either { "status": "ok", "schema": { ...Draft-07 JSON Schema... } } or { "status": "clarification_needed", "questions": ["..."] }',
    ],
  };
}

module.exports = {
  DRAFT_07_META_URI,
  isPlainObject,
  normalizeDraft7Schema,
  validateFormSchema,
  extractJsonObject,
  parseLlmEnvelope,
};
