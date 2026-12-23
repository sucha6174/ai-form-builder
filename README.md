# AI-Powered Conversational Form Builder

A full-stack web application that converts natural language prompts into validated **JSON Schema (Draft 7)** web forms through a multi-turn conversational interface, with real-time rendering, conditional field logic (`x-show-when`), deep schema diffing, persistent Redis conversation state, and export tools.

---

## Project Demo

[![AI-Powered Conversational Form Builder — Project Demo Preview](./demo/ai-form-builder-demo-preview.png)](./demo/ai-form-builder-demo.mp4)

**What this walkthrough demonstrates:**
- Split-pane conversational builder (`chat-pane`) and live form renderer (`form-renderer-pane`)
- **Ambiguity detection**: underspecified requests (such as booking a meeting room) trigger targeted clarifying questions instead of guessing a schema
- **Live form generation & `x-show-when` conditional logic**: toggling `Subscribe to newsletter?` reveals the `Email Frequency` dropdown in real time
- **Multi-turn refinement & deep schema diffing**: follow-up edits increment the schema (`v1 → v2`), preserve existing fields, and display added (`+`), removed (`-`), and modified (`~`) changes via `deep-diff`
- **Client-side validation & submission preview**: validating visible fields and inspecting the structured payload
- **Export & inspection tools**: one-click JSON download, React component snippet copy, `curl` command copy, and expandable raw JSON Schema (Draft 7) viewer

**Video files:**
- **Browser-compatible MP4 (1.58 MB, H.264 / `yuv420p`, `1280×720`, 37s):** [demo/ai-form-builder-demo.mp4](./demo/ai-form-builder-demo.mp4)
- **Original WebM recording (5.68 MB, VP9, `1280×720`, preserved):** [demo/ai-form-builder-demo.webm](./demo/ai-form-builder-demo.webm)

> **Note:** This recording exercises the real built React frontend, Express backend, and AJV Draft 7 validation pipeline against a temporary local OpenAI-compatible mock endpoint during recording only (no cloud API key was embedded).

---

## Architecture Overview

```mermaid
flowchart LR
    User["User Browser"] -->|http://localhost:3000| FE["Frontend (React + Vite + nginx)"]
    FE -->|/api/* reverse proxy| BE["Backend API (Node.js + Express :8080)"]
    BE -->|GET / SET / DEL| Redis[("Redis 7 (AOF Persistence)")]
    BE -->|Structured JSON Prompt| LLM["LLM Provider (OpenAI / Gemini / Anthropic / Custom)"]
    LLM -->|Schema or Clarification JSON| BE
    BE -->|AJV Draft 7 Meta-Schema Validation| Val["Schema Validator & Retry Loop"]
    Val -->|On failure: retry with AJV errors| LLM
    Val -->|Valid schema| Redis
```

For deeper design notes, Redis document structure, and trade-offs, see [docs/architecture.md](./docs/architecture.md).

---

## Key Features

- **Real Multi-Provider LLM Integration** (`backend/src/services/llmService.js`): Supports **OpenAI**, **Google Gemini**, **Anthropic Claude** (forced tool-use), and any **OpenAI-compatible** endpoint (`LLM_BASE_URL` for Groq, OpenRouter, Ollama, vLLM, etc.). Fails explicitly with HTTP `503` if `LLM_API_KEY` is missing or left as a placeholder—no simulated keyword-matching fallback.
- **Strict JSON Schema Draft 7 Validation & Retry Loop**: Validates every generated schema against the Draft 7 meta-schema with `ajv` + `ajv-formats`, checks structural constraints (`type: "object"`, non-empty `properties`, valid `required` keys, non-circular `x-show-when` references, prototype-pollution/unsafe-URI guards), and retries up to `MAX_SCHEMA_RETRIES` times (default `2`, i.e., `3` total attempts) with the exact validation errors appended to the retry prompt.
- **Ambiguity Detection & Clarification**: Driven by the LLM system prompt (`backend/src/prompts/systemPrompt.js`). Underspecified requests (such as `"Make a form for booking a meeting room"`) return `status: "clarification_needed"` with actionable questions without incrementing the form version.
- **Multi-Turn Conversation State in Redis**: Persists conversation history, current schema, and version snapshots in **Redis 7** (AOF enabled) keyed by `conversation:<conversationId>`, with per-conversation serialization to guard concurrent updates.
- **Real-Time Split-Pane UI**:
  - Left pane (`data-testid="chat-pane"`): conversational history, starter prompts, clarification question cards, error/retry alerts, and message composer.
  - Right pane (`data-testid="form-renderer-pane"`): live form renderer (`@rjsf/core` + `@rjsf/validator-ajv8`) with custom memoized templates, exact `input[name="<fieldName>"]` attributes, and `data-testid="field-<fieldName>"` selectors.
