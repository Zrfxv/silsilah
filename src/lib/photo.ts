// Pure helpers for person photos: type detection, validation, safe names and paths.
// No Prisma access here. Only node:path and node:crypto are used.
import { randomBytes } from "node:crypto";
import path from "node:path";
import { canEditPerson, statusAfterEdit, type Actor, type Kin, type PersonStatus } from "./policy";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export type PhotoType = "jpeg" | "png" | "webp";

export const PHOTO_MIME: Record<PhotoType, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const EXT: Record<PhotoType, string> = { jpeg: "jpg", png: "png", webp: "webp" };

/** Only names produced by `newPhotoName` are ever served or deleted. */
export const PHOTO_NAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export class PhotoError extends Error {
  constructor(
    public status: 400 | 413 | 415,
    message: string,
  ) {
    super(message);
  }
}

/** Detects the real type from magic bytes. Returns null for anything else (SVG, GIF, HTML...). */
export function detectPhotoType(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "png";
  const ascii = (from: number, s: string) => [...s].every((c, i) => bytes[from + i] === c.charCodeAt(0));
  if (bytes.length >= 12 && ascii(0, "RIFF") && ascii(8, "WEBP")) return "webp";
  return null;
}

/**
 * Validates an uploaded file's bytes and declared MIME type.
 * The declared type is only a cross-check; the magic bytes decide.
 */
export function validatePhoto(bytes: Uint8Array, declaredMime?: string | null): PhotoType {
  if (bytes.length === 0) throw new PhotoError(400, "Berkas foto kosong");
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoError(413, "Ukuran foto maksimal 5 MB");
  const type = detectPhotoType(bytes);
  if (!type) throw new PhotoError(415, "Format foto harus JPEG, PNG, atau WebP");
  const declared = (declaredMime ?? "").split(";")[0].trim().toLowerCase();
  if (declared && declared !== PHOTO_MIME[type]) {
    throw new PhotoError(415, "Jenis berkas tidak sesuai dengan isinya");
  }
  return type;
}

/** Random, unguessable, path-safe filename. */
export function newPhotoName(type: PhotoType): string {
  return `${randomBytes(16).toString("hex")}.${EXT[type]}`;
}

export function isValidPhotoName(name: string | null | undefined): name is string {
  return !!name && PHOTO_NAME_RE.test(name);
}

export function photoMimeFromName(name: string): string {
  if (name.endsWith(".png")) return PHOTO_MIME.png;
  if (name.endsWith(".webp")) return PHOTO_MIME.webp;
  return PHOTO_MIME.jpeg;
}

export function uploadDir(env: Record<string, string | undefined> = process.env): string {
  const configured = env.UPLOAD_DIR?.trim();
  if (configured) return path.resolve(configured);
  return env.NODE_ENV === "production" ? "/app/uploads" : path.resolve("uploads");
}

/** Resolves a stored filename under the upload dir. Throws if the name is unsafe. */
export function photoPath(name: string, dir: string = uploadDir()): string {
  if (!isValidPhotoName(name)) throw new PhotoError(400, "Nama berkas foto tidak valid");
  const root = path.resolve(dir);
  const full = path.resolve(root, name);
  if (path.dirname(full) !== root) throw new PhotoError(400, "Nama berkas foto tidak valid");
  return full;
}

/** URL used by avatars. `v` busts the cache when the photo changes. */
export function photoUrl(personId: string, photo: string | null | undefined): string | null {
  if (!photo) return null;
  return `/api/persons/${encodeURIComponent(personId)}/photo?v=${photo.replace(/\.[a-z]+$/, "")}`;
}

/** The status a person gets after a photo change (same rule as any other edit). */
export function statusAfterPhotoChange(status: PersonStatus, isSuperadmin: boolean): PersonStatus {
  return isSuperadmin ? status : statusAfterEdit(status);
}

/** Changing a photo needs the same right as editing the person. */
export function canChangePhoto(
  actor: Actor,
  person: { familyId: string | null; createdBy: string | null },
  kin: Kin,
): boolean {
  return canEditPerson(actor, person, kin);
}
