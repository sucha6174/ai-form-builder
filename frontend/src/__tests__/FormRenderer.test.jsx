import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormRenderer } from '../components/FormRenderer';
import { useFormStore } from '../store/formStore';

describe('FormRenderer', () => {
  beforeEach(() => {
    useFormStore.getState().resetConversation();
  });

  it('renders fields with exact name attributes and data-testid wrappers', () => {
    useFormStore.setState({
      schema: {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        title: 'Unique Test Form',
        properties: {
          uniqueFieldName123: { type: 'string', title: 'Unique Field' },
        },
        required: ['uniqueFieldName123'],
      },
      version: 1,
    });

    const { container } = render(<FormRenderer />);
    expect(screen.getByTestId('field-uniqueFieldName123')).toBeInTheDocument();
    expect(container.querySelector('input[name="uniqueFieldName123"]')).toBeInTheDocument();
  });

  it('toggles conditional field visibility using x-show-when', async () => {
    const user = userEvent.setup();
    useFormStore.setState({
      schema: {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        title: 'Newsletter Form',
        properties: {
          sendNewsletter: { type: 'boolean', title: 'Subscribe to newsletter?' },
          emailFrequency: {
            type: 'string',
            title: 'Email Frequency',
            enum: ['Daily', 'Weekly'],
            'x-show-when': { field: 'sendNewsletter', equals: true },
          },
        },
      },
      version: 1,
    });

    render(<FormRenderer />);

    const toggle = screen.getByTestId('field-sendNewsletter');
    expect(screen.queryByTestId('field-emailFrequency')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByTestId('field-emailFrequency')).toBeVisible();

    await user.click(toggle);
    expect(screen.queryByTestId('field-emailFrequency')).not.toBeInTheDocument();
  });
});
