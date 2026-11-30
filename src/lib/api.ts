import { auth } from './firebase.ts';

let activeBusinessIdMemory: string | null = null;

export function setActiveBusinessId(businessId: string | null): void {
  activeBusinessIdMemory = businessId;
}

export function getActiveBusinessId(): string | null {
  return activeBusinessIdMemory;
}

export async function apiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);

  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  if (activeBusinessIdMemory) {
    headers.set('X-Business-Id', activeBusinessIdMemory);
  }

  return fetch(input, {
    ...init,
    headers,
  });
}
