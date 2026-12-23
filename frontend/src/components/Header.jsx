import React from 'react';
import { Sparkles, RotateCcw, Layers } from 'lucide-react';
import { useFormStore } from '../store/formStore';

export function Header() {
  const version = useFormStore((state) => state.version);
  const conversationId = useFormStore((state) => state.conversationId);
  const resetConversation = useFormStore((state) => state.resetConversation);
  const hasState = useFormStore((state) => state.messages.length > 0 || Boolean(state.schema));

  return (
    <header className="fb-header">
      <div className="fb-header-brand">
        <div className="fb-logo">
          <Sparkles size={18} />
        </div>
        <div>
          <h1>AI Conversational Form Builder</h1>
          <p className="fb-subtitle">JSON Schema Draft 7 &bull; Live Conditional Rendering</p>
        </div>
      </div>

      <div className="fb-header-actions">
        {version > 0 && (
          <span className="fb-badge fb-badge-version" title={conversationId || undefined}>
            <Layers size={13} />
            Schema v{version}
          </span>
        )}

        {conversationId && (
          <span className="fb-badge fb-badge-id" title={`Conversation ID: ${conversationId}`}>
            ID: {conversationId.slice(0, 8)}
          </span>
        )}

        <button
          type="button"
          className="fb-btn fb-btn-secondary"
          onClick={resetConversation}
          disabled={!hasState}
          data-testid="new-conversation-button"
        >
          <RotateCcw size={14} />
          New Form
        </button>
      </div>
    </header>
  );
}
