# Architecture & Technical Design Notes

This document describes the architecture, data flow, reliability mechanisms, and engineering trade-offs behind the AI-Powered Conversational Form Builder.

## 1. High-Level System Architecture

```mermaid
flowchart LR
    User["User Browser"] -->|HTTP :3000| Nginx["Frontend Container (React + Vite + nginx)"]
    Nginx -->|Static SPA Assets| User
    Nginx -->|/api/* Reverse Proxy| API["Backend API (Node.js + Express :8080)"]
    API -->|GET / SET / DEL conversation:<id>| Redis[("Redis 7 (AOF Persistence)")]
    API -->|Structured JSON Request| LLM["Configured LLM Provider (OpenAI / Gemini / Anthropic / Custom)"]
    LLM -->|JSON Schema or Clarification Questions| API
    API -->|AJV Draft 7 Validation| Validator["Schema Validator"]
    Validator -->|Invalid -> Retry Prompt with Errors| LLM
    Validator -->|Valid Schema| Redis
```

## 2. Backend Design Choices

### Multi-Provider LLM Service (`backend/src/services/llmService.js`)
- Uses Node 22 built-in `fetch` with `AbortSignal.timeout()` rather than vendor-specific SDKs, keeping the dependency tree minimal and avoiding SDK drift.
- Supports four modes through `LLM_PROVIDER`:
  - `openai` — Chat Completions API with `response_format: { type: "json_object" }`.
  - `gemini` — `generateContent` REST API with `responseMimeType: "application/json"`.
  - `anthropic` — Messages API with forced `tool_use` (`emit_form_response`).
  - `custom` — Any OpenAI-compatible endpoint configured via `LLM_BASE_URL` (e.g., Groq, OpenRouter, Ollama, vLLM).
  - `auto` — Detects provider from `LLM_BASE_URL` or key prefix (`sk-ant-` → Anthropic, `AIza` → Gemini, default → OpenAI).
- Fails explicitly with HTTP `503` when `LLM_API_KEY` is missing or left as a placeholder value—never substitutes simulated keyword matching for LLM output.

### Server-Side Schema Validation & Retry Loop (`backend/src/utils/schemaValidator.js`, `formGenerationService.js`)
Every response passes through a strict validation pipeline:
1. Extract and parse JSON object (tolerates optional markdown fences).
2. Reject prototype-pollution keys (`__proto__`, `constructor`, `prototype`) and `javascript:` URI defaults.
3. Validate against the official **JSON Schema Draft 7** meta-schema via `ajv` + `ajv-formats`.
4. Verify structural rules:
   - Root `type === "object"` and non-empty `properties`.
   - Every entry in `required` references an existing property.
   - Every `x-show-when` object declares a valid `field` referencing another existing property (no self-references or cycles) and an `equals` value.
5. Compile the schema with a fresh `Ajv` instance to catch invalid regex patterns without `$id` collisions across turns.

If validation fails, the service retries up to `MAX_SCHEMA_RETRIES` times (default `2`, giving `3` total attempts). Each retry appends the exact validation errors to the prompt inside a `VALIDATION RETRY NOTICE` block so the LLM can correct its own output. If all attempts fail, the API responds with HTTP `500` and `{ "error": "Failed to generate valid schema after multiple attempts." }`.

### Verification Hook (`?mock_llm_failure=N`)
When `ENABLE_MOCK_FAILURE=true` (enabled in local/Docker evaluation configs; configurable to `false` in strict production), passing `?mock_llm_failure=N` injects an intentionally invalid schema on the first `N` attempts of the real retry loop. Because it flows through the exact same AJV validator, prompt augmentation, logging, and attempt cap, it verifies both retry recovery (`N=1` or `N=2`) and exhaustion (`N>=3`).

### Ambiguity Detection
Ambiguity detection is driven by the LLM system prompt (`backend/src/prompts/systemPrompt.js`), not hardcoded string checks. When the model detects an underspecified request, it responds with `{ "status": "clarification_needed", "questions": [...] }`, which the backend records in conversation history without incrementing the form version.

