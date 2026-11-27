const API_URL = import.meta.env.VITE_API_URL || '/api';

export async function request(path, options = {}) {
  const token = localStorage.getItem('bglove_token');
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  const body = await response.text();
  let payload = null;

  if (body.trim()) {
    try {
      payload = JSON.parse(body);
    } catch {
      const contentType = response.headers.get('content-type') || 'unknown content type';
      throw new Error(`Expected JSON from ${path}, but received ${contentType} (HTTP ${response.status}). Check VITE_API_URL and the API route.`);
    }
  }

  if (!response.ok) {
    throw new Error(payload?.message || `Request failed (HTTP ${response.status}).`);
  }
  if (payload === null && response.status !== 204) {
    throw new Error(`The API returned an empty response for ${path} (HTTP ${response.status}). Check that the deployed API route is reachable.`);
  }

  return payload;
}