- **Conditional Visibility (`x-show-when`)**: Dynamically hides/shows dependent fields based on sibling values and excludes hidden fields from active submission validation.
- **Deep Schema Diff Panel (`data-testid="schema-diff-panel"`)**: Powered by `deep-diff`. Appears after the second schema update and highlights added (`+`), removed (`-`), and modified (`~`) top-level fields, nested attributes, constraints, `x-show-when` rules, and `required` array changes.
- **Export Panel (`data-testid="export-panel"`)**: Includes buttons to download the Draft 7 JSON Schema (`export-json-button`), copy a runnable React `@rjsf/core` component snippet (`copy-code-button`), and copy a `curl` command (`copy-curl-button`).
- **Containerized One-Command Setup**: `docker-compose.yml` orchestrates `redis`, `backend`, and `frontend` with health checks and `depends_on: condition: service_healthy`.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Backend** | Node.js 22, Express 4, AJV 8 + `ajv-formats`, Redis 4 client, Helmet, CORS, `express-rate-limit`, `dotenv` |
| **Frontend** | React 18, Vite 6, Zustand 5, `@rjsf/core` 5 + `@rjsf/validator-ajv8`, `deep-diff`, `lucide-react` |
| **AI Providers** | OpenAI Chat Completions, Google Gemini `generateContent`, Anthropic Messages API (tool use), custom OpenAI-compatible endpoints |
| **Data Store** | Redis 7 (`appendonly yes` with persistent named volume) |
| **Containerization** | Docker, Docker Compose, multi-stage `nginx:1.27-alpine` frontend image |
| **Testing** | Node.js built-in `node:test` + `node:assert/strict`, Vitest 3, React Testing Library, `jsdom` |

---

## Project Structure

```text
ai-form-builder/
├── docker-compose.yml
├── README.md
├── docs/
│   └── architecture.md
├── backend/
│   ├── .env.example
│   ├── Dockerfile
│   ├── package.json
│   ├── src/
│   │   ├── config.js
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── middleware/errorHandler.js
│   │   ├── prompts/systemPrompt.js
│   │   ├── routes/
│   │   │   ├── healthRoutes.js
│   │   │   └── formRoutes.js
│   │   ├── services/
│   │   │   ├── llmService.js
│   │   │   ├── conversationStore.js
│   │   │   └── formGenerationService.js
│   │   └── utils/
│   │       ├── logger.js
│   │       └── schemaValidator.js
│   └── tests/
│       ├── api.integration.test.js
│       ├── conversationStore.test.js
│       ├── llmService.test.js
│       ├── schemaValidator.test.js
│       └── systemPrompt.test.js
└── frontend/
    ├── .env.example
    ├── Dockerfile
    ├── nginx.conf
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── index.css
        ├── services/api.js
        ├── store/formStore.js
        ├── utils/
        │   ├── conditionalLogic.js
        │   ├── schemaDiff.js
        │   └── exportHelpers.js
        ├── components/
        │   ├── ErrorBoundary.jsx
        │   ├── Header.jsx
        │   ├── ChatPane.jsx
        │   ├── FormRenderer.jsx
        │   ├── SchemaDiffPanel.jsx
        │   ├── ExportPanel.jsx
        │   └── RawSchemaPanel.jsx
        └── __tests__/
            ├── setup.js
            ├── conditionalLogic.test.js
            ├── schemaDiff.test.js
            ├── FormRenderer.test.jsx
            ├── ExportPanel.test.jsx
            └── App.test.jsx
```

---

## Prerequisites

- **Docker & Docker Compose** (for containerized startup), OR **Node.js >= 20** and a running **Redis 7** instance (for local manual startup).
- A valid API key from one supported LLM provider (**OpenAI**, **Google Gemini**, **Anthropic**, or an **OpenAI-compatible** endpoint).

---

## Quick Start (Docker Compose)

