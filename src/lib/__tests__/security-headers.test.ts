import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

async function rules() {
  return (await nextConfig.headers!()) as { source: string; headers: { key: string; value: string }[] }[];
}

function valueOf(rule: { headers: { key: string; value: string }[] } | undefined, key: string) {
  return rule?.headers.find((h) => h.key === key)?.value;
}

describe("security headers", () => {
  it("sets hardening headers on every path", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*");
    expect(valueOf(all, "X-Content-Type-Options")).toBe("nosniff");
    expect(valueOf(all, "X-Frame-Options")).toBe("DENY");
    expect(valueOf(all, "Referrer-Policy")).toBe("no-referrer");
    expect(valueOf(all, "Permissions-Policy")).toContain("camera=()");
    const csp = valueOf(all, "Content-Security-Policy") ?? "";
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("script-src");
  });

  it("does not send HSTS because the app may run over plain HTTP", async () => {
    const all = (await rules()).find((r) => r.source === "/:path*");
    expect(valueOf(all, "Strict-Transport-Security")).toBeUndefined();
  });

  it("disables caching of the password setup page", async () => {
    const rule = (await rules()).find((r) => r.source === "/atur-password/:path*");
    expect(valueOf(rule, "Cache-Control")).toBe("no-store");
  });
});
