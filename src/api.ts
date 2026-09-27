export async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const result = await response.json().catch(() => ({ error: 'Server unavailable.' }));
  if (response.status === 401 && !url.startsWith('/api/auth/'))
    window.dispatchEvent(new Event('auth-expired'));
  if (!response.ok)
    throw Object.assign(new Error(result.error || 'The request failed.'), {
      status: response.status,
    });
  return result;
}
