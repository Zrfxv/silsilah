"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export interface PersonFormInitial {
  fullName?: string;
  gender?: "L" | "P";
  birthDate?: string;
  deathDate?: string;
  phone?: string;
  notes?: string;
  familyId?: string;
}

interface Props {
  url: string;
  method: "POST" | "PATCH";
  relationType?: "parent" | "sibling" | "child";
  initial?: PersonFormInitial;
  fixedGender?: "L" | "P";
  withEmail?: boolean;
  withFamily?: boolean;
  submitLabel: string;
  redirectTo?: string;
}

const field = { display: "block", width: "100%" } as const;

export function PersonForm({ url, method, relationType, initial, fixedGender, withEmail, withFamily, submitLabel, redirectTo }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const person: Record<string, string> = {};
    for (const [k, v] of f.entries()) if (typeof v === "string" && v !== "") person[k] = v;
    if (fixedGender) person.gender = fixedGender;
    const body = relationType ? { type: relationType, person } : person;
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json().catch(() => null))?.error ?? "Terjadi kesalahan");
      return;
    }
    if (redirectTo) router.push(redirectTo);
    else router.refresh();
    if (relationType) (e.target as HTMLFormElement).reset();
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "0.5rem", marginBottom: "1rem" }}>
      <label>
        Nama lengkap
        <input name="fullName" required defaultValue={initial?.fullName} style={field} />
      </label>
      {!fixedGender && (
        <label>
          Jenis kelamin
          <select name="gender" required defaultValue={initial?.gender ?? ""} style={field}>
            <option value="" disabled>Pilih</option>
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select>
        </label>
      )}
      <label>
        Tanggal lahir
        <input name="birthDate" type="date" defaultValue={initial?.birthDate} style={field} />
      </label>
      <label>
        Tanggal wafat
        <input name="deathDate" type="date" defaultValue={initial?.deathDate} style={field} />
      </label>
      <label>
        Telepon
        <input name="phone" defaultValue={initial?.phone} style={field} />
      </label>
      <label>
        Catatan
        <textarea name="notes" defaultValue={initial?.notes} style={field} />
      </label>
      {withFamily && (
        <label>
          ID keluarga
          <input name="familyId" defaultValue={initial?.familyId} style={field} />
        </label>
      )}
      {withEmail && (
        <label>
          Email (opsional, untuk memberi akses masuk)
          <input name="email" type="email" style={field} />
        </label>
      )}
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      <button type="submit" disabled={busy}>{submitLabel}</button>
    </form>
  );
}
