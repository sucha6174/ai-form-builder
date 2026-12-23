import React, { useState } from 'react';
import { Download, Code2, Terminal, Check } from 'lucide-react';
import { useFormStore } from '../store/formStore';
import { getApiBaseUrl } from '../services/api';
import {
  buildReactComponentSnippet,
  buildCurlSnippet,
  downloadJsonFile,
  copyTextToClipboard,
} from '../utils/exportHelpers';

export function ExportPanel() {
  const schema = useFormStore((state) => state.schema);
  const formId = useFormStore((state) => state.formId);
  const version = useFormStore((state) => state.version);
  const conversationId = useFormStore((state) => state.conversationId);
  const lastPrompt = useFormStore((state) => state.lastPrompt);

  const [statusMessage, setStatusMessage] = useState('');

  if (!schema) {
    return null;
  }

  function showFeedback(message) {
    setStatusMessage(message);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === message ? '' : prev));
    }, 2500);
  }

  function handleExportJson() {
    const filename = `${formId || 'form-schema'}-v${version || 1}.json`;
    downloadJsonFile(schema, filename);
    showFeedback(`Downloaded ${filename}`);
  }

  async function handleCopyCode() {
    const snippet = buildReactComponentSnippet(schema);
    try {
      await copyTextToClipboard(snippet);
      showFeedback('React component snippet copied');
    } catch {
      showFeedback('Clipboard unavailable in this context');
    }
  }

  async function handleCopyCurl() {
    const snippet = buildCurlSnippet({
      prompt: lastPrompt,
      conversationId,
      apiBaseUrl: getApiBaseUrl(),
    });
    try {
      await copyTextToClipboard(snippet);
      showFeedback('cURL command copied');
    } catch {
      showFeedback('Clipboard unavailable in this context');
    }
  }

  return (
    <section className="fb-card fb-export-card" data-testid="export-panel" aria-label="Export Panel">
      <div className="fb-card-header">
        <div>
          <h3>Export &amp; Share</h3>
          <p>Download the JSON Schema Draft 7 definition or copy integration snippets.</p>
        </div>
        {statusMessage && (
          <span className="fb-export-feedback" role="status">
            <Check size={13} />
            {statusMessage}
          </span>
        )}
      </div>

      <div className="fb-export-actions">
        <button
          type="button"
          className="fb-btn fb-btn-secondary"
          onClick={handleExportJson}
          data-testid="export-json-button"
        >
          <Download size={15} />
          Export JSON
        </button>

        <button
          type="button"
          className="fb-btn fb-btn-secondary"
          onClick={handleCopyCode}
          data-testid="copy-code-button"
        >
          <Code2 size={15} />
          Copy React Code
        </button>

        <button
          type="button"
          className="fb-btn fb-btn-secondary"
          onClick={handleCopyCurl}
          data-testid="copy-curl-button"
        >
          <Terminal size={15} />
          Copy cURL
        </button>
      </div>
    </section>
  );
}
