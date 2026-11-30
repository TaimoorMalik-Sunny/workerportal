/**
 * Typed fetch wrapper for API calls with automatic Bearer token injection.
 * Enforces Keycloak authentication headers and normalizes errors.
 */

function getWorkerAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const local =
      localStorage.getItem('hec_worker_token') ||
      localStorage.getItem('hec_auth_token') ||
      localStorage.getItem('KEYCLOAK_TOKEN');
    if (local) return local;
  } catch {
    // ignore
  }

  if (typeof document !== 'undefined') {
    const match = document.cookie.match(
      /(?:^|;\s*)(?:hec_worker_token|hec_auth_token|KEYCLOAK_TOKEN)=([^;]*)/
    );
    if (match) return decodeURIComponent(match[1]);
  }
  return null;
}

export async function apiClient<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const token = getWorkerAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(options?.headers as Record<string, string>),
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response
      .json()
      .catch(() => ({ message: 'Unknown error' }));
    throw new Error(error.message || `HTTP ${response.status}`);
  }

  return response.json() as Promise<T>;
}
