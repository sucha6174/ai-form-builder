/**
 * Evaluates custom JSON Schema `x-show-when` conditional rules.
 * Expected format:
 *   "x-show-when": { "field": "controllingField", "equals": <expectedValue> }
 */
export function isFieldVisible(fieldSchema, formData = {}) {
  if (!fieldSchema || typeof fieldSchema !== 'object') return true;
  const condition = fieldSchema['x-show-when'];
  if (!condition || typeof condition !== 'object') return true;

  const { field, equals } = condition;
  if (typeof field !== 'string' || !field) return true;

  const actualValue = formData ? formData[field] : undefined;

  // Treat undefined boolean default as false when checking equals: false
  if (actualValue === undefined && equals === false) {
    return true;
  }

  return actualValue === equals;
}

/**
 * Returns a copy of the schema with hidden conditional fields excluded from
 * `required` so submission validation only enforces visible fields.
 * Visibility itself is also handled directly in the custom FieldTemplate.
 */
export function buildActiveSchema(schema, formData = {}) {
  if (!schema || typeof schema !== 'object' || !schema.properties) {
    return schema;
  }

  const visibleProperties = {};
  for (const [key, fieldSchema] of Object.entries(schema.properties)) {
    if (isFieldVisible(fieldSchema, formData)) {
      visibleProperties[key] = fieldSchema;
    }
  }

  const visibleRequired = Array.isArray(schema.required)
    ? schema.required.filter((key) => Object.prototype.hasOwnProperty.call(visibleProperties, key))
    : undefined;

  const result = { ...schema, properties: visibleProperties };
  if (visibleRequired !== undefined) {
    result.required = visibleRequired;
  }
  return result;
}
