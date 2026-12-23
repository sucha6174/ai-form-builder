import React, { useMemo } from 'react';
import Form from '@rjsf/core';
import validator from '@rjsf/validator-ajv8';
import { CheckCircle2, FileJson } from 'lucide-react';
import { buildActiveSchema, isFieldVisible } from '../utils/conditionalLogic';
import { useFormStore } from '../store/formStore';

function extractFieldName(id = '') {
  if (!id || id === 'root') return '';
  return id.startsWith('root_') ? id.slice(5) : id;
}

const CustomFieldTemplate = React.memo(function CustomFieldTemplate(props) {
  const {
    id,
    label,
    children,
    errors,
    help,
    description,
    hidden,
    required,
    displayLabel,
    schema,
    formContext,
  } = props;

  if (hidden) {
    return null;
  }

  const fieldName = extractFieldName(id);
  const isRootObject = id === 'root';
  const isBoolean = schema?.type === 'boolean';

  // Evaluate custom x-show-when conditional logic on non-root fields
  if (!isRootObject && !isFieldVisible(schema, formContext?.formData)) {
    return null;
  }

  // For boolean fields, CheckboxWidget attaches data-testid="field-<name>" on its label
  const wrapperTestId = !isRootObject && !isBoolean && fieldName ? `field-${fieldName}` : undefined;

  return (
    <div
      className={`fb-field ${isRootObject ? 'fb-field-root' : ''} ${
        isBoolean ? 'fb-field-boolean' : ''
      }`}
      data-testid={wrapperTestId}
    >
      {!isRootObject && displayLabel && !isBoolean && (
        <label className="fb-label" htmlFor={id}>
          {label}
          {required && (
            <span className="fb-required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {!isRootObject && !isBoolean && description}
      {children}
      {errors}
      {help}
    </div>
  );
});

const CustomBaseInputTemplate = React.memo(function CustomBaseInputTemplate(props) {
  const {
    id,
    type,
    value,
    required,
    disabled,
    readonly,
    autofocus,
    onChange,
    onBlur,
    onFocus,
    options,
    schema,
    placeholder,
  } = props;

  const fieldName = extractFieldName(id);
  const inputType = options?.inputType || type || (schema?.format === 'date' ? 'date' : 'text');

  return (
    <input
      id={id}
      name={fieldName || id}
      className="fb-input"
      type={inputType}
      value={value ?? ''}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      autoFocus={autofocus}
      placeholder={placeholder || options?.placeholder || ''}
      min={schema?.minimum}
      max={schema?.maximum}
      minLength={schema?.minLength}
      maxLength={schema?.maxLength}
      pattern={schema?.pattern}
      step={schema?.type === 'integer' ? 1 : options?.step}
      onChange={(event) => {
        const nextVal = event.target.value;
        onChange(nextVal === '' ? options?.emptyValue : nextVal);
      }}
      onBlur={(event) => onBlur(id, event.target.value)}
      onFocus={(event) => onFocus(id, event.target.value)}
    />
  );
});

function CustomTextareaWidget(props) {
  const { id, value, required, disabled, readonly, placeholder, onChange, onBlur, onFocus, options } =
    props;
  const fieldName = extractFieldName(id);

  return (
    <textarea
      id={id}
      name={fieldName || id}
      className="fb-textarea"
      rows={options?.rows || 3}
      value={value ?? ''}
      required={required}
      disabled={disabled}
      readOnly={readonly}
      placeholder={placeholder || ''}
      onChange={(event) => onChange(event.target.value === '' ? options?.emptyValue : event.target.value)}
      onBlur={(event) => onBlur(id, event.target.value)}
      onFocus={(event) => onFocus(id, event.target.value)}
    />
  );
}

function CustomSelectWidget(props) {
  const { id, options, value, required, disabled, readonly, placeholder, onChange, onBlur, onFocus } =
    props;
  const { enumOptions = [], emptyValue } = options;
  const fieldName = extractFieldName(id);

  return (
    <select
      id={id}
      name={fieldName || id}
      className="fb-select"
      value={value ?? ''}
      required={required}
      disabled={disabled || readonly}
      onChange={(event) => {
        const selected = event.target.value;
        onChange(selected === '' ? emptyValue : selected);
      }}
      onBlur={(event) => onBlur(id, event.target.value)}
      onFocus={(event) => onFocus(id, event.target.value)}
    >
      <option value="">{placeholder || 'Select an option…'}</option>
      {enumOptions.map((option) => (
        <option key={String(option.value)} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function CustomCheckboxWidget(props) {
  const { id, value, disabled, readonly, required, label, schema, onChange, onBlur, onFocus } = props;
  const fieldName = extractFieldName(id);
  const displayTitle = label || schema?.title || fieldName;

  return (
    <label
      className="fb-checkbox-label"
      htmlFor={id}
      data-testid={fieldName ? `field-${fieldName}` : undefined}
    >
      <input
        id={id}
        name={fieldName || id}
        type="checkbox"
        className="fb-checkbox"
        checked={Boolean(value)}
        required={required}
        disabled={disabled || readonly}
        onChange={(event) => onChange(event.target.checked)}
        onBlur={(event) => onBlur(id, event.target.checked)}
        onFocus={(event) => onFocus(id, event.target.checked)}
      />
      <span>{displayTitle}</span>
    </label>
  );
}

const RJSF_TEMPLATES = {
  FieldTemplate: CustomFieldTemplate,
  BaseInputTemplate: CustomBaseInputTemplate,
};

const RJSF_WIDGETS = {
  CheckboxWidget: CustomCheckboxWidget,
  SelectWidget: CustomSelectWidget,
  TextareaWidget: CustomTextareaWidget,
};

export function FormRenderer() {
  const schema = useFormStore((state) => state.schema);
  const formData = useFormStore((state) => state.formData);
  const setFormData = useFormStore((state) => state.setFormData);
  const submittedData = useFormStore((state) => state.submittedData);
  const setSubmittedData = useFormStore((state) => state.setSubmittedData);

  const activeSchema = useMemo(() => buildActiveSchema(schema, formData), [schema, formData]);
  const formContext = useMemo(() => ({ formData }), [formData]);

  if (!schema) {
    return (
      <div className="fb-renderer-empty">
        <div className="fb-renderer-empty-icon">
          <FileJson size={28} />
        </div>
        <h3>No form generated yet</h3>
        <p>
          Send a message in the conversation pane on the left. Your live JSON Schema Draft 7 form,
          conditional fields, diff view, and export tools will appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="fb-card fb-live-form-card">
      <div className="fb-card-header">
        <div>
          <h3>{schema.title || 'Live Form Preview'}</h3>
          {schema.description && <p>{schema.description}</p>}
        </div>
        <span className="fb-badge fb-badge-subtle">Draft 7</span>
      </div>

      <div className="fb-form-body">
        <Form
          schema={activeSchema}
          validator={validator}
          formData={formData}
          formContext={formContext}
          templates={RJSF_TEMPLATES}
          widgets={RJSF_WIDGETS}
          showErrorList="bottom"
          onChange={(event) => {
            setFormData(event.formData || {});
          }}
          onSubmit={(event) => {
            setSubmittedData(event.formData || {});
          }}
        >
          <div className="fb-form-actions">
            <button type="submit" className="fb-btn fb-btn-primary">
              Submit Form
            </button>
            <button
              type="button"
              className="fb-btn fb-btn-secondary"
              onClick={() => {
                setFormData({});
                setSubmittedData(null);
              }}
            >
              Reset Values
            </button>
          </div>
        </Form>

        {submittedData && (
          <div className="fb-submission-preview" role="status" data-testid="submission-preview">
            <div className="fb-submission-header">
              <CheckCircle2 size={16} />
              <strong>Form validated &amp; submitted</strong>
            </div>
            <pre>{JSON.stringify(submittedData, null, 2)}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
