import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_PHOTO_BYTES,
  PHOTO_NAME_RE,
  PhotoError,
  canChangePhoto,
  detectPhotoType,
  isValidPhotoName,
  newPhotoName,
  photoPath,
  photoUrl,
  statusAfterPhotoChange,
  uploadDir,
  validatePhoto,
} from "../photo";
import { deletePhotoFile, readPhotoFile, writePhotoFile } from "../photo-store";
import type { Actor, Kin } from "../policy";
import { maskGraphPeople } from "../visibility";

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const webp = Uint8Array.from([...Buffer.from("RIFF"), 1, 0, 0, 0, ...Buffer.from("WEBPVP8 ")]);
const text = (s: string) => new TextEncoder().encode(s);

describe("validatePhoto", () => {
  it("accepts jpeg, png and webp by magic bytes", () => {
    expect(validatePhoto(jpeg, "image/jpeg")).toBe("jpeg");
    expect(validatePhoto(png, "image/png")).toBe("png");
    expect(validatePhoto(webp, "image/webp")).toBe("webp");
  });
  it("accepts when the declared mime is missing", () => {
    expect(validatePhoto(jpeg)).toBe("jpeg");
    expect(validatePhoto(png, "")).toBe("png");
  });
  it("rejects SVG even when declared as an image", () => {
    const svg = text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(() => validatePhoto(svg, "image/svg+xml")).toThrow(PhotoError);
    expect(() => validatePhoto(svg, "image/png")).toThrow(PhotoError);
  });
  it("rejects GIF and HTML renamed to .jpg", () => {
    expect(detectPhotoType(text("GIF89a...."))).toBeNull();
    expect(() => validatePhoto(text("<html><body>x</body></html>"), "image/jpeg")).toThrow(/JPEG, PNG, atau WebP/);
  });
  it("rejects an empty file with 400", () => {
    expect(() => validatePhoto(new Uint8Array(0), "image/png")).toThrowError(expect.objectContaining({ status: 400 }));
  });
  it("rejects files over 5 MB with 413", () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(jpeg);
    expect(() => validatePhoto(big, "image/jpeg")).toThrowError(expect.objectContaining({ status: 413 }));
    const ok = new Uint8Array(MAX_PHOTO_BYTES);
    ok.set(jpeg);
    expect(validatePhoto(ok, "image/jpeg")).toBe("jpeg");
  });
  it("rejects a declared mime that disagrees with the content", () => {
    expect(() => validatePhoto(png, "image/jpeg")).toThrowError(expect.objectContaining({ status: 415 }));
  });
  it("rejects a RIFF file that is not WebP", () => {
    const wav = Uint8Array.from([...Buffer.from("RIFF"), 1, 0, 0, 0, ...Buffer.from("WAVEfmt ")]);
    expect(detectPhotoType(wav)).toBeNull();
  });
});

describe("photo names and paths", () => {
  it("generates random, unique, path safe names", () => {
    const names = new Set(Array.from({ length: 50 }, () => newPhotoName("jpeg")));
    expect(names.size).toBe(50);
    for (const n of names) {
      expect(n).toMatch(PHOTO_NAME_RE);
      expect(n).not.toMatch(/[\\/]/);
    }
    expect(newPhotoName("png")).toMatch(/\.png$/);
    expect(newPhotoName("webp")).toMatch(/\.webp$/);
  });
  it("rejects traversal and malformed names", () => {
    for (const bad of ["../etc/passwd", "..%2f..%2fx.jpg", "a/b.jpg", "abc.jpg", `${"a".repeat(32)}.svg`, `${"A".repeat(32)}.jpg`, `${"a".repeat(32)}.jpg/`, "", ".."]) {
      expect(isValidPhotoName(bad)).toBe(false);
      expect(() => photoPath(bad, "/data/uploads")).toThrow(PhotoError);
    }
    expect(isValidPhotoName(null)).toBe(false);
  });
  it("resolves valid names inside the upload dir", () => {
    const name = newPhotoName("jpeg");
    expect(photoPath(name, "/data/uploads")).toBe(path.join("/data/uploads", name));
  });
  it("reads UPLOAD_DIR with production and dev defaults", () => {
    expect(uploadDir({ UPLOAD_DIR: "/x/up" })).toBe("/x/up");
    expect(uploadDir({ NODE_ENV: "production" })).toBe("/app/uploads");
    expect(uploadDir({ NODE_ENV: "development" })).toBe(path.resolve("uploads"));
  });
  it("builds a cache busting url", () => {
    const name = newPhotoName("png");
    expect(photoUrl("p1", name)).toBe(`/api/persons/p1/photo?v=${name.replace(".png", "")}`);
    expect(photoUrl("p1", null)).toBeNull();
  });
});

