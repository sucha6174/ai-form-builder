import deepDiff from 'deep-diff';

const { diff } = deepDiff;

function formatValue(value) {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return `"${value}"`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function normalizePath(path = []) {
  return path.map((segment) => String(segment)).join('.');
}

function buildFieldLabel(path = []) {
  // For top-level schema properties like ['properties', 'email'], highlight 'email'
  if (path.length === 2 && path[0] === 'properties') {
    return String(path[1]);
  }
  // For nested property attributes like ['properties', 'email', 'title']
  if (path.length > 2 && path[0] === 'properties') {
    return path.slice(1).join('.');
  }
  return normalizePath(path) || 'schema';
}

/**
 * Computes a structured, human-readable diff between two JSON Schema objects
 * using `deep-diff`, capturing added, removed, and modified entries across
 * top-level fields, nested field constraints, metadata, and `required` arrays.
 */
export function computeSchemaDiff(previousSchema, currentSchema) {
  if (!previousSchema || !currentSchema) {
    return { changes: [], summary: { added: 0, removed: 0, modified: 0 } };
  }

  const rawDiffs = diff(previousSchema, currentSchema) || [];
  const changes = [];

  for (const entry of rawDiffs) {
    const path = Array.isArray(entry.path) ? entry.path : [];
    const target = buildFieldLabel(path);

    if (entry.kind === 'N') {
      changes.push({
        id: `add-${target}-${changes.length}`,
        kind: 'added',
        symbol: '+',
        target,
        detail:
          path.length === 2 && path[0] === 'properties'
            ? `Added field (${entry.rhs?.type || 'any'})`
            : `Added ${formatValue(entry.rhs)}`,
      });
    } else if (entry.kind === 'D') {
      changes.push({
        id: `del-${target}-${changes.length}`,
        kind: 'removed',
        symbol: '-',
        target,
        detail:
          path.length === 2 && path[0] === 'properties'
            ? `Removed field (${entry.lhs?.type || 'any'})`
            : `Removed ${formatValue(entry.lhs)}`,
      });
    } else if (entry.kind === 'E') {
      changes.push({
        id: `mod-${target}-${changes.length}`,
        kind: 'modified',
        symbol: '~',
        target,
        detail: `${formatValue(entry.lhs)} → ${formatValue(entry.rhs)}`,
      });
    } else if (entry.kind === 'A' && entry.item) {
      const arrayLabel = target;
      if (entry.item.kind === 'N') {
        const valueLabel =
          typeof entry.item.rhs === 'string' ? entry.item.rhs : formatValue(entry.item.rhs);
        changes.push({
          id: `arr-add-${arrayLabel}-${entry.index}-${changes.length}`,
          kind: 'added',
          symbol: '+',
          target: `${arrayLabel}: ${valueLabel}`,
          detail: `Added item to ${arrayLabel}`,
        });
      } else if (entry.item.kind === 'D') {
        const valueLabel =
          typeof entry.item.lhs === 'string' ? entry.item.lhs : formatValue(entry.item.lhs);
        changes.push({
          id: `arr-del-${arrayLabel}-${entry.index}-${changes.length}`,
          kind: 'removed',
          symbol: '-',
          target: `${arrayLabel}: ${valueLabel}`,
          detail: `Removed item from ${arrayLabel}`,
        });
      } else if (entry.item.kind === 'E') {
        changes.push({
          id: `arr-mod-${arrayLabel}-${entry.index}-${changes.length}`,
          kind: 'modified',
          symbol: '~',
          target: `${arrayLabel}[${entry.index}]`,
          detail: `${formatValue(entry.item.lhs)} → ${formatValue(entry.item.rhs)}`,
        });
      }
    }
  }

  const summary = changes.reduce(
    (acc, change) => {
      acc[change.kind] += 1;
      return acc;
    },
    { added: 0, removed: 0, modified: 0 }
  );

  return { changes, summary };
}
