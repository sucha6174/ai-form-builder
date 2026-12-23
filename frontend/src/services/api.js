const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export async function generateFormSchema({ prompt, conversationId }) {
  const endpoint = `${API_BASE_URL}/api/form/generate`;
  const body = { prompt };
  if (conversationId) {
    body.conversationId = conversationId;
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (networkError) {
    throw new Error(
      `Unable to reach the backend API (${networkError.message || 'network error'}). Check that the server is running.`
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Server returned an unexpected response (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(payload?.error || `Request failed with HTTP ${response.status}.`);
  }

  return payload;
}

export async function fetchConversation(conversationId) {
  const endpoint = `${API_BASE_URL}/api/form/conversations/${encodeURIComponent(conversationId)}`;
  const response = await fetch(endpoint);
  if (!response.ok) {
    throw new Error(`Failed to load conversation (HTTP ${response.status}).`);
  }
  return response.json();
}
