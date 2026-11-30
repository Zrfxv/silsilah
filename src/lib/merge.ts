/** Different parents on both records cannot be merged silently. Returns a message or null. */
export function findParentConflict(
  keep: { fatherId: string | null; motherId: string | null },
  drop: { fatherId: string | null; motherId: string | null },
): string | null {
  if (keep.fatherId && drop.fatherId && keep.fatherId !== drop.fatherId) {
    return "Ayah kedua data berbeda, samakan dulu sebelum menggabungkan";
  }
  if (keep.motherId && drop.motherId && keep.motherId !== drop.motherId) {
    return "Ibu kedua data berbeda, samakan dulu sebelum menggabungkan";
  }
  return null;
}
