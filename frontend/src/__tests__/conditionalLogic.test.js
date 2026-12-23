import { describe, it, expect } from 'vitest';
import { isFieldVisible, buildActiveSchema } from '../utils/conditionalLogic';

describe('conditionalLogic', () => {
  it('shows fields without x-show-when', () => {
    expect(isFieldVisible({ type: 'string' }, {})).toBe(true);
  });

  it('evaluates x-show-when equality accurately', () => {
    const field = {
      type: 'string',
      'x-show-when': { field: 'sendNewsletter', equals: true },
    };
    expect(isFieldVisible(field, {})).toBe(false);
    expect(isFieldVisible(field, { sendNewsletter: false })).toBe(false);
    expect(isFieldVisible(field, { sendNewsletter: true })).toBe(true);
  });

  it('treats undefined as matching equals: false', () => {
    const field = {
      type: 'string',
      'x-show-when': { field: 'optOut', equals: false },
    };
    expect(isFieldVisible(field, {})).toBe(true);
    expect(isFieldVisible(field, { optOut: true })).toBe(false);
  });

  it('filters hidden properties and required entries in buildActiveSchema', () => {
    const schema = {
      type: 'object',
      properties: {
        sendNewsletter: { type: 'boolean' },
        emailFrequency: {
          type: 'string',
          'x-show-when': { field: 'sendNewsletter', equals: true },
        },
      },
      required: ['sendNewsletter', 'emailFrequency'],
    };

    const hidden = buildActiveSchema(schema, { sendNewsletter: false });
    expect(Object.keys(hidden.properties)).toEqual(['sendNewsletter']);
    expect(hidden.required).toEqual(['sendNewsletter']);

    const shown = buildActiveSchema(schema, { sendNewsletter: true });
    expect(Object.keys(shown.properties)).toEqual(['sendNewsletter', 'emailFrequency']);
    expect(shown.required).toEqual(['sendNewsletter', 'emailFrequency']);
  });
});