### Conversation State Persistence (`backend/src/services/conversationStore.js`)
- Production and Docker Compose default to **Redis 7** with Append-Only File (AOF) persistence enabled (`--appendonly yes`) and a mounted named volume (`redis_data`).
- Each conversation is stored under `conversation:<conversationId>` as JSON with a configurable TTL (`CONVERSATION_TTL_SECONDS`, default 7 days).
- In-process async mutex serialization prevents race conditions on concurrent requests targeting the same `conversationId`.
- An explicit `InMemoryConversationStore` exists solely for automated unit tests or when `STORE_TYPE=memory` is explicitly set.

## 3. Redis Conversation Document Shape

```json
{
  "conversationId": "uuid",
  "formId": "uuid",
  "version": 2,
  "currentSchema": { "$schema": "http://json-schema.org/draft-07/schema#", "type": "object", "properties": {} },
  "history": [
    { "role": "user", "content": "...", "timestamp": "ISO-8601" },
    { "role": "assistant", "content": "...", "timestamp": "ISO-8601" }
  ],
  "versions": [
    { "version": 1, "prompt": "...", "schema": {}, "timestamp": "ISO-8601" },
    { "version": 2, "prompt": "...", "schema": {}, "timestamp": "ISO-8601" }
  ],
  "createdAt": "ISO-8601",
  "updatedAt": "ISO-8601"
}
```

## 4. Frontend Design Choices

- **State Management**: Zustand (`frontend/src/store/formStore.js`) manages conversation messages, `conversationId`, `version`, `schema`, `previousSchema`, `formData`, loading state, and errors cleanly without Context boilerplate.
- **Live Form Rendering**: `@rjsf/core` v5 + `@rjsf/validator-ajv8` renders Draft 7 schemas dynamically.
  - Custom `FieldTemplate` and `BaseInputTemplate` are memoized with `React.memo`; custom RJSF widgets (`SelectWidget`, `TextareaWidget`, `CheckboxWidget`) are plain function components for compatibility with `@rjsf/utils`'s `getWidget()` resolver.
  - Every non-boolean field wrapper exposes `data-testid="field-<fieldName>"`, and every boolean `<label>` wraps its `<input type="checkbox" name="<fieldName>">` with `data-testid="field-<fieldName>"` so both container and input clicks work cleanly.
  - Inputs explicitly use `name="<fieldName>"` (stripping RJSF's `root_` prefix).
- **Conditional Logic (`x-show-when`)**: `frontend/src/utils/conditionalLogic.js` evaluates equality rules in both `buildActiveSchema` (excluding hidden fields from `required` and validation) and `CustomFieldTemplate` (suppressing rendering when false).
- **Deep Schema Diffing**: `frontend/src/utils/schemaDiff.js` uses `deep-diff` to compute added (`+`), removed (`-`), and modified (`~`) entries across top-level fields, nested property attributes (titles, types, formats, constraints, `x-show-when`), and `required` array items. The diff computation is memoized with `useMemo`.
- **Export Tools**: `ExportPanel.jsx` provides JSON schema download, copyable React (`@rjsf/core`) component snippet, and copyable `curl` command, with a clipboard fallback for non-HTTPS contexts.

## 5. Security Considerations

- **Prompt Injection Mitigation**: User input is wrapped inside `<user_request>...</user_request>` delimiters and explicitly treated as untrusted data; system rules instruct the LLM to output strictly structured JSON.
- **XSS Mitigation**: React auto-escapes all rendered strings, no `dangerouslySetInnerHTML` is used, and the backend rejects `javascript:` URI defaults and prototype-pollution keys.
- **HTTP Hardening**: `helmet` headers, explicit CORS allowlist, `100kb` JSON body limit, API rate limiting (`60 req/min/IP`), and redacted structured logging (never logs API keys or authorization headers).
- **Container Hardening**: Backend runs as the non-root `node` user; nginx adds `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` headers.