describe("photo permission", () => {
  const person = { familyId: "f1", createdBy: "creator" };
  const actor = (over: Partial<Actor>): Actor => ({ userId: "u", personId: "me", role: "member", adminFamilyIds: [], ...over });
  const can = (a: Actor, kin: Kin, p = person) => canChangePhoto(a, p, kin);

  it("allows the person themself and close kin", () => {
    expect(can(actor({}), "self")).toBe(true);
    expect(can(actor({}), "parent")).toBe(true);
    expect(can(actor({}), "child")).toBe(true);
    expect(can(actor({}), "sibling")).toBe(true);
  });
  it("allows the creator of the record", () => {
    expect(can(actor({ userId: "creator" }), "other")).toBe(true);
  });
  it("allows the family admin of that family only, and superadmin", () => {
    expect(can(actor({ role: "family_admin", adminFamilyIds: ["f1"] }), "other")).toBe(true);
    expect(can(actor({ role: "family_admin", adminFamilyIds: ["f2"] }), "other")).toBe(false);
    expect(can(actor({ role: "superadmin" }), "other")).toBe(true);
  });
  it("denies unrelated members", () => {
    expect(can(actor({}), "other")).toBe(false);
    expect(can(actor({}), "grandparent")).toBe(false);
  });
  it("returns verified and rejected people to pending, except for superadmin", () => {
    expect(statusAfterPhotoChange("verified", false)).toBe("pending");
    expect(statusAfterPhotoChange("rejected", false)).toBe("pending");
    expect(statusAfterPhotoChange("pending", false)).toBe("pending");
    expect(statusAfterPhotoChange("draft", false)).toBe("draft");
    expect(statusAfterPhotoChange("verified", true)).toBe("verified");
  });
});

describe("photo storage on disk", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "silsilah-photo-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes a file with a random name and no temp files left", async () => {
    const name = await writePhotoFile(dir, jpeg, "jpeg");
    expect(name).toMatch(PHOTO_NAME_RE);
    expect(await readdir(dir)).toEqual([name]);
    expect(new Uint8Array((await readPhotoFile(dir, name)) as Buffer)).toEqual(jpeg);
  });
  it("creates the upload dir when missing", async () => {
    const nested = path.join(dir, "a", "b");
    const name = await writePhotoFile(nested, png, "png");
    expect((await stat(path.join(nested, name))).isFile()).toBe(true);
  });
  it("replacing deletes the old file and keeps the new one", async () => {
    const first = await writePhotoFile(dir, jpeg, "jpeg");
    const second = await writePhotoFile(dir, png, "png");
    await deletePhotoFile(dir, first);
    expect(await readdir(dir)).toEqual([second]);
  });
  it("removing deletes the file and tolerates missing or invalid names", async () => {
    const name = await writePhotoFile(dir, webp, "webp");
    await deletePhotoFile(dir, name);
    await deletePhotoFile(dir, name);
    await deletePhotoFile(dir, null);
    await deletePhotoFile(dir, "../outside.jpg");
    expect(await readdir(dir)).toEqual([]);
    expect(await readPhotoFile(dir, name)).toBeNull();
  });
});

describe("photo visibility in the chart", () => {
  it("drops the photo of people the actor may not view", () => {
    const me: Actor = { userId: "u", personId: "me", role: "member", adminFamilyIds: [] };
    const hidden = { id: "x", fullName: "Rahasia", familyId: null, createdBy: "other", status: "pending" as const, photo: newPhotoName("jpeg") };
    const shown = { ...hidden, id: "y", status: "verified" as const };
    const [a, b] = maskGraphPeople(me, [hidden, shown], new Map());
    expect(a.fullName).toBe("");
    expect(a.photo).toBeNull();
    expect(b.photo).toBe(shown.photo);
  });
});