1. **Clone the repository and configure environment variables:**
   ```bash
   git clone https://github.com/sucha6174/ai-form-builder.git
   cd ai-form-builder
   cp backend/.env.example backend/.env
   ```
   On Windows PowerShell:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```

2. **Add your LLM API key in `backend/.env`:**
   ```env
   LLM_PROVIDER=auto
   LLM_API_KEY=your_real_api_key_here
   ```

3. **Start all services:**
   ```bash
   docker-compose up --build
   ```
   Services start in dependency order: `redis` (healthy) → `backend` (healthy on `:8080`) → `frontend` (on `:3000`).

4. **Open the application:**
   - Frontend UI: http://localhost:3000
   - Backend health check: http://localhost:8080/health
   - Detailed readiness check: http://localhost:8080/health/ready

> **Note:** `docker-compose.yml` marks `./backend/.env` with `required: false` so containers still boot cleanly if `.env` has not been created yet; however, `POST /api/form/generate` requires a valid `LLM_API_KEY` to generate schemas.

---

## Local Development Setup (Without Docker)

1. **Start Redis 7** on `localhost:6379` (or set `STORE_TYPE=memory` in `backend/.env` for ephemeral local testing).

2. **Install and start the backend:**
   ```bash
   cd backend
   cp .env.example .env
   # Edit .env with your LLM_API_KEY
   npm install
   npm run dev
   ```

3. **Install and start the frontend (new terminal):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Vite proxies `/api` and `/health` requests to `http://localhost:8080` automatically.

---

## Environment Variables

### Backend (`backend/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `API_PORT` | `8080` | HTTP port for the Express API server |
| `NODE_ENV` | `production` | Runtime environment (`development` / `production`) |
| `LOG_LEVEL` | `info` | Structured log threshold (`error`, `warn`, `info`, `debug`) |
| `CORS_ORIGIN` | `http://localhost:3000,http://localhost:5173` | Comma-separated allowed CORS origins |
| `LLM_PROVIDER` | `auto` | `openai`, `gemini`, `anthropic`, `custom`, or `auto` |
| `LLM_API_KEY` | *(required)* | API key for the configured LLM provider |
| `LLM_MODEL` | provider default | Optional override (`gpt-4o-mini`, `gemini-2.0-flash`, `claude-3-5-sonnet-20241022`) |
| `LLM_BASE_URL` | provider default | Custom base URL for proxies or OpenAI-compatible providers |
| `LLM_TIMEOUT_MS` | `30000` | Upstream LLM request timeout in milliseconds |
| `LLM_TEMPERATURE` | `0.2` | Sampling temperature (`0.0`–`1.0`) |
| `STORE_TYPE` | `redis` | `redis` (persistent) or `memory` (ephemeral, tests/dev only) |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection URL (set to `redis://redis:6379` in Compose) |
| `CONVERSATION_TTL_SECONDS` | `604800` | TTL for stored conversations (default 7 days) |
| `MAX_SCHEMA_RETRIES` | `2` | Number of retries after an initial schema validation failure (max 3 total attempts) |
| `ENABLE_MOCK_FAILURE` | `true` | Enables `?mock_llm_failure=N` verification parameter (set `false` in strict prod) |

### Frontend (`frontend/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_URL` | *(empty)* | Leave empty to use same-origin `/api` proxy (nginx / Vite). Set to e.g. `http://localhost:8080` for standalone static hosting. |

---

## API Documentation

### `GET /health`
Returns service liveness.
```json
{ "status": "healthy" }
```

### `GET /health/ready`
Returns Redis connectivity and LLM configuration status (`200` when store is ready, `503` when degraded).
```json
{
  "status": "ready",
  "store": { "type": "redis", "connected": true },
  "llm": { "provider": "openai", "model": "gpt-4o-mini", "configured": true }
}
```

### `POST /api/form/generate`
Generates a new Draft 7 JSON Schema, refines an existing schema in a multi-turn conversation, or returns clarification questions for ambiguous prompts.

**Request Body:**
```json
{
  "prompt": "A contact form with a name and email field.",
  "conversationId": "optional-existing-conversation-id"
}
```

**Success Response — Schema (`200 OK`):**
```json
{
  "formId": "8f3f9a92-...",
  "conversationId": "8f3f9a92-...",
  "version": 1,
  "schema": {
    "$schema": "http://json-schema.org/draft-07/schema#",
    "type": "object",
    "title": "Contact Form",
    "properties": {
      "name": { "type": "string", "title": "Name", "minLength": 1 },
      "email": { "type": "string", "title": "Email", "format": "email" }
    },
    "required": ["name", "email"]
  },
  "previousSchema": null
}
```

**Success Response — Clarification Needed (`200 OK`):**
```json
{
  "status": "clarification_needed",
  "conversationId": "8f3f9a92-...",
  "questions": [
    "Which booking details should be required (date, start/end time, room)?",
    "Do you need attendee capacity or equipment options?"
  ]
}
```

