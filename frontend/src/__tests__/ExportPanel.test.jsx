import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExportPanel } from '../components/ExportPanel';
import { useFormStore } from '../store/formStore';

describe('ExportPanel', () => {
  beforeEach(() => {
    useFormStore.getState().resetConversation();
  });

  it('renders required export buttons and copies React and cURL snippets', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    useFormStore.setState({
      formId: 'demo-form',
      conversationId: 'demo-form',
      version: 1,
      lastPrompt: 'Create a contact form',
      schema: {
        type: 'object',
        title: 'Contact Form',
        properties: { email: { type: 'string', format: 'email' } },
      },
    });

    render(<ExportPanel />);

    expect(screen.getByTestId('export-panel')).toBeInTheDocument();
    expect(screen.getByTestId('export-json-button')).toBeInTheDocument();
    expect(screen.getByTestId('copy-code-button')).toBeInTheDocument();
    expect(screen.getByTestId('copy-curl-button')).toBeInTheDocument();

    await user.click(screen.getByTestId('copy-code-button'));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('@rjsf/core');

    await user.click(screen.getByTestId('copy-curl-button'));
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText.mock.calls[1][0]).toContain('curl -X POST');
  });
});
