import { describe, it, expect } from 'vitest';
import { computeSchemaDiff } from '../utils/schemaDiff';

describe('computeSchemaDiff', () => {
  it('returns empty diff when previousSchema is missing', () => {
    const result = computeSchemaDiff(null, { type: 'object', properties: { a: { type: 'string' } } });
    expect(result.changes).toEqual([]);
    expect(result.summary).toEqual({ added: 0, removed: 0, modified: 0 });
  });

  it('detects added fields, removed fields, modified properties, and required array changes', () => {
    const previous = {
      type: 'object',
      title: 'Signup v1',
      properties: {
        email: { type: 'string', title: 'Email' },
        nickname: { type: 'string', title: 'Nickname' },
      },
      required: ['email'],
    };

    const current = {
      type: 'object',
      title: 'Signup v2',
      properties: {
        email: { type: 'string', title: 'Work Email', format: 'email' },
        fieldForDiffTest: { type: 'string', title: 'Diff Test' },
      },
      required: ['email', 'fieldForDiffTest'],
    };

    const { changes, summary } = computeSchemaDiff(previous, current);

    expect(summary.added).toBeGreaterThanOrEqual(3); // new field + format + required entry
    expect(summary.removed).toBe(1); // nickname
    expect(summary.modified).toBeGreaterThanOrEqual(2); // title + email.title

    expect(changes.some((c) => c.symbol === '+' && c.target === 'fieldForDiffTest')).toBe(true);
    expect(changes.some((c) => c.symbol === '-' && c.target === 'nickname')).toBe(true);
    expect(changes.some((c) => c.symbol === '~' && c.target === 'email.title')).toBe(true);
    expect(changes.some((c) => c.symbol === '+' && c.target === 'required: fieldForDiffTest')).toBe(true);
  });
});
