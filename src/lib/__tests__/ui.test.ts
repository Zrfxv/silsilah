import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, avatarColor, initials, roleLabel, statusLabel, statusTone } from "../ui";

describe("initials", () => {
  it("uses first and last word", () => {
    expect(initials("Ahmad Fulan Hakim")).toBe("AH");
    expect(initials("siti")).toBe("S");
    expect(initials("  budi   santoso ")).toBe("BS");
  });
  it("falls back for empty names", () => {
    expect(initials("")).toBe("?");
    expect(initials(null)).toBe("?");
  });
});

describe("status mapping", () => {
  it("maps every status to an Indonesian label and tone", () => {
    expect(statusLabel("draft")).toBe("Draf");
    expect(statusLabel("pending")).toBe("Menunggu verifikasi");
    expect(statusLabel("verified")).toBe("Terverifikasi");
    expect(statusLabel("rejected")).toBe("Ditolak");
    expect(statusTone("draft")).toBe("neutral");
    expect(statusTone("pending")).toBe("warning");
    expect(statusTone("verified")).toBe("success");
    expect(statusTone("rejected")).toBe("danger");
  });
  it("tolerates unknown values", () => {
    expect(statusLabel("x")).toBe("x");
    expect(statusTone("x")).toBe("neutral");
  });
});

describe("avatarColor", () => {
  it("is deterministic and from the palette", () => {
    expect(avatarColor("abc")).toBe(avatarColor("abc"));
    expect(AVATAR_COLORS).toContain(avatarColor("someone"));
    expect(AVATAR_COLORS).toContain(avatarColor(undefined));
  });
});

describe("roleLabel", () => {
  it("labels roles", () => {
    expect(roleLabel("superadmin")).toBe("Superadmin");
    expect(roleLabel("family_admin")).toBe("Admin keluarga");
    expect(roleLabel("member")).toBe("Anggota");
    expect(roleLabel(undefined)).toBe("Anggota");
  });
});
