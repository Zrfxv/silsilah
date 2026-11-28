"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MAX_PHOTO_BYTES } from "@/lib/photo-client";
import { Avatar } from "./Avatar";

const ACCEPT = "image/jpeg,image/png,image/webp";

/**
 * File input with preview. Form fields: `photo` (file) and `removePhoto` ("on" when the
 * current photo should be deleted). The parent form reads both from FormData.
 */
export function PhotoField({
  personId, name, currentPhoto,
}: { personId?: string; name: string; currentPhoto?: string | null }) {
  const inputId = useId();
  const errId = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setPreview(null);
    setError(null);
    if (!file) return;
    if (!ACCEPT.split(",").includes(file.type)) {
      e.target.value = "";
      setError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      e.target.value = "";
      setError("Ukuran foto maksimal 5 MB.");
      return;
    }
    if (file.size === 0) {
      e.target.value = "";
      setError("Berkas foto kosong.");
      return;
    }
    setRemove(false);
    setPreview(URL.createObjectURL(file));
  }

  function clearSelection() {
    if (ref.current) ref.current.value = "";
    setPreview(null);
    setError(null);
  }

  const hasCurrent = !!currentPhoto && !!personId;
  const showCurrent = hasCurrent && !remove && !preview;

  return (
    <div className="field">
      <label className="field-label" htmlFor={inputId}>Foto</label>
      <div className="photo-field">
        {preview ? (
          <Avatar id="pratinjau" name="Pratinjau" src={preview} size="lg" />
        ) : (
          <Avatar id={personId ?? "baru"} name={name || "Foto"} photo={showCurrent ? currentPhoto : null} size="lg" />
        )}
        <div className="photo-actions">
          <input
            ref={ref}
            id={inputId}
            className="photo-input"
            type="file"
            name="photo"
            accept={ACCEPT}
            onChange={onChange}
            aria-describedby={`${errId}`}
          />
          {preview && (
            <button type="button" className="button button-secondary button-sm" onClick={clearSelection}>Batalkan pilihan</button>
          )}
          {hasCurrent && !preview && (
            <label className="photo-check">
              <input type="checkbox" name="removePhoto" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
              Hapus foto saat ini
            </label>
          )}
        </div>
      </div>
      <span className="field-hint">JPG, PNG, atau WebP, maksimal 5 MB.</span>
      <span id={errId} className="field-error" role="status" aria-live="polite">{error}</span>
    </div>
  );
}
