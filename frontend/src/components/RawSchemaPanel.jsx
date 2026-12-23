import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Braces } from 'lucide-react';
import { useFormStore } from '../store/formStore';

export function RawSchemaPanel() {
  const schema = useFormStore((state) => state.schema);
  const [expanded, setExpanded] = useState(false);

  if (!schema) {
    return null;
  }

  return (
    <section className="fb-card fb-raw-schema-card" aria-label="Raw JSON Schema">
      <button
        type="button"
        className="fb-raw-toggle"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <span className="fb-card-title-row">
          <Braces size={15} />
          <strong>Raw JSON Schema (Draft 7)</strong>
        </span>
        {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>

      {expanded && (
        <pre className="fb-raw-pre" data-testid="raw-schema-json">
          {JSON.stringify(schema, null, 2)}
        </pre>
      )}
    </section>
  );
}
