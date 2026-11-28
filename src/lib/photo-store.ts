// Filesystem part of photo storage. Takes the directory as a parameter so tests can use a tmp dir.
import { promises as fs } from "node:fs";
import path from "node:path";
import { isValidPhotoName, newPhotoName, photoPath, type PhotoType } from "./photo";

/** Writes to a temp file then renames, so readers never see a partial file. Returns the stored name. */
export async function writePhotoFile(dir: string, bytes: Uint8Array, type: PhotoType): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const name = newPhotoName(type);
  const target = photoPath(name, dir);
  const tmp = path.join(dir, `.${name}.tmp`);
  try {
    await fs.writeFile(tmp, bytes, { mode: 0o640, flag: "wx" });
    await fs.rename(tmp, target);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
  return name;
}

/** Best effort delete. Missing files and invalid names are ignored; never throws. */
export async function deletePhotoFile(dir: string, name: string | null | undefined): Promise<void> {
  if (!isValidPhotoName(name)) return;
  try {
    await fs.unlink(photoPath(name, dir));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.error("Gagal menghapus berkas foto", e);
  }
}

export async function readPhotoFile(dir: string, name: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(photoPath(name, dir));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
