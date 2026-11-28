import { prisma } from "@/lib/db";
import {
  PhotoError,
  canChangePhoto,
  isValidPhotoName,
  uploadDir,
  validatePhoto,
} from "@/lib/photo";
import { deletePhotoFile, readPhotoFile, writePhotoFile } from "@/lib/photo-store";
import { canViewPerson, kinshipOf, type Actor } from "@/lib/policy";
import { ServiceError, audit, loadLinks } from "./common";
import { markEdited } from "./persons";

async function loadEditable(actor: Actor, personId: string) {
  const person = await prisma.person.findUnique({ where: { id: personId } });
  if (!person) throw new ServiceError(404, "Orang tidak ditemukan");
  const kin = kinshipOf(actor.personId, personId, await loadLinks());
  if (!canChangePhoto(actor, person, kin)) throw new ServiceError(403, "Tidak boleh mengubah foto orang ini");
  return person;
}

/** Stores a new photo for a person, replacing (and deleting) the previous one. */
export async function savePersonPhoto(actor: Actor, personId: string, file: { bytes: Uint8Array; mime?: string | null }) {
  const person = await loadEditable(actor, personId);
  let type;
  try {
    type = validatePhoto(file.bytes, file.mime);
  } catch (e) {
    if (e instanceof PhotoError) throw new ServiceError(e.status, e.message);
    throw e;
  }
  const dir = uploadDir();
  const name = await writePhotoFile(dir, file.bytes, type);
  try {
    await prisma.$transaction((tx) => markEdited(tx, actor, person, { photo: name }));
  } catch (e) {
    await deletePhotoFile(dir, name);
    throw e;
  }
  await deletePhotoFile(dir, person.photo);
  await audit(actor, person.photo ? "person.photo.replace" : "person.photo.add", "Person", personId, {
    photo: name,
    previous: person.photo,
  });
  return { photo: name };
}

export async function removePersonPhoto(actor: Actor, personId: string) {
  const person = await loadEditable(actor, personId);
  if (!person.photo) throw new ServiceError(404, "Orang ini belum punya foto");
  await prisma.$transaction((tx) => markEdited(tx, actor, person, { photo: null }));
  await deletePhotoFile(uploadDir(), person.photo);
  await audit(actor, "person.photo.remove", "Person", personId, { previous: person.photo });
  return { ok: true };
}

/** Photo bytes for a person the actor may view. Null when hidden or missing. */
export async function readPersonPhoto(actor: Actor, personId: string) {
  const person = await prisma.person.findUnique({ where: { id: personId } });
  if (!person || !isValidPhotoName(person.photo)) return null;
  const kin = kinshipOf(actor.personId, personId, await loadLinks());
  if (!canViewPerson(actor, person, kin)) return null;
  const bytes = await readPhotoFile(uploadDir(), person.photo);
  return bytes ? { name: person.photo, bytes } : null;
}
