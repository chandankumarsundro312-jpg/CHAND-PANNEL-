// Session token kept strictly in JS memory (never localStorage or sessionStorage)
let memorySessionToken: string | null = null;

export function setMemoryToken(token: string | null): void {
  memorySessionToken = token;
}

export function getMemoryToken(): string | null {
  return memorySessionToken;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const token = memorySessionToken;
  const headers = new Headers(options.headers);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected server response' };
  }

  if (!response.ok) {
    const errMsg =
      typeof data === 'object' &&
      data !== null &&
      'error' in data &&
      typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new Error(errMsg);
  }

  return data as T;
}

export async function fetchProtectedImageUrl(url: string): Promise<string> {
  const headers = new Headers();
  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error('Unable to load protected screenshot.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
