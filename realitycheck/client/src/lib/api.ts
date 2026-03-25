const API_URL = import.meta.env.VITE_API_URL;

/**
 * Thin fetch wrapper that prepends the API base URL
 * and returns parsed JSON with a consistent { data, error } shape.
 */
export async function apiFetch(
  path: string,
  init?: RequestInit
): Promise<any> {
  const res = await fetch(`${API_URL}${path}`, init);
  const json = await res.json();
  if (!res.ok) {
    return { data: null, error: json.error ?? `HTTP ${res.status}` };
  }
  return json;
}
