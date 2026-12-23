import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { useFormStore } from '../store/formStore';

describe('App end-to-end conversational flow', () => {
  beforeEach(() => {
    useFormStore.getState().resetConversation();
    vi.restoreAllMocks();
  });

  it('renders split-pane layout, live updates form, and shows deep diff after second update', async () => {
    const user = userEvent.setup();

    const schemaV1 = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      title: 'Profile Form',
      properties: {
        name: { type: 'string', title: 'Name' },
      },
    };

    const schemaV2 = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      title: 'Profile Form',
      properties: {
        name: { type: 'string', title: 'Full Name' },
        fieldForDiffTest: { type: 'string', title: 'Diff Test' },
      },
    };

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          formId: 'conv-abc',
          conversationId: 'conv-abc',
          version: 1,
          schema: schemaV1,
          previousSchema: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          formId: 'conv-abc',
          conversationId: 'conv-abc',
          version: 2,
          schema: schemaV2,
          previousSchema: schemaV1,
        }),
      });

    const { container } = render(<App />);

    expect(screen.getByTestId('chat-pane')).toBeInTheDocument();
    expect(screen.getByTestId('form-renderer-pane')).toBeInTheDocument();

    const input = screen.getByTestId('chat-input');
    const sendButton = screen.getByTestId('send-button');

    // First turn
    await user.type(input, 'Create a profile form with a name field');
    await user.click(sendButton);

    await waitFor(() => {
      expect(container.querySelector('input[name="name"]')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('schema-diff-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('export-panel')).toBeInTheDocument();

    // Second turn
    await user.type(input, 'Add fieldForDiffTest and rename name to Full Name');
    await user.click(sendButton);

    await waitFor(() => {
      expect(screen.getByTestId('schema-diff-panel')).toBeVisible();
    });

    const diffText = screen.getByTestId('schema-diff-panel').textContent;
    expect(diffText).toContain('+ fieldForDiffTest');
    expect(diffText).toContain('~ name.title');
  });

  it('displays clarification questions when backend returns clarification_needed', async () => {
    const user = userEvent.setup();

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 'clarification_needed',
        conversationId: 'conv-clarify',
        questions: ['What date and time fields do you need?', 'Should capacity be included?'],
      }),
    });

    render(<App />);
    await user.type(screen.getByTestId('chat-input'), 'Make a form for booking a meeting room');
    await user.click(screen.getByTestId('send-button'));

    await waitFor(() => {
      expect(screen.getByText('What date and time fields do you need?')).toBeInTheDocument();
    });
    expect(screen.getByText('Should capacity be included?')).toBeInTheDocument();
  });
});
