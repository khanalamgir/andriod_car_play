import { getApiOrigin } from './apiUrl';

export function isTrustedOAuthOrigin(origin: string): boolean {
  if (origin === window.location.origin) return true;
  const apiOrigin = getApiOrigin();
  return Boolean(apiOrigin && origin === apiOrigin);
}