**Validation Retry Testing (`?mock_llm_failure=N`):**
- `POST /api/form/generate?mock_llm_failure=1` — fails attempt 1 via the AJV validator, retries with error feedback, and returns `200 OK` on attempt 2.
- `POST /api/form/generate?mock_llm_failure=3` — exhausts all 3 attempts and returns `500 Internal Server Error`:
  ```json
  { "error": "Failed to generate valid schema after multiple attempts." }
  ```

**Example `curl` commands:**
```bash
# 1. Health check
curl http://localhost:8080/health

# 2. Generate a form
curl -X POST http://localhost:8080/api/form/generate \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Create a form for user signup with an email field."}'

# 3. Refine the same form (replace CONVERSATION_ID)
curl -X POST http://localhost:8080/api/form/generate \
  -H "Content-Type: application/json" \
  -d '{"prompt":"Also add a password field.","conversationId":"CONVERSATION_ID"}'

# 4. Verify retry recovery
curl -X POST "http://localhost:8080/api/form/generate?mock_llm_failure=1" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"A contact form with a name and email field."}'
```

### `GET /api/form/conversations/:conversationId`
Retrieves the stored conversation history, current schema, and version snapshots (`404` if not found).

### `DELETE /api/form/conversations/:conversationId`
Deletes a stored conversation (`404` if not found).

---

## Testing

### Backend Unit & Integration Tests
```bash
cd backend
npm test
```
Uses Node.js's built-in test runner (`node:test`). Integration tests boot the real Express application alongside local ephemeral HTTP servers implementing OpenAI, Gemini, and Anthropic endpoints.

To also run the live Redis persistence test:
```bash
TEST_REDIS_URL=redis://localhost:6379 npm test
```

### Frontend Unit & Component Tests
```bash
cd frontend
npm test
```

### Frontend Production Build
```bash
cd frontend
npm run build
```

---

## Troubleshooting

- **503 `LLM_API_KEY is not configured`**: Ensure `backend/.env` exists and `LLM_API_KEY` is set to a real key (not `your_llm_api_key_here`). Restart the backend after editing `.env`.
- **Backend cannot connect to Redis**: Verify Redis is running and reachable at `REDIS_URL`. In Docker Compose, `docker-compose ps` should show `redis` as `healthy`.
- **`docker-compose up --build` fails to connect to Docker daemon**: Ensure Docker Desktop (or the Docker Engine service) is running on your machine.
- **CORS error when running frontend on a different port**: Add that origin to `CORS_ORIGIN` in `backend/.env` (comma-separated).
- **Clipboard copy button shows unavailable**: Some browsers block `navigator.clipboard` outside HTTPS/`localhost`; a `document.execCommand('copy')` fallback is included automatically.

---

## Security & Hygiene

- Never commit `.env` files, API keys, or credentials (enforced via `.gitignore`).
- Structured logger automatically redacts sensitive fields (`apiKey`, `authorization`, `x-api-key`, `x-goog-api-key`, `password`, `token`, `secret`).
- Backend applies `helmet` headers, explicit CORS origins, `100kb` payload limit, and rate limiting (`60 req/min/IP` on `/api/form`).
- Schema validator rejects prototype-pollution keys and `javascript:` URI defaults; React auto-escapes all rendered text without `dangerouslySetInnerHTML`.

---

## Deployment Blueprints

Ready-to-use deployment configurations are included:
- **Render Blueprint** ([`render.yaml`](./render.yaml)): provisions a free-tier Redis-compatible Key Value instance, Dockerized backend web service (`GET /health` health check), and static Vite frontend. Set `LLM_API_KEY`, `CORS_ORIGIN`, and `VITE_API_URL` manually in the Render dashboard (`sync: false` keeps secrets out of Git).
  - *Free-tier limitations:* Render free web services sleep after inactivity (cold-start latency), and free Key Value instances have a 25 MB memory cap without durability guarantees.
- **Vercel Static Frontend** ([`frontend/vercel.json`](./frontend/vercel.json)): SPA fallback rewrite and security headers if hosting the frontend separately on Vercel (set `VITE_API_URL` to your deployed backend URL).

## Demo Recording

A recorded walkthrough (`1280×720`, VP9 `.webm`) of the built React frontend and Express backend is saved at [`demo/ai-form-builder-demo.webm`](./demo/ai-form-builder-demo.webm). It covers ambiguity detection, live generation with `x-show-when` conditional logic, multi-turn refinement with `deep-diff`, form validation/submission, export buttons, and raw Draft 7 JSON inspection. Because no cloud `LLM_API_KEY` was embedded in the recording environment, the walkthrough uses a local ephemeral OpenAI-compatible mock endpoint during recording only.
