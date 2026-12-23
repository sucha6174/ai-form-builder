import React, { useMemo } from 'react';
import { GitCompare } from 'lucide-react';
import { computeSchemaDiff } from '../utils/schemaDiff';
import { useFormStore } from '../store/formStore';

export const SchemaDiffPanel = React.memo(function SchemaDiffPanel() {
  const schema = useFormStore((state) => state.schema);
  const previousSchema = useFormStore((state) => state.previousSchema);
  const version = useFormStore((state) => state.version);

  const { changes, summary } = useMemo(
    () => computeSchemaDiff(previousSchema, schema),
    [previousSchema, schema]
  );

  // Only show after the second successful schema generation in a conversation
  if (!previousSchema || !schema) {
    return null;
  }

  return (
    <section
      className="fb-card fb-diff-card"
      data-testid="schema-diff-panel"
      aria-label="Schema Diff Panel"
    >
      <div className="fb-card-header">
        <div className="fb-card-title-row">
          <GitCompare size={16} />
          <h3>
            Schema Changes (v{Math.max(1, version - 1)} &rarr; v{version})
          </h3>
        </div>
        <div className="fb-diff-summary">
          <span className="fb-diff-pill fb-diff-pill-added">+{summary.added} added</span>
          <span className="fb-diff-pill fb-diff-pill-removed">-{summary.removed} removed</span>
          <span className="fb-diff-pill fb-diff-pill-modified">~{summary.modified} modified</span>
        </div>
      </div>

      {changes.length === 0 ? (
        <p className="fb-diff-empty">No structural differences detected between these versions.</p>
      ) : (
        <ul className="fb-diff-list">
          {changes.map((change) => (
            <li key={change.id} className={`fb-diff-item fb-diff-${change.kind}`}>
              <span className="fb-diff-label">
                {change.symbol} {change.target}
              </span>
              <span className="fb-diff-detail">{change.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
});
