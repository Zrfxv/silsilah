import { clientIp, isLimited } from "@/lib/rate-limit";

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

// Failures only, keyed on address plus email so a stranger cannot lock out a known account
// from other addresses. A looser per-email cap still bounds distributed guessing.
export function loginKeys(req: { headers: Headers }, email: string) {
  return { pairKey: `login:${clientIp(req)}:${email}`, emailKey: `login-email:${email}` };
}

export function isLoginLimited(req: { headers: Headers }, email: string): boolean {
  const { pairKey, emailKey } = loginKeys(req, email);
  return isLimited(pairKey, 10) || isLimited(emailKey, 100);
}
