// Constants and helpers safe to import from client components (photo.ts pulls in node modules).
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** URL used by avatars. `v` busts the cache when the photo changes. */
export function photoUrl(personId: string, photo: string | null | undefined): string | null {
  if (!photo) return null;
  return `/api/persons/${encodeURIComponent(personId)}/photo?v=${photo.replace(/\.[a-z]+$/, "")}`;
}
