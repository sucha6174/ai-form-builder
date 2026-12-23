export function buildReactComponentSnippet(schema) {
  const schemaJson = JSON.stringify(schema, null, 2);
  return `import React, { useState } from 'react';
import Form from '@rjsf/core';
import validator from '@rjsf/validator-ajv8';

const schema = ${schemaJson};

function isFieldVisible(fieldSchema, formData) {
  const condition = fieldSchema?.['x-show-when'];
  if (!condition) return true;
  const value = formData?.[condition.field];
  if (value === undefined && condition.equals === false) return true;
  return value === condition.equals;
}

export function GeneratedForm({ onSubmit }) {
  const [formData, setFormData] = useState({});

  const filteredProperties = Object.fromEntries(
    Object.entries(schema.properties || {}).filter(([, prop]) =>
      isFieldVisible(prop, formData)
    )
  );

  const visibleSchema = {
    ...schema,
    properties: filteredProperties,
    required: (schema.required || []).filter((key) => key in filteredProperties),
  };

  return (
    <Form
      schema={visibleSchema}
      validator={validator}
      formData={formData}
      onChange={(event) => setFormData(event.formData)}
      onSubmit={(event) => onSubmit?.(event.formData)}
    />
  );
}
`;
}

export function buildCurlSnippet({ prompt, conversationId, apiBaseUrl = '' }) {
  const base = apiBaseUrl || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8080');
  const payload = {
    prompt: prompt || 'Create a contact form with name and email fields.',
    ...(conversationId ? { conversationId } : {}),
  };
  const escapedJson = JSON.stringify(payload).replace(/'/g, "'\\''");
  return `curl -X POST "${base}/api/form/generate" \\
  -H "Content-Type: application/json" \\
  -d '${escapedJson}'`;
}

export function downloadJsonFile(schema, filename = 'form-schema.json') {
  const blob = new Blob([JSON.stringify(schema, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function copyTextToClipboard(text) {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  // Fallback for non-HTTPS or older environments
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('Clipboard copy is unavailable in this browser context.');
  }
}
