import React, { useEffect, useRef, useState } from 'react';
import { Send, Bot, User, HelpCircle, AlertCircle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { useFormStore } from '../store/formStore';

const STARTER_PROMPTS = [
  'A contact form with a name and email field.',
  'Create a newsletter signup form with a sendNewsletter boolean checkbox and an emailFrequency dropdown shown only when sendNewsletter is true.',
  'Make a form for booking a meeting room',
];

export function ChatPane() {
  const [input, setInput] = useState('');
  const messagesEndRef = useRef(null);

  const messages = useFormStore((state) => state.messages);
  const isLoading = useFormStore((state) => state.isLoading);
  const error = useFormStore((state) => state.error);
  const lastPrompt = useFormStore((state) => state.lastPrompt);
  const sendPrompt = useFormStore((state) => state.sendPrompt);
  const clearError = useFormStore((state) => state.clearError);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  async function handleSubmit(event) {
    event?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    setInput('');
    await sendPrompt(trimmed);
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  }

  function handleStarterClick(promptText) {
    setInput(promptText);
  }

  return (
    <section className="fb-pane fb-chat-pane" data-testid="chat-pane" aria-label="Chat Interface">
      <div className="fb-pane-header">
        <div>
          <h2>Conversation</h2>
          <p>Describe a form or ask to add, edit, or remove fields.</p>
        </div>
      </div>

      <div className="fb-chat-messages">
        {messages.length === 0 && (
          <div className="fb-chat-empty">
            <div className="fb-chat-empty-icon">
              <Sparkles size={22} />
            </div>
            <h3>Start building with natural language</h3>
            <p>
              Ask for specific fields, validation rules, or conditional visibility (
              <code>x-show-when</code>). Ambiguous requests trigger clarifying questions.
            </p>
            <div className="fb-starter-list">
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="fb-starter-chip"
                  onClick={() => handleStarterClick(starter)}
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === 'user';
          return (
            <article
              key={message.id}
              className={`fb-message ${isUser ? 'fb-message-user' : 'fb-message-assistant'} ${
                message.kind === 'error' ? 'fb-message-error' : ''
              }`}
            >
              <div className="fb-message-avatar" aria-hidden="true">
                {isUser ? (
                  <User size={15} />
                ) : message.kind === 'clarification' ? (
                  <HelpCircle size={15} />
                ) : message.kind === 'error' ? (
                  <AlertCircle size={15} />
                ) : (
                  <Bot size={15} />
                )}
              </div>

              <div className="fb-message-body">
                <div className="fb-message-meta">
                  <span>{isUser ? 'You' : 'Form Architect'}</span>
                  {message.version && (
                    <span className="fb-inline-version">
                      <CheckCircle2 size={12} /> v{message.version}
                    </span>
                  )}
                </div>
                <p className="fb-message-text">{message.content}</p>

                {message.kind === 'schema' && Array.isArray(message.fields) && message.fields.length > 0 && (
                  <div className="fb-field-pills">
                    {message.fields.map((field) => (
                      <span key={field} className="fb-field-pill">
                        {field}
                      </span>
                    ))}
                  </div>
                )}

                {message.kind === 'clarification' &&
                  Array.isArray(message.questions) &&
                  message.questions.length > 0 && (
                    <ul className="fb-clarification-list">
                      {message.questions.map((question, idx) => (
                        <li key={`${message.id}-q-${idx}`}>{question}</li>
                      ))}
                    </ul>
                  )}
              </div>
            </article>
          );
        })}

        {isLoading && (
          <div className="fb-message fb-message-assistant fb-message-loading" role="status">
            <div className="fb-message-avatar" aria-hidden="true">
              <Loader2 size={15} className="fb-spin" />
            </div>
            <div className="fb-message-body">
              <div className="fb-message-meta">
                <span>Form Architect</span>
              </div>
              <p className="fb-message-text">Generating &amp; validating JSON Schema Draft 7…</p>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {error && (
        <div className="fb-chat-alert" role="alert">
          <AlertCircle size={15} />
          <span>{error}</span>
          {lastPrompt && !isLoading && (
            <button
              type="button"
              className="fb-btn-link"
              onClick={() => sendPrompt(lastPrompt)}
            >
              Retry
            </button>
          )}
          <button type="button" className="fb-btn-link" onClick={clearError} aria-label="Dismiss error">
            Dismiss
          </button>
        </div>
      )}

      <form className="fb-chat-composer" onSubmit={handleSubmit}>
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Describe the form you want to build or refine…"
          rows={2}
          maxLength={4000}
          disabled={isLoading}
          data-testid="chat-input"
          aria-label="Form prompt input"
        />
        <div className="fb-composer-footer">
          <span className="fb-char-count">{input.length}/4000</span>
          <button
            type="submit"
            className="fb-btn fb-btn-primary"
            disabled={!input.trim() || isLoading}
            data-testid="send-button"
          >
            {isLoading ? <Loader2 size={15} className="fb-spin" /> : <Send size={15} />}
            Send
          </button>
        </div>
      </form>
    </section>
  );
}
