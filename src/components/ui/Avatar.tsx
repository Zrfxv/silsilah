"use client";

import { useState } from "react";
import { photoUrl } from "@/lib/photo-client";
import { avatarColor, initials } from "@/lib/ui";

export type AvatarSize = "sm" | "md" | "lg" | "xl";

/** Round avatar: the person's photo when present, initials on a stable color otherwise. */
export function Avatar({
  id, name, photo, size = "md", src,
}: { id: string; name: string; photo?: string | null; size?: AvatarSize; src?: string | null }) {
  const url = src ?? photoUrl(id, photo);
  const [failed, setFailed] = useState<string | null>(null);
  const show = url && failed !== url;
  return (
    <span className={`avatar avatar-${size}`} style={{ background: avatarColor(id || name) }} role="img" aria-label={show ? `Foto ${name}` : `Inisial ${name}`}>
      <span aria-hidden="true">{initials(name)}</span>
      {show && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(url)} />
      )}
    </span>
  );
}